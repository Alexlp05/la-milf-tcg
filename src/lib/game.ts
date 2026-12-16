import { Prisma, Rarity } from '@prisma/client';
import { prisma } from './db';
import {
  DEFAULT_CRAFT_COSTS, DEFAULT_PACK_ODDS, DEFAULT_PITY_THRESHOLD, PACK_ODDS_CONFIG_KEYS, PackOdds, Weights,
} from './game-constants';

export type Tx = Prisma.TransactionClient;

/** Erreur métier : renvoyée telle quelle au client avec son code HTTP. */
export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export { DEFAULT_DUST_VALUES, DEFAULT_CRAFT_COSTS, DEFAULT_PITY_THRESHOLD } from './game-constants';

export const HIT_RARITIES: Rarity[] = ['ULTRA_RARE', 'SHINY', 'GOLD'];

export async function getConfig<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.gameConfig.findUnique({ where: { key } });
  if (!row) return fallback;
  try { return JSON.parse(row.value) as T; } catch { return fallback; }
}

export async function getCraftCosts(): Promise<Record<Rarity, number | null>> {
  return { ...DEFAULT_CRAFT_COSTS, ...(await getConfig<Partial<Record<Rarity, number | null>>>('CRAFT_COSTS', {})) };
}

/** Pondérations de tirage en vigueur (config admin, sinon valeurs par défaut). Seule source pour le tirage ET l'affichage. */
export async function getPackOdds(): Promise<PackOdds> {
  const read = (k: keyof PackOdds) => getConfig<Weights>(PACK_ODDS_CONFIG_KEYS[k], DEFAULT_PACK_ODDS[k]);
  const [slot12, slot3, premium] = await Promise.all([read('slot12'), read('slot3'), read('premium')]);
  return { slot12, slot3, premium };
}

export async function getPityThreshold(): Promise<number> {
  const n = Number(await getConfig<number>('PITY_THRESHOLD', DEFAULT_PITY_THRESHOLD));
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_PITY_THRESHOLD;
}

/**
 * Nombre de boosters standard/bienvenue ouverts depuis la dernière carte Ultra Rare+ obtenue
 * (tirée, fabriquée ou reçue). Calculé depuis l'historique : aucune colonne à migrer.
 */
export async function packsSinceLastHit(userId: string): Promise<number> {
  const lastHit = await prisma.userCard.aggregate({
    where: { ownerId: userId, pulledRarity: { in: HIT_RARITIES } },
    _max: { acquiredAt: true },
  });
  return prisma.boosterPack.count({
    where: {
      ownerId: userId,
      status: 'OPENED',
      packType: { in: ['STANDARD', 'WELCOME'] },
      ...(lastHit._max.acquiredAt ? { openedAt: { gt: lastHit._max.acquiredAt } } : {}),
    },
  });
}

/** Boosters restants avant le hit garanti (1 = garanti au prochain). */
export function pityRemaining(sinceHit: number, threshold: number): number {
  return Math.max(1, threshold - sinceHit);
}

/**
 * Crée un exemplaire numéroté de manière atomique.
 * - Réserve une place dans le stock avec une mise à jour conditionnelle : impossible de dépasser maxSupply,
 *   même avec des ouvertures simultanées (la ligne reste verrouillée jusqu'à la fin de la transaction).
 * - Attribue le plus petit numéro libre : les numéros libérés par le recyclage sont réutilisés, jamais dupliqués.
 * Renvoie null si le stock est épuisé (rien n'a été modifié).
 */
export async function mintCard(
  tx: Tx,
  p: { cardId: string; rarity: Rarity; ownerId: string; dustValue: number; acquiredAt?: Date },
) {
  const reserved = await tx.cardScarcity.updateMany({
    where: {
      cardId: p.cardId,
      rarity: p.rarity,
      OR: [{ maxSupply: null }, { currentSupply: { lt: tx.cardScarcity.fields.maxSupply } }],
    },
    data: { currentSupply: { increment: 1 } },
  });
  if (reserved.count === 0) return null;

  const scarcity = await tx.cardScarcity.findUniqueOrThrow({
    where: { cardId_rarity: { cardId: p.cardId, rarity: p.rarity } },
  });

  let mintNumber: number | null = null;
  if (scarcity.maxSupply !== null) {
    const taken = await tx.userCard.findMany({
      where: { cardId: p.cardId, pulledRarity: p.rarity, isDusted: false, mintNumber: { not: null } },
      select: { mintNumber: true },
    });
    const used = new Set(taken.map((t) => t.mintNumber));
    mintNumber = 1;
    while (used.has(mintNumber)) mintNumber++;
  }

  const userCard = await tx.userCard.create({
    data: {
      cardId: p.cardId,
      ownerId: p.ownerId,
      pulledRarity: p.rarity,
      mintNumber,
      maxMint: scarcity.maxSupply,
      dustValue: p.dustValue,
      ...(p.acquiredAt ? { acquiredAt: p.acquiredAt } : {}),
    },
  });
  return { userCard, mintNumber, maxMint: scarcity.maxSupply, variantIllustrationUrl: scarcity.illustrationUrl };
}

/**
 * Rend au stock tous les exemplaires encore détenus par un joueur, avant de supprimer son compte ou de le remettre à zéro.
 * Sans ça, ses cartes numérotées resteraient comptées comme distribuées : un Gold (1 exemplaire) deviendrait introuvable à jamais.
 * Les numéros redeviennent libres d'eux-mêmes une fois les exemplaires supprimés (voir mintCard).
 * Le compteur ne descend jamais sous 0, même si le stock était déjà incohérent. Renvoie le nombre d'exemplaires rendus.
 */
export async function releaseOwnedCardsToStock(tx: Tx, ownerId: string): Promise<number> {
  const groups = await tx.userCard.groupBy({
    by: ['cardId', 'pulledRarity'],
    where: { ownerId, isDusted: false },
    _count: { _all: true },
  });
  // Ordre stable des verrous de stock : limite les interblocages avec des ouvertures simultanées.
  groups.sort((a, b) => `${a.cardId}-${a.pulledRarity}`.localeCompare(`${b.cardId}-${b.pulledRarity}`));

  let released = 0;
  for (const g of groups) {
    const n = g._count._all;
    const where = { cardId: g.cardId, rarity: g.pulledRarity };
    const done = await tx.cardScarcity.updateMany({
      where: { ...where, currentSupply: { gte: n } },
      data: { currentSupply: { decrement: n } },
    });
    if (done.count === 0) await tx.cardScarcity.updateMany({ where, data: { currentSupply: 0 } });
    released += n;
  }
  return released;
}

/**
 * Exécute une transaction en la rejouant si Postgres détecte un conflit d'écriture ou un interblocage
 * (deux ouvertures simultanées qui verrouillent les mêmes cartes).
 */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await prisma.$transaction(fn, { maxWait: 10_000, timeout: 20_000 });
    } catch (e) {
      const retryable = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034';
      if (!retryable || i >= attempts) throw e;
    }
  }
}

/** Convertit une erreur en réponse JSON propre (erreur métier ou erreur serveur). */
export function errorResponse(e: unknown, context: string) {
  if (e instanceof GameError) return Response.json({ error: e.message }, { status: e.status });
  console.error(`${context}:`, e);
  return Response.json({ error: 'Erreur serveur' }, { status: 500 });
}
