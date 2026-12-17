import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/game';
import { currentPlayer } from '@/lib/social';
import { act, duelView, getDuel, parseAction } from '@/lib/duel';

// GET /api/duels/:id : état du duel vu par le joueur connecté (rattrape aussi les échéances dépassées).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    return NextResponse.json(await duelView(await getDuel(id, me.id), me.id));
  } catch (e) {
    return errorResponse(e, 'Duel read error');
  }
}

// POST /api/duels/:id { action: accept | decline | cancel | forfeit | pick (key) | joker (move) }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const action = parseAction(await req.json().catch(() => null));
    if (!action) return NextResponse.json({ error: 'Action inconnue' }, { status: 400 });
    return NextResponse.json(await duelView(await act(id, me.id, action), me.id));
  } catch (e) {
    return errorResponse(e, 'Duel action error');
  }
}
