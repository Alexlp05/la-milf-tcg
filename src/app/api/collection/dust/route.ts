import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { GameError, errorResponse, withTransaction } from '@/lib/game';

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    const userId = session.user.id;

    const { instanceId } = await req.json().catch(() => ({}));
    if (!instanceId) return NextResponse.json({ error: 'instanceId requis' }, { status: 400 });

    const userCard = await prisma.userCard.findUnique({ where: { instanceId } });
    if (!userCard || userCard.ownerId !== userId) return NextResponse.json({ error: 'Carte non trouvée' }, { status: 404 });
    if (userCard.isDusted) return NextResponse.json({ error: 'Déjà recyclée' }, { status: 400 });

    await withTransaction(async (tx) => {
      // Retour au stock : libère le numéro pour qu'il soit retirable.
      // Verrouille aussi la ligne de stock : les recyclages d'une même carte passent l'un après l'autre.
      await tx.cardScarcity.updateMany({
        where: { cardId: userCard.cardId, rarity: userCard.pulledRarity, currentSupply: { gt: 0 } },
        data: { currentSupply: { decrement: 1 } },
      });

      // Marquage conditionnel : un double tap ne peut recycler (et payer) qu'une seule fois.
      const dusted = await tx.userCard.updateMany({
        where: { instanceId, ownerId: userId, isDusted: false },
        data: { isDusted: true },
      });
      if (dusted.count !== 1) throw new GameError('Déjà recyclée');

      // Autorise tout doublon, mais garde toujours au moins 1 exemplaire de la même variante.
      const remaining = await tx.userCard.count({
        where: { ownerId: userId, cardId: userCard.cardId, pulledRarity: userCard.pulledRarity, isDusted: false },
      });
      if (remaining < 1) throw new GameError('Impossible de recycler ton dernier exemplaire de cette variante');

      await tx.user.update({ where: { id: userId }, data: { dustBalance: { increment: userCard.dustValue } } });
    });

    return NextResponse.json({ dustGained: userCard.dustValue });
  } catch (e) {
    return errorResponse(e, 'Dust error');
  }
}
