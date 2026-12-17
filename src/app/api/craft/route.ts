import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { Rarity } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { DEFAULT_DUST_VALUES, GameError, errorResponse, getConfig, getCraftCosts, mintCard, withTransaction } from '@/lib/game';
import { isFeedWorthy, recordFamilyCompletions } from '@/lib/social';

const RARITIES: Rarity[] = ['COMMUNE', 'RARE', 'ULTRA_RARE', 'SHINY', 'GOLD'];

// GET : coûts de fabrication + solde du joueur
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const [costs, user] = await Promise.all([
      getCraftCosts(),
      prisma.user.findUnique({ where: { id: session.user.id }, select: { dustBalance: true } }),
    ]);
    return NextResponse.json({ costs, dustBalance: user?.dustBalance ?? 0 });
  } catch (e) {
    return errorResponse(e, 'Craft info error');
  }
}

// POST { cardId, rarity } : dépense de la poussière pour obtenir une carte précise
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const userId = session.user.id;

    const { cardId, rarity } = await req.json().catch(() => ({}));
    if (typeof cardId !== 'string' || !RARITIES.includes(rarity)) {
      return NextResponse.json({ error: 'cardId et rarity requis' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user || user.status !== 'APPROVED') return NextResponse.json({ error: 'Compte non approuvé' }, { status: 403 });

    const [costs, dustValues] = await Promise.all([
      getCraftCosts(),
      getConfig<Record<Rarity, number>>('DUST_VALUES', DEFAULT_DUST_VALUES),
    ]);
    const cost = costs[rarity as Rarity];
    if (cost === null || cost === undefined || !Number.isFinite(Number(cost))) {
      return NextResponse.json({ error: 'Cette rareté ne peut pas être fabriquée' }, { status: 400 });
    }

    const card = await prisma.card.findUnique({ where: { id: cardId } });
    if (!card || card.secret) return NextResponse.json({ error: 'Carte inconnue' }, { status: 404 });

    const result = await withTransaction(async (tx) => {
      const debited = await tx.user.updateMany({
        where: { id: userId, dustBalance: { gte: Number(cost) } },
        data: { dustBalance: { decrement: Number(cost) } },
      });
      if (debited.count !== 1) throw new GameError(`Poussière insuffisante (besoin ${cost})`);

      const minted = await mintCard(tx, { cardId, rarity, ownerId: userId, dustValue: dustValues?.[rarity as Rarity] ?? 0 });
      if (!minted) throw new GameError('Stock épuisé pour cette carte', 409);

      if (isFeedWorthy(rarity as Rarity)) {
        await tx.activity.create({ data: { type: 'CRAFT', userId, cardId, rarity: rarity as Rarity, mintNumber: minted.mintNumber, maxMint: minted.maxMint } });
      }
      await recordFamilyCompletions(tx, userId, [cardId]);

      const { dustBalance } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { dustBalance: true } });
      return { minted, dustBalance };
    });

    return NextResponse.json({
      instanceId: result.minted.userCard.instanceId,
      card: { ...card, illustrationUrl: result.minted.variantIllustrationUrl || card.illustrationUrl },
      rarity,
      mintNumber: result.minted.mintNumber,
      maxMint: result.minted.maxMint,
      cost,
      dustBalance: result.dustBalance,
    });
  } catch (e) {
    return errorResponse(e, 'Craft error');
  }
}
