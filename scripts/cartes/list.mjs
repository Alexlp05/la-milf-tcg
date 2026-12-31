// État de l'atelier, en LECTURE SEULE : cartes déjà en jeu (pour le ton et la numérotation)
// et cartes en cours dans cartes/a-faire.
//   node scripts/cartes/list.mjs            résumé
//   node scripts/cartes/list.mjs --full     avec le texte complet des cartes en jeu
import fs from 'node:fs';
import path from 'node:path';
import { A_FAIRE, RARITIES, ROLES, ROLE_OF_TYPE, parseArgs, readIdea } from './lib.mjs';
import { PrismaClient } from '@prisma/client';
import { ALBUMS } from '../../src/lib/albums.ts';

const args = parseArgs(process.argv.slice(2));
const prisma = new PrismaClient();

const [cards, links] = await Promise.all([
  prisma.card.findMany({
    select: { id: true, name: true, title: true, type: true, overallScore: true, actionDescription: true, actionValue: true, loreAlbum: true, family: true, series: true, secret: true },
    orderBy: { id: 'asc' },
  }),
  prisma.cardLink.findMany({ select: { kind: true, cardAId: true, cardBId: true, name: true, effect: true, value: true }, orderBy: { cardAId: 'asc' } }),
]).finally(() => prisma.$disconnect());

const num = (id) => Number(/^card_(\d+)$/.exec(id ?? '')?.[1] ?? 0);

// Cartes en préparation
const drafts = fs.existsSync(A_FAIRE)
  ? fs.readdirSync(A_FAIRE, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => {
    const dir = path.join(A_FAIRE, d.name);
    const p = path.join(dir, 'carte.json');
    const card = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
    const count = (sub) => (fs.existsSync(path.join(dir, sub)) ? fs.readdirSync(path.join(dir, sub)).filter((f) => f.endsWith('.webp')).length : 0);
    const photos = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).length;
    const idea = readIdea(dir);
    return { slug: d.name, id: card?.id ?? null, name: card?.name ?? null, type: card?.type ?? idea?.type ?? null, family: card?.family ?? idea?.famille ?? null, photos, idee: !!idea,
      texte: !!card, raretes: Object.keys(card?.scarcity ?? {}), propositions: count('propositions'), choix: card?.illustration?.choice ?? null, variantes: count('variantes') };
  })
  : [];

const used = new Set([...cards.map((c) => num(c.id)), ...drafts.filter((d) => !d.slug.startsWith('essai-')).map((d) => num(d.id))]);

console.log(`Cartes en jeu : ${cards.length}`);
console.log('Catégories (champ « family », orthographe exacte) et prochain identifiant libre :');
for (const a of ALBUMS) {
  let n = a.from;
  while (used.has(n)) n++;
  console.log(`  ${a.family.padEnd(14)} ${String(cards.filter((c) => c.family === a.family).length).padStart(3)} carte(s) · prochaine : card_${String(n).padStart(3, '0')}`);
}
if (args.full) console.log(JSON.stringify(cards, null, 2));
else for (const c of cards) console.log(`  ${c.id} [${c.type}] ${c.name} — ${c.title}${c.family ? ` (${c.family})` : ''}${c.secret ? ' 🥚 secrète' : ''}`);

// Règles des duels déjà en place (pour proposer des combos et faiblesses qui ne font pas doublon).
const nameOf = (id) => cards.find((c) => c.id === id)?.name ?? id;
console.log(`\nCombos et faiblesses de duel : ${links.length}`);
for (const l of links) {
  console.log(l.kind === 'COMBO'
    ? `  🔗 ${l.cardAId} ${nameOf(l.cardAId)} + ${l.cardBId} ${nameOf(l.cardBId)} : « ${l.name} » (${l.effect === 'CRIT' ? '1er coup critique' : `+${l.value} ${l.effect === 'HEAL' ? 'PV' : l.effect}`})`
    : `  😱 ${l.cardAId} ${nameOf(l.cardAId)} craint ${l.cardBId} ${nameOf(l.cardBId)} : « ${l.name} » (−${l.value} ATT)`);
}

console.log(`\nEn préparation (cartes/a-faire) : ${drafts.length}`);
if (drafts.length) {
  const byRole = Object.fromEntries(ROLES.map((r) => [r, drafts.filter((d) => d.type && ROLE_OF_TYPE[d.type] === r).length]));
  console.log(`  Rôles en duel : ${ROLES.map((r) => `${r} ${byRole[r]}`).join(' · ')} · prêtes à écrire (photos + idée) : ${drafts.filter((d) => d.photos && d.idee && !d.texte).length}`);
}
const chosen = drafts.filter((d) => d.raretes.length);
if (chosen.length) console.log(`  Raretés choisies (${chosen.length} carte(s)) : ${RARITIES.map((r) => `${r} ${chosen.filter((d) => d.raretes.includes(r)).length}`).join(' · ')}`);
for (const d of drafts) {
  console.log(`  ${d.slug} → ${d.id ?? '—'} ${d.name ?? ''}${d.family ? ` (${d.family})` : ''} | photos ${d.photos} | idée ${d.idee ? 'oui' : 'NON'} | texte ${d.texte ? 'oui' : 'non'} | raretés ${d.raretes.join('+') || '—'} | propositions ${d.propositions} | choix ${d.choix ?? '—'} | variantes ${d.variantes}`);
}
