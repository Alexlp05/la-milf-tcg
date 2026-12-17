import { NextRequest, NextResponse } from 'next/server';
import { CardLinkKind, ComboEffect, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/admin';
import { errorResponse } from '@/lib/game';

const KINDS: CardLinkKind[] = ['COMBO', 'WEAKNESS'];
const EFFECTS: ComboEffect[] = ['ATT', 'DEF', 'CRIT', 'HEAL'];

// GET : combos et faiblesses nommés entre cartes (règles des duels).
export async function GET() {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const links = await prisma.cardLink.findMany({
    include: { cardA: { select: { id: true, name: true } }, cardB: { select: { id: true, name: true } } },
    orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
  });
  return NextResponse.json({ links });
}

// POST { kind, cardAId, cardBId, name, effect, value } : crée ou remplace un combo (A + B) ou une faiblesse (A craint B).
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const b = await req.json().catch(() => ({}));
    const kind = b.kind as CardLinkKind;
    const effect = (kind === 'WEAKNESS' ? 'ATT' : b.effect) as ComboEffect;
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : '';
    const value = Math.round(Number(b.value));
    if (!KINDS.includes(kind) || !EFFECTS.includes(effect)) return NextResponse.json({ error: 'Type ou effet inconnu' }, { status: 400 });
    if (typeof b.cardAId !== 'string' || typeof b.cardBId !== 'string' || b.cardAId === b.cardBId) {
      return NextResponse.json({ error: 'Deux cartes différentes requises' }, { status: 400 });
    }
    if (!name) return NextResponse.json({ error: 'Nom requis' }, { status: 400 });
    if (!Number.isFinite(value) || value < 0 || value > 50) return NextResponse.json({ error: 'Valeur entre 0 et 50' }, { status: 400 });
    // Un combo est symétrique : on range la paire dans l'ordre pour éviter les doublons A+B / B+A.
    const [cardAId, cardBId] = kind === 'COMBO' ? [b.cardAId, b.cardBId].sort() : [b.cardAId, b.cardBId];
    const link = await prisma.cardLink.upsert({
      where: { kind_cardAId_cardBId: { kind, cardAId, cardBId } },
      create: { kind, cardAId, cardBId, name, effect, value },
      update: { name, effect, value },
    });
    return NextResponse.json({ link });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') return NextResponse.json({ error: 'Carte inconnue' }, { status: 400 });
    return errorResponse(e, 'Admin link error');
  }
}

// DELETE ?id=
export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id requis' }, { status: 400 });
  await prisma.cardLink.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}
