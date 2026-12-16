import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { supabaseAdmin } from '@/lib/supabase';

/**
 * Ping quotidien déclenché par Vercel Cron (voir vercel.json).
 * Sur l'offre gratuite, Supabase met le projet en pause après ~7 jours sans activité, ce qui coupe toute l'app.
 * Une lecture en base (via Prisma) et une requête à l'API Supabase par jour suffisent à l'en empêcher.
 *
 * Sécurité : Vercel envoie « Authorization: Bearer <CRON_SECRET> » quand la variable CRON_SECRET est définie
 * dans le projet Vercel. Sans ce secret, la route refuse tout appel.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET non configuré' }, { status: 503 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  }

  const [db, api] = await Promise.allSettled([
    prisma.gameConfig.count(),
    (async () => {
      if (!supabaseAdmin) throw new Error('client Supabase non configuré');
      const { error } = await supabaseAdmin.from('game_config').select('key', { count: 'exact', head: true });
      if (error) throw new Error(error.message);
    })(),
  ]);

  const report = {
    db: db.status === 'fulfilled' ? 'ok' : String(db.reason),
    api: api.status === 'fulfilled' ? 'ok' : String(api.reason),
    at: new Date().toISOString(),
  };
  const ok = db.status === 'fulfilled' || api.status === 'fulfilled';
  if (!ok) console.error('keep-alive Supabase en échec :', report);
  return NextResponse.json({ ok, ...report }, { status: ok ? 200 : 500 });
}
