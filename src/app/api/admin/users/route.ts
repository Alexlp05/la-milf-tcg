import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { releaseOwnedCardsToStock, withTransaction } from '@/lib/game';
import { PRESTIGE_BONUS } from '@/lib/social';
import { UserStatus, UserRole } from '@prisma/client';

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { error: 'Non authentifié', status: 401 };
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user || user.role !== 'ADMIN') return { error: 'Accès refusé', status: 403 };
  return { user };
}

export async function GET() {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const users = await prisma.user.findMany({
    include: {
      _count: { select: { cards: true, boosters: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Enrich with rarity breakdown + score
  const enriched = await Promise.all(users.map(async (u) => {
    const cards = await prisma.userCard.findMany({
      where: { ownerId: u.id, isDusted: false },
      include: { card: true },
    });
    const byRarity: Record<string, number> = {};
    let score = 0;
    for (const c of cards) {
      byRarity[c.pulledRarity] = (byRarity[c.pulledRarity] || 0) + 1;
      score += c.card.overallScore + PRESTIGE_BONUS[c.pulledRarity];
    }
    const unique = new Set(cards.map(c=> `${c.cardId}-${c.pulledRarity}`)).size;
    return { ...u, stats: { byRarity, score, total: cards.length, unique } };
  }));

  // ranking by score desc
  enriched.sort((a,b)=> b.stats.score - a.stats.score);
  return NextResponse.json({ users: enriched });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { userId, status, role } = await req.json();

  if (userId === auth.user.id && (status === 'BANNED' || role === 'PLAYER')) {
    return NextResponse.json({ error: 'Action interdite sur son propre compte' }, { status: 400 });
  }

  const updateData: { status?: UserStatus; role?: UserRole; approvedAt?: Date | null } = {};
  if (status) updateData.status = status as UserStatus;
  if (role) updateData.role = role as UserRole;
  if (status === 'APPROVED') updateData.approvedAt = new Date();
  if (status === 'PENDING') updateData.approvedAt = null;

  const updated = await prisma.user.update({
    where: { id: userId },
    data: updateData,
  });

  return NextResponse.json({ user: updated });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');
  if (!userId) return NextResponse.json({ error: 'userId requis' }, { status: 400 });
  if (userId === auth.user.id) return NextResponse.json({ error: 'Impossible de se supprimer soi-même' }, { status: 400 });
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return NextResponse.json({ error: 'Non trouvé' }, { status: 404 });
  const released = await withTransaction(async (tx) => {
    // Ses exemplaires retournent au stock avant d'être effacés : ses numéros redeviennent tirables.
    const n = await releaseOwnedCardsToStock(tx, userId);
    await tx.userCard.deleteMany({ where: { ownerId: userId } });
    await tx.boosterPack.deleteMany({ where: { ownerId: userId } });
    await tx.session.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
    return n;
  });
  return NextResponse.json({ ok: true, released });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { userId, action } = await req.json();
  if (!userId || action !== 'reset') return NextResponse.json({ error: 'action reset requis' }, { status: 400 });
  if (userId === auth.user.id) return NextResponse.json({ error: 'Impossible de se reset soi-même' }, { status: 400 });
  // reset : cartes rendues au stock puis supprimées, boosters supprimés, poussière à 0 (le statut ne change pas)
  const released = await withTransaction(async (tx) => {
    const n = await releaseOwnedCardsToStock(tx, userId);
    await tx.userCard.deleteMany({ where: { ownerId: userId } });
    await tx.boosterPack.deleteMany({ where: { ownerId: userId } });
    await tx.user.update({ where: { id: userId }, data: { dustBalance: 0, showcase: [] } });
    // Son historique dans le fil d'activité part avec ses cartes.
    await tx.activity.deleteMany({ where: { OR: [{ userId }, { otherUserId: userId }] } });
    // Ses offres en attente portent sur des cartes qui n'existent plus : on les annule.
    await tx.trade.updateMany({
      where: { status: 'PENDING', OR: [{ fromUserId: userId }, { toUserId: userId }] },
      data: { status: 'CANCELLED', decidedAt: new Date() },
    });
    return n;
  });
  return NextResponse.json({ ok: true, released });
}