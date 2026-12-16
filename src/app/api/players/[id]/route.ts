import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/game';
import { currentPlayer, getProfile } from '@/lib/social';

// GET /api/players/<id> : profil public (vitrine, familles, collection), cartes masquées selon ce que possède le visiteur.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await currentPlayer();
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: me.status });
    const { id } = await params;
    const profile = await getProfile(me.id, id === 'me' ? me.id : id);
    if (!profile) return NextResponse.json({ error: 'Joueur introuvable' }, { status: 404 });
    return NextResponse.json(profile);
  } catch (e) {
    return errorResponse(e, 'Profile error');
  }
}
