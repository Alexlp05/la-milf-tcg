import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { Rarity } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import {
  DEFAULT_DUST_VALUES, GameError, HIT_RARITIES, Tx, errorResponse, getConfig, getPackOdds, getPityThreshold,
  mintCard, packsSinceLastHit, pityRemaining, withTransaction,
} from '@/lib/game';
import { isFeedWorthy, recordFamilyCompletions } from '@/lib/social';

type Weights = Partial<Record<Rarity, number>>;
type ScarcityRow = Awaited<ReturnType<typeof loadScarcity>>[number];

function loadScarcity(tx: Tx) {
  // Les cartes secrètes ne sortent jamais d'un booster (uniquement via un easter egg).
  return tx.cardScarcity.findMany({ where: { card: { secret: false } }, include: { card: true } });
}

const keyOf = (r: { cardId: string; rarity: Rarity }) => `${r.cardId}-${r.rarity}`;
const hasStock = (r: ScarcityRow) => r.maxSupply === null || r.currentSupply < r.maxSupply;

/**
 * Tire une carte selon les poids, en ne gardant que les raretés qui ont encore du stock
 * (une rareté épuisée est re-tirée, comme avant). Renvoie null si plus rien n'est disponible.
 */
function pickCandidate(rows: ScarcityRow[], weights: Weights, exclude: Set<string>): ScarcityRow | null {
  const available = rows.filter((r) => hasStock(r) && !exclude.has(keyOf(r)));
  const pool = (Object.entries(weights) as [Rarity, number][])
    .filter(([rarity, w]) => w > 0 && available.some((r) => r.rarity === rarity));
  const total = pool.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return null;
  let roll = Math.random() * total;
  let rarity = pool[pool.length - 1][0];
  for (const [r, w] of pool) {
    roll -= w;
    if (roll <= 0) { rarity = r; break; }
  }
  const candidates = available.filter((r) => r.rarity === rarity);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

    const [packs, sinceHit, threshold, odds] = await Promise.all([
      prisma.boosterPack.findMany({
        where: { ownerId: session.user.id, status: 'UNOPENED' },
        select: { id: true, packType: true, grantedAt: true },
        orderBy: { grantedAt: 'desc' },
      }),
      packsSinceLastHit(session.user.id),
      getPityThreshold(),
      getPackOdds(),
    ]);

    return NextResponse.json({ packs, odds, pity: { remaining: pityRemaining(sinceHit, threshold), threshold } });
  } catch (e) {
    return errorResponse(e, 'List packs error');
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const userId = session.user.id;

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user || user.status !== 'APPROVED') return NextResponse.json({ error: 'Compte non approuvé' }, { status: 403 });

    const { packId } = await req.json().catch(() => ({}));
    if (typeof packId !== 'string') return NextResponse.json({ error: 'packId requis' }, { status: 400 });

    const [{ slot12, slot3, premium }, dustValues, threshold, sinceHit] = await Promise.all([
      getPackOdds(),
      getConfig<Record<Rarity, number>>('DUST_VALUES', DEFAULT_DUST_VALUES),
      getPityThreshold(),
      packsSinceLastHit(userId),
    ]);

    const result = await withTransaction(async (tx) => {
      const now = new Date();
      // Verrouille le booster AVANT de tirer quoi que ce soit : un double tap ne peut l'ouvrir qu'une fois.
      const claimed = await tx.boosterPack.updateMany({
        where: { id: packId, ownerId: userId, status: 'UNOPENED' },
        data: { status: 'OPENED', openedAt: now },
      });
      if (claimed.count !== 1) throw new GameError('Booster invalide ou déjà ouvert');
      const pack = await tx.boosterPack.findUniqueOrThrow({ where: { id: packId }, select: { packType: true } });

      const isPremium = pack.packType === 'PREMIUM';
      const countsForPity = !isPremium;
      const pityTriggered = countsForPity && sinceHit >= threshold - 1;

      const slotWeights: Weights[] = isPremium ? [premium, premium] : [slot12, slot12, slot3];
      if (pityTriggered) {
        const hitOnly = Object.fromEntries(Object.entries(slot3).filter(([r, w]) => HIT_RARITIES.includes(r as Rarity) && (w ?? 0) > 0)) as Weights;
        slotWeights[2] = Object.keys(hitOnly).length > 0 ? hitOnly : premium;
      }

      const rows = await loadScarcity(tx);
      const owned = await tx.userCard.findMany({ where: { ownerId: userId, isDusted: false }, select: { cardId: true, pulledRarity: true } });
      const ownedKeys = new Set(owned.map((c) => `${c.cardId}-${c.pulledRarity}`));
      const ownedCardIds = new Set(owned.map((c) => c.cardId));

      // Tirage provisoire de chaque emplacement, puis création dans un ordre stable (limite les interblocages).
      const slots = slotWeights.map((weights, index) => {
        let candidate = pickCandidate(rows, weights, new Set());
        // Hit garanti mais plus aucun Ultra Rare+ en stock : on revient au tirage normal.
        if (!candidate && pityTriggered && index === 2) candidate = pickCandidate(rows, slot3, new Set());
        if (!candidate) throw new GameError('Impossible de générer les cartes (stock épuisé)', 409);
        return { index, weights, candidate };
      });

      const minted = new Map<number, { row: ScarcityRow; card: NonNullable<Awaited<ReturnType<typeof mintCard>>> }>();
      for (const slot of [...slots].sort((a, b) => keyOf(a.candidate).localeCompare(keyOf(b.candidate)))) {
        const tried = new Set<string>();
        let candidate: ScarcityRow | null = slot.candidate;
        while (candidate) {
          tried.add(keyOf(candidate));
          const card = await mintCard(tx, {
            cardId: candidate.cardId, rarity: candidate.rarity, ownerId: userId,
            dustValue: dustValues?.[candidate.rarity] ?? 0, acquiredAt: now,
          });
          if (card) { minted.set(slot.index, { row: candidate, card }); break; }
          candidate = pickCandidate(rows, slot.weights, tried); // pris entre-temps par un autre joueur
        }
        if (!candidate) throw new GameError('Impossible de générer les cartes (stock épuisé)', 409);
      }

      const cards = slots.map(({ index }) => {
        const { row, card } = minted.get(index)!;
        const key = keyOf(row);
        const isNewVariant = !ownedKeys.has(key);
        const isNewCard = !ownedCardIds.has(row.cardId);
        ownedKeys.add(key); ownedCardIds.add(row.cardId);
        return {
          instanceId: card.userCard.instanceId,
          card: {
            id: row.card.id,
            name: row.card.name,
            title: row.card.title,
            type: row.card.type,
            overallScore: row.card.overallScore,
            actionDescription: row.card.actionDescription,
            actionValue: row.card.actionValue,
            illustrationUrl: card.variantIllustrationUrl || row.card.illustrationUrl,
            iconUrl: row.card.iconUrl,
            loreAlbum: row.card.loreAlbum,
            variantIllustrationUrl: card.variantIllustrationUrl,
          },
          rarity: row.rarity,
          mintNumber: card.mintNumber,
          maxMint: card.maxMint,
          dustValue: card.userCard.dustValue,
          isNewVariant,
          isNewCard,
        };
      });

      // Fil d'activité : les beaux tirages, puis les familles que ce booster vient de compléter.
      for (const c of cards) {
        if (isFeedWorthy(c.rarity)) {
          await tx.activity.create({ data: { type: 'PULL', userId, cardId: c.card.id, rarity: c.rarity, mintNumber: c.mintNumber, maxMint: c.maxMint, createdAt: now } });
        }
      }
      await recordFamilyCompletions(tx, userId, cards.filter((c) => c.isNewCard).map((c) => c.card.id));

      const gotHit = cards.some((c) => HIT_RARITIES.includes(c.rarity));
      const nextSinceHit = gotHit ? 0 : sinceHit + (countsForPity ? 1 : 0);
      return {
        cards,
        pity: { triggered: pityTriggered && HIT_RARITIES.includes(cards[2]?.rarity), remaining: pityRemaining(nextSinceHit, threshold), threshold },
      };
    });

    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e, 'Open pack error');
  }
}
