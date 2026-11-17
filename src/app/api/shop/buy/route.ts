import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { GameError, errorResponse, withTransaction } from '@/lib/game';

const COSTS: Record<string, number> = {
  STANDARD: 100,
  PREMIUM: 500,
  WELCOME: 999999,
};

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const userId = session.user.id;

    const { packType, count } = await req.json().catch(() => ({}));
    const type = (packType || 'STANDARD') as 'STANDARD' | 'PREMIUM' | 'WELCOME';
    const n = Math.max(1, Math.min(Number(count) || 1, 10));
    if (!COSTS[type] || type === 'WELCOME') return NextResponse.json({ error: 'Type invalide' }, { status: 400 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user || user.status !== 'APPROVED') return NextResponse.json({ error: 'Compte non approuvé' }, { status: 403 });

    // coût dynamique depuis game_config si surchargé
    const cfg = await prisma.gameConfig.findUnique({ where: { key: type === 'PREMIUM' ? 'PREMIUM_PACK_COST' : 'STANDARD_PACK_COST' } });
    const unitCost = cfg ? Number(cfg.value) : COSTS[type];
    const totalCost = unitCost * n;

    const dustBalance = await withTransaction(async (tx) => {
      // Débit conditionnel : deux achats simultanés ne peuvent pas faire passer le solde en négatif.
      const debited = await tx.user.updateMany({
        where: { id: userId, dustBalance: { gte: totalCost } },
        data: { dustBalance: { decrement: totalCost } },
      });
      if (debited.count !== 1) throw new GameError(`Poussière insuffisante (besoin ${totalCost})`);
      await tx.boosterPack.createMany({
        data: Array.from({ length: n }, () => ({ ownerId: userId, packType: type })),
      });
      const updated = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { dustBalance: true } });
      return updated.dustBalance;
    });

    return NextResponse.json({ ok: true, cost: totalCost, dustBalance, packs: n, packType: type });
  } catch (e) {
    return errorResponse(e, 'Shop buy error');
  }
}

export async function GET() {
  const costs: Record<string, number> = { ...COSTS };
  const cfgs = await prisma.gameConfig.findMany({ where: { key: { in: ['STANDARD_PACK_COST', 'PREMIUM_PACK_COST'] } } });
  for (const c of cfgs) {
    if (c.key === 'STANDARD_PACK_COST') costs.STANDARD = Number(c.value);
    if (c.key === 'PREMIUM_PACK_COST') costs.PREMIUM = Number(c.value);
  }
  return NextResponse.json(costs);
}
