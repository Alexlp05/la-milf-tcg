import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { PACK_KEYS, type PackDef } from '@/lib/packs';
import { GameError, errorResponse, getPacks, getPityThreshold, withTransaction } from '@/lib/game';

/** Boosters en vente : un prix, et assez de cartes dans ses catégories (le booster Refs attend sa collection). */
async function packsForSale(): Promise<PackDef[]> {
  const [packs, families] = await Promise.all([
    getPacks(),
    prisma.card.groupBy({ by: ['family'], where: { secret: false }, _count: { _all: true } }),
  ]);
  return PACK_KEYS.map((k) => packs[k]).filter((p) => p.cost !== null
    && families.reduce((n, f) => n + (!p.families || p.families.includes(f.family ?? '') ? f._count._all : 0), 0) >= (p.minCards ?? 1));
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const userId = session.user.id;

    const { packType, count } = await req.json().catch(() => ({}));
    const n = Math.max(1, Math.min(Math.floor(Number(count)) || 1, 10));
    const pack = (await packsForSale()).find((p) => p.key === (packType || 'STANDARD'));
    if (!pack || pack.cost === null) return NextResponse.json({ error: 'Ce booster n’est pas en vente' }, { status: 400 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user || user.status !== 'APPROVED') return NextResponse.json({ error: 'Compte non approuvé' }, { status: 403 });

    const totalCost = pack.cost * n;

    const dustBalance = await withTransaction(async (tx) => {
      // Débit conditionnel : deux achats simultanés ne peuvent pas faire passer le solde en négatif.
      const debited = await tx.user.updateMany({
        where: { id: userId, dustBalance: { gte: totalCost } },
        data: { dustBalance: { decrement: totalCost } },
      });
      if (debited.count !== 1) throw new GameError(`Poussière insuffisante (besoin ${totalCost})`);
      await tx.boosterPack.createMany({
        data: Array.from({ length: n }, () => ({ ownerId: userId, packType: pack.key })),
      });
      const updated = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { dustBalance: true } });
      return updated.dustBalance;
    });

    return NextResponse.json({ ok: true, cost: totalCost, dustBalance, packs: n, packType: pack.key, name: pack.name });
  } catch (e) {
    return errorResponse(e, 'Shop buy error');
  }
}

// GET : boosters en vente (prix, taux) et seuil anti-malchance réellement en vigueur
export async function GET() {
  try {
    const [packs, pityThreshold] = await Promise.all([packsForSale(), getPityThreshold()]);
    return NextResponse.json({ packs, pityThreshold });
  } catch (e) {
    return errorResponse(e, 'Shop info error');
  }
}
