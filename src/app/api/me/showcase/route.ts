import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { errorResponse } from '@/lib/game';
import { currentPlayer } from '@/lib/social';
import { SHOWCASE_SIZE } from '@/lib/social-types';

// PUT { instanceIds: string[] } : choisit les cartes de sa vitrine (jusqu'à 3, dans l'ordre, exemplaires possédés).
export async function PUT(req: NextRequest) {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const { instanceIds } = await req.json().catch(() => ({}));
    if (!Array.isArray(instanceIds) || !instanceIds.every((id) => typeof id === 'string')) {
      return NextResponse.json({ error: 'instanceIds requis' }, { status: 400 });
    }
    const ids = [...new Set(instanceIds as string[])];
    if (ids.length > SHOWCASE_SIZE) return NextResponse.json({ error: `${SHOWCASE_SIZE} cartes maximum` }, { status: 400 });
    const owned = await prisma.userCard.count({ where: { instanceId: { in: ids }, ownerId: me.id, isDusted: false } });
    if (owned !== ids.length) return NextResponse.json({ error: 'Carte introuvable dans ta collection' }, { status: 400 });
    await prisma.user.update({ where: { id: me.id }, data: { showcase: ids } });
    return NextResponse.json({ showcase: ids });
  } catch (e) {
    return errorResponse(e, 'Showcase error');
  }
}
