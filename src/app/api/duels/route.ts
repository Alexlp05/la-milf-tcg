import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/game';
import { currentPlayer } from '@/lib/social';
import { createInvite, getLobby } from '@/lib/duel';

// GET /api/duels : salon des duels (joueurs, invitations, duels en cours, historique, classement de la semaine).
export async function GET() {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    return NextResponse.json(await getLobby(me.id));
  } catch (e) {
    return errorResponse(e, 'Duel lobby error');
  }
}

// POST /api/duels { opponentId, mode: 'DRAFT' | 'DECK' } : défier un joueur.
export async function POST(req: NextRequest) {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const { opponentId, mode } = await req.json().catch(() => ({}));
    if (typeof opponentId !== 'string' || (mode !== 'DRAFT' && mode !== 'DECK')) {
      return NextResponse.json({ error: 'opponentId et mode requis' }, { status: 400 });
    }
    const duel = await createInvite(me.id, opponentId, mode);
    return NextResponse.json({ id: duel.id });
  } catch (e) {
    return errorResponse(e, 'Duel invite error');
  }
}
