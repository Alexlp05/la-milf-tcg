import { NextRequest, NextResponse } from 'next/server';
import { Rarity } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/admin';
import { errorResponse } from '@/lib/game';
import { EGG_TRIGGERS, EggTrigger } from '@/lib/game-constants';
import { hashSecret, normalizeSecret } from '@/lib/eggs';

const RARITIES: Rarity[] = ['COMMUNE', 'RARE', 'ULTRA_RARE', 'SHINY', 'GOLD'];

// GET : easter eggs (le mot secret n'est jamais renvoyé, seulement s'il existe).
export async function GET() {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const eggs = await prisma.easterEgg.findMany({
    include: { card: { select: { id: true, name: true, secret: true } }, _count: { select: { finds: true } } },
    orderBy: { createdAt: 'asc' },
  });
  return NextResponse.json({
    triggers: EGG_TRIGGERS,
    eggs: eggs.map(({ secretHash, _count, ...e }) => ({ ...e, hasSecret: !!secretHash, finds: _count.finds })),
  });
}

// POST { id, trigger, cardId, rarity, hint?, active?, secret? } : crée ou modifie un easter egg.
// Le mot secret (déclencheur « code ») est haché ici et n'est stocké nulle part en clair.
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const b = await req.json().catch(() => ({}));
    const id = typeof b.id === 'string' ? b.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) : '';
    const trigger = b.trigger as EggTrigger;
    if (!id) return NextResponse.json({ error: 'Identifiant requis (ex. egg_logo)' }, { status: 400 });
    if (!(trigger in EGG_TRIGGERS)) return NextResponse.json({ error: 'Déclencheur inconnu' }, { status: 400 });
    if (!RARITIES.includes(b.rarity)) return NextResponse.json({ error: 'Rareté inconnue' }, { status: 400 });
    const card = typeof b.cardId === 'string' ? await prisma.card.findUnique({ where: { id: b.cardId }, select: { id: true } }) : null;
    if (!card) return NextResponse.json({ error: 'Carte inconnue' }, { status: 400 });
    const variant = await prisma.cardScarcity.findUnique({ where: { cardId_rarity: { cardId: card.id, rarity: b.rarity } } });
    if (!variant) return NextResponse.json({ error: 'Cette carte n’existe pas dans cette rareté (ajoute la variante dans Cartes & Stocks)' }, { status: 400 });

    const existing = await prisma.easterEgg.findUnique({ where: { id }, select: { secretHash: true } });
    let secretHash = existing?.secretHash ?? null;
    if (trigger === 'code') {
      if (typeof b.secret === 'string' && b.secret.trim()) {
        if (normalizeSecret(b.secret).length < 4) return NextResponse.json({ error: 'Mot secret trop court (4 lettres ou chiffres minimum)' }, { status: 400 });
        secretHash = hashSecret(b.secret);
      }
      if (!secretHash) return NextResponse.json({ error: 'Mot secret requis pour ce déclencheur' }, { status: 400 });
    } else secretHash = null;

    const data = {
      trigger, cardId: card.id, rarity: b.rarity as Rarity, secretHash,
      hint: typeof b.hint === 'string' && b.hint.trim() ? b.hint.trim().slice(0, 140) : null,
      active: b.active !== false,
    };
    await prisma.easterEgg.upsert({ where: { id }, create: { id, ...data }, update: data });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e, 'Admin egg error');
  }
}

// DELETE ?id=
export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id requis' }, { status: 400 });
  await prisma.$transaction([
    prisma.easterEggFind.deleteMany({ where: { eggId: id } }),
    prisma.easterEgg.deleteMany({ where: { id } }),
  ]);
  return NextResponse.json({ ok: true });
}
