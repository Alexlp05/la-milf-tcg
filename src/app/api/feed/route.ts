import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/game';
import { currentPlayer, getFeed } from '@/lib/social';

// GET /api/feed?before=<date ISO>&user=<id> : fil d'activité de la bande (ou d'un joueur), du plus récent au plus ancien.
export async function GET(req: NextRequest) {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const { searchParams } = new URL(req.url);
    const before = searchParams.get('before');
    const beforeDate = before ? new Date(before) : undefined;
    const events = await getFeed(me.id, {
      userId: searchParams.get('user') || undefined,
      before: beforeDate && !Number.isNaN(beforeDate.getTime()) ? beforeDate : undefined,
      limit: 30,
    });
    return NextResponse.json({ events });
  } catch (e) {
    return errorResponse(e, 'Feed error');
  }
}
