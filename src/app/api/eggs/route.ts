import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { errorResponse } from '@/lib/game';
import { currentPlayer } from '@/lib/social';
import { claimFromClient } from '@/lib/eggs';

// GET /api/eggs : nombre d'easter eggs trouvés et indices de ceux qui restent (jamais leur cachette exacte).
export async function GET() {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const eggs = await prisma.easterEgg.findMany({
      where: { active: true },
      select: { id: true, hint: true, finds: { where: { userId: me.id }, select: { foundAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return NextResponse.json({
      total: eggs.length,
      found: eggs.filter((e) => e.finds.length).length,
      hints: eggs.filter((e) => !e.finds.length && e.hint).map((e) => e.hint),
    });
  } catch (e) {
    return errorResponse(e, 'Eggs status error');
  }
}

// POST /api/eggs { trigger, code? } : signale un geste caché. Répond toujours 200 : rien ne trahit un mauvais essai.
export async function POST(req: NextRequest) {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const { trigger, code } = await req.json().catch(() => ({}));
    if (typeof trigger !== 'string' || (code !== undefined && typeof code !== 'string') || (code?.length ?? 0) > 60) {
      return NextResponse.json({ found: [] });
    }
    const granted = await claimFromClient(me.id, trigger, code);
    if (!granted.length) return NextResponse.json({ found: [] });
    const cards = await prisma.card.findMany({ where: { id: { in: granted.map((g) => g.cardId) } } });
    const variants = await prisma.cardScarcity.findMany({ where: { cardId: { in: granted.map((g) => g.cardId) } }, select: { cardId: true, rarity: true, illustrationUrl: true } });
    return NextResponse.json({
      found: granted.map((g) => {
        const card = cards.find((c) => c.id === g.cardId)!;
        const variant = variants.find((v) => v.cardId === g.cardId && v.rarity === g.rarity);
        return {
          instanceId: g.instanceId, rarity: g.rarity, mintNumber: g.mintNumber, maxMint: g.maxMint,
          card: { ...card, illustrationUrl: variant?.illustrationUrl || card.illustrationUrl },
        };
      }),
    });
  } catch (e) {
    return errorResponse(e, 'Eggs claim error');
  }
}
