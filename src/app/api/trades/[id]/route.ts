import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { GameError, errorResponse, withTransaction } from '@/lib/game';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const me = session.user.id;
    const { action } = await req.json().catch(() => ({})); // accept | reject | cancel

    const trade = await prisma.trade.findUnique({ where: { id } });
    if (!trade) return NextResponse.json({ error: 'Trade non trouvé' }, { status: 404 });
    if (trade.status !== 'PENDING') return NextResponse.json({ error: 'Déjà traité' }, { status: 400 });

    if (action === 'cancel' || action === 'reject') {
      const isCancel = action === 'cancel';
      if ((isCancel ? trade.fromUserId : trade.toUserId) !== me) return NextResponse.json({ error: 'Non autorisé' }, { status: 403 });
      const done = await prisma.trade.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: isCancel ? 'CANCELLED' : 'REJECTED', decidedAt: new Date() },
      });
      if (done.count !== 1) return NextResponse.json({ error: 'Déjà traité' }, { status: 400 });
      return NextResponse.json({ trade: await prisma.trade.findUnique({ where: { id } }) });
    }

    if (action === 'accept') {
      if (trade.toUserId !== me) return NextResponse.json({ error: 'Non autorisé' }, { status: 403 });

      // Chaque étape est conditionnelle : une double acceptation, une carte recyclée ou déjà échangée
      // entre-temps, ou un solde insuffisant annulent tout l'échange.
      await withTransaction(async (tx) => {
        const accepted = await tx.trade.updateMany({
          where: { id, status: 'PENDING', toUserId: me },
          data: { status: 'ACCEPTED', decidedAt: new Date() },
        });
        if (accepted.count !== 1) throw new GameError('Déjà traité');

        const fee = await tx.user.updateMany({
          where: { id: trade.fromUserId, dustBalance: { gte: trade.dustFee } },
          data: { dustBalance: { decrement: trade.dustFee } },
        });
        if (fee.count !== 1) throw new GameError(`Offreur n’a plus assez de poussière (${trade.dustFee})`);

        const offered = await tx.userCard.updateMany({
          where: { instanceId: trade.offeredInstanceId, ownerId: trade.fromUserId, isDusted: false },
          data: { ownerId: trade.toUserId },
        });
        if (offered.count !== 1) throw new GameError('Carte offerte plus disponible');

        if (trade.requestedInstanceId) {
          const requested = await tx.userCard.updateMany({
            where: { instanceId: trade.requestedInstanceId, ownerId: trade.toUserId, isDusted: false },
            data: { ownerId: trade.fromUserId },
          });
          if (requested.count !== 1) throw new GameError('Ta carte demandée plus disponible');
        }
      });

      return NextResponse.json({ trade: await prisma.trade.findUnique({ where: { id } }) });
    }

    return NextResponse.json({ error: 'action invalide' }, { status: 400 });
  } catch (e) {
    return errorResponse(e, 'Trade update error');
  }
}
