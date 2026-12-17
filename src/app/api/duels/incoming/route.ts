import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/game';
import { currentPlayer } from '@/lib/social';
import { getIncoming } from '@/lib/duel';

// GET /api/duels/incoming : invitations reçues en attente (bandeau affiché partout dans l'app).
export async function GET() {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    return NextResponse.json({ invites: await getIncoming(me.id) });
  } catch (e) {
    return errorResponse(e, 'Duel incoming error');
  }
}
