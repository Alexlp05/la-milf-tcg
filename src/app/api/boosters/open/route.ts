import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { Rarity } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import {
  DEFAULT_DUST_VALUES, GameError, HIT_RARITIES, Tx, errorResponse, getConfig, getPacks, getPityThreshold,
  mintCard, packsSinceLastHit, pityRemaining, withTransaction,
} from '@/lib/game';
import { drawSlot, type Candidate } from '@/lib/packs';
import { isFeedWorthy, recordFamilyCompletions } from '@/lib/social';

type Weights = Partial<Record<Rarity, number>>;
type ScarcityRow = Awaited<ReturnType<typeof loadScarcity>>[number];

function loadScarcity(tx: Tx) {
  // Les cartes secrètes ne sortent jamais d'un booster (uniquement via un easter egg).
  return tx.cardScarcity.findMany({ where: { card: { secret: false } }, include: { card: true } });
}

const keyOf = (r: { cardId: string; rarity: Rarity }) => `${r.cardId}-${r.rarity}`;
const toCandidate = (r: ScarcityRow): Candidate & { row: ScarcityRow } => ({
  row: r, cardId: r.cardId, rarity: r.rarity, family: r.card.family, inStock: r.maxSupply === null || r.currentSupply < r.maxSupply,
});

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

    const packDefs = await getPacks();
    const [packs, sinceHit, threshold] = await Promise.all([
      prisma.boosterPack.findMany({
        where: { ownerId: session.user.id, status: 'UNOPENED' },
        select: { id: true, packType: true, grantedAt: true },
        orderBy: { grantedAt: 'desc' },
      }),
      packsSinceLastHit(session.user.id, packDefs),
      getPityThreshold(),
    ]);

    return NextResponse.json({ packs, packDefs, pity: { remaining: pityRemaining(sinceHit, threshold), threshold } });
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

    const packDefs = await getPacks();
    const [dustValues, threshold, sinceHit] = await Promise.all([
      getConfig<Record<Rarity, number>>('DUST_VALUES', DEFAULT_DUST_VALUES),
      getPityThreshold(),
      packsSinceLastHit(userId, packDefs),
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

      const def = packDefs[pack.packType];
      const last = def.slots.length - 1;
      const pityTriggered = def.pity && sinceHit >= threshold - 1;
      const slotWeights: Weights[] = [...def.slots];
      if (pityTriggered) {
        const hitOnly = Object.fromEntries(Object.entries(def.slots[last]).filter(([r]) => HIT_RARITIES.includes(r as Rarity))) as Weights;
        slotWeights[last] = Object.keys(hitOnly).length > 0 ? hitOnly : { ULTRA_RARE: 100 };
      }

      const rows = (await loadScarcity(tx)).map(toCandidate);
      const owned = await tx.userCard.findMany({ where: { ownerId: userId, isDusted: false }, select: { cardId: true, pulledRarity: true } });
      const ownedKeys = new Set(owned.map((c) => `${c.cardId}-${c.pulledRarity}`));
      const ownedCardIds = new Set(owned.map((c) => c.cardId));

      // Tirage provisoire de chaque emplacement (jamais deux fois la même carte dans un booster),
      // puis création dans un ordre stable (limite les interblocages).
      const inPack = new Set<string>();
      const slots = slotWeights.map((weights, index) => {
        const candidate = drawSlot(rows, def, index, weights, Math.random, ownedKeys, inPack)
          // Hit garanti mais plus aucun Ultra Rare+ en stock : on revient au tirage normal.
          ?? drawSlot(rows, def, index, def.slots[index], Math.random, ownedKeys, inPack);
        if (!candidate) throw new GameError('Impossible de générer les cartes (stock épuisé)', 409);
        inPack.add(candidate.cardId);
        return { index, weights, candidate };
      });

      const minted = new Map<number, { row: ScarcityRow; card: NonNullable<Awaited<ReturnType<typeof mintCard>>> }>();
      const tried = new Set<string>(); // variantes épuisées entre-temps par un autre joueur
      for (const slot of [...slots].sort((a, b) => keyOf(a.candidate).localeCompare(keyOf(b.candidate)))) {
        let candidate: (typeof rows)[number] | null = slot.candidate;
        while (candidate) {
          const card = await mintCard(tx, {
            cardId: candidate.cardId, rarity: candidate.rarity, ownerId: userId,
            dustValue: dustValues?.[candidate.rarity] ?? 0, acquiredAt: now,
          });
          if (card) { minted.set(slot.index, { row: candidate.row, card }); inPack.add(candidate.cardId); break; }
          tried.add(keyOf(candidate));
          candidate = drawSlot(rows, def, slot.index, slot.weights, Math.random, ownedKeys, new Set([...inPack, ...tried]));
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
      const nextSinceHit = gotHit ? 0 : sinceHit + (def.pity ? 1 : 0);
      return {
        cards,
        pity: { triggered: pityTriggered && HIT_RARITIES.includes(cards[last]?.rarity), remaining: pityRemaining(nextSinceHit, threshold), threshold },
      };
    });

    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e, 'Open pack error');
  }
}
