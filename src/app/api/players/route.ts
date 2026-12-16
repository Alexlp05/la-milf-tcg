import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/game';
import { currentPlayer, getLeaderboard } from '@/lib/social';

// GET /api/players : tous les joueurs approuvés avec leurs rangs (classement et choix du partenaire d'échange).
export async function GET() {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const board = await getLeaderboard();
    return NextResponse.json({ ...board, me: me.id });
  } catch (e) {
    return errorResponse(e, 'Players error');
  }
}
