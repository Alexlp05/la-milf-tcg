import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { errorResponse } from '@/lib/game';
import { PLAYER_SELECT, cardViewer, currentPlayer, playerRef } from '@/lib/social';
import type { TradeView } from '@/lib/social-types';

async function tradeFee(): Promise<number> {
  const cfg = await prisma.gameConfig.findUnique({ where: { key: 'TRADE_FEE' } });
  return cfg ? Number(cfg.value) : 500;
}

// GET : mes échanges (reçus et envoyés), avec les cartes en images.
// Anti-spoil : on voit toujours ses propres cartes et celle qu'on nous offre (l'offreur nous la montre) ;
// une carte demandée à un pote reste mystère tant qu'on ne la possède pas.
export async function GET() {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });

    const trades = await prisma.trade.findMany({
      where: { OR: [{ fromUserId: me.id }, { toUserId: me.id }] },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { fromUser: { select: PLAYER_SELECT }, toUser: { select: PLAYER_SELECT } },
    });
    const instanceIds = trades.flatMap((t) => [t.offeredInstanceId, t.requestedInstanceId]).filter((x): x is string => !!x);
    const instances = await prisma.userCard.findMany({
      where: { instanceId: { in: instanceIds } },
      select: { instanceId: true, cardId: true, pulledRarity: true, mintNumber: true, maxMint: true },
    });
    const byId = new Map(instances.map((i) => [i.instanceId, i]));
    const viewer = await cardViewer(me.id, instances.map((i) => i.cardId));

    const item = (instanceId: string | null, reveal: boolean) => {
      const i = instanceId ? byId.get(instanceId) : undefined;
      const card = i && viewer.view(i.cardId, i.pulledRarity, reveal);
      if (!i || !card) return null;
      return { instanceId: i.instanceId, cardId: i.cardId, rarity: i.pulledRarity, mintNumber: i.mintNumber, maxMint: i.maxMint, card };
    };

    const result: TradeView[] = trades.map((t) => {
      const incoming = t.toUserId === me.id;
      return {
        id: t.id,
        status: t.status,
        direction: incoming ? 'incoming' : 'outgoing',
        createdAt: t.createdAt.toISOString(),
        decidedAt: t.decidedAt?.toISOString() ?? null,
        dustFee: t.dustFee,
        from: playerRef(t.fromUser),
        to: playerRef(t.toUser),
        offered: item(t.offeredInstanceId, true),
        requested: item(t.requestedInstanceId, incoming),
      };
    });
    return NextResponse.json({ trades: result, fee: await tradeFee(), me: me.id });
  } catch (e) {
    return errorResponse(e, 'Trades list error');
  }
}

// POST { toUserId, offeredInstanceId, requestedInstanceId? } : propose un échange (sans carte demandée = cadeau).
export async function POST(req: NextRequest) {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const { toUserId, offeredInstanceId, requestedInstanceId } = await req.json().catch(() => ({}));
    if (typeof toUserId !== 'string' || typeof offeredInstanceId !== 'string' || (requestedInstanceId != null && typeof requestedInstanceId !== 'string')) {
      return NextResponse.json({ error: 'toUserId et offeredInstanceId requis' }, { status: 400 });
    }
    if (toUserId === me.id) return NextResponse.json({ error: 'Impossible de s’échanger une carte à soi-même' }, { status: 400 });

    const fee = await tradeFee();
    const [user, target, offered, requested] = await Promise.all([
      prisma.user.findUnique({ where: { id: me.id }, select: { dustBalance: true } }),
      prisma.user.findUnique({ where: { id: toUserId }, select: { status: true } }),
      prisma.userCard.findUnique({ where: { instanceId: offeredInstanceId }, include: { card: { select: { secret: true } } } }),
      requestedInstanceId ? prisma.userCard.findUnique({ where: { instanceId: requestedInstanceId }, include: { card: { select: { secret: true } } } }) : null,
    ]);
    if (!user || user.dustBalance < fee) return NextResponse.json({ error: `Poussière insuffisante (il faut ${fee} ✨)` }, { status: 400 });
    if (target?.status !== 'APPROVED') return NextResponse.json({ error: 'Ce joueur ne peut pas échanger' }, { status: 400 });
    if (!offered || offered.ownerId !== me.id || offered.isDusted) return NextResponse.json({ error: 'Tu ne possèdes plus cette carte' }, { status: 400 });
    if (requestedInstanceId && (!requested || requested.ownerId !== toUserId || requested.isDusted)) {
      return NextResponse.json({ error: 'Il ne possède plus la carte demandée' }, { status: 400 });
    }

    // Une carte secrète se mérite : elle ne se donne pas et ne s'échange pas.
    if (offered.card.secret || requested?.card.secret) return NextResponse.json({ error: 'Une carte secrète ne s’échange pas' }, { status: 400 });

    const duplicate = await prisma.trade.findFirst({
      where: { status: 'PENDING', fromUserId: me.id, toUserId, offeredInstanceId, requestedInstanceId: requestedInstanceId || null },
      select: { id: true },
    });
    if (duplicate) return NextResponse.json({ error: 'Cette offre est déjà en attente' }, { status: 409 });

    const trade = await prisma.trade.create({
      data: { fromUserId: me.id, toUserId, offeredInstanceId, requestedInstanceId: requestedInstanceId || null, dustFee: fee, status: 'PENDING' },
    });
    return NextResponse.json({ trade: { id: trade.id } }, { status: 201 });
  } catch (e) {
    return errorResponse(e, 'Trade create error');
  }
}
