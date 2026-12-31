// Range les cartes par catégorie, les numérote et pose les règles de duel, d'après un plan privé (jamais dans le dépôt).
//   node --env-file=.env scripts/cartes/classer.mjs         simulation : affiche ce qui changerait
//   node --env-file=.env scripts/cartes/classer.mjs --go    applique (base de PROD) puis met à jour les fichiers de cartes/
//
// Plan : cartes/_plans/classement.json { "categories": { "La Milf": ["nom", …] }, "textes": { "nom": { champ: valeur } }, "reglages": { CLE: valeur } }
//        cartes/_plans/duel-liens.json [ { kind, a, b, name, effect, value } ] : a et b sont des noms de cartes
// Les numéros viennent de src/lib/albums.ts : chaque catégorie a sa plage, dans l'ordre du plan.
// Ne touche ni aux illustrations, ni aux stocks, ni aux exemplaires des joueurs. Peut être relancé sans risque.
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ALBUMS, albumOf } from '../../src/lib/albums.ts';
import { A_FAIRE, CARTES, PUBLIEES, die, parseArgs } from './lib.mjs';

const GO = !!parseArgs(process.argv.slice(2)).go;
const read = (f) => JSON.parse(fs.readFileSync(path.join(CARTES, '_plans', f), 'utf8'));
const plan = read('classement.json');
const rules = read('duel-liens.json');
const TEXT_FIELDS = ['name', 'title', 'actionDescription', 'actionValue', 'loreAlbum', 'overallScore'];
const cardId = (n) => `card_${String(n).padStart(3, '0')}`;
const prisma = new PrismaClient();

try {
  const cards = await prisma.card.findMany({ orderBy: { id: 'asc' } });
  const byName = new Map(cards.map((c) => [c.name, c]));

  // ---------------------------------------------------------------- le plan est-il complet ?
  const problems = [];
  if (byName.size !== cards.length) problems.push('deux cartes portent le même nom');
  const target = new Map(); // nom → { family, id }
  for (const [family, names] of Object.entries(plan.categories)) {
    const album = albumOf(family);
    if (!album) { problems.push(`catégorie inconnue de src/lib/albums.ts : ${family}`); continue; }
    const next = ALBUMS[ALBUMS.indexOf(album) + 1];
    if (next && album.from + names.length > next.from) problems.push(`${family} déborde sur les numéros de ${next.family}`);
    names.forEach((name, i) => {
      if (target.has(name)) problems.push(`${name} est rangée deux fois`);
      if (!byName.has(name)) problems.push(`carte introuvable en jeu : ${name}`);
      target.set(name, { family, id: cardId(album.from + i) });
    });
  }
  for (const c of cards) if (!target.has(c.name)) problems.push(`carte sans catégorie : ${c.id} ${c.name}`);
  for (const l of rules) for (const n of [l.a, l.b]) if (!byName.has(n)) problems.push(`duel « ${l.name} » : carte introuvable ${n}`);
  for (const [n, t] of Object.entries(plan.textes)) {
    if (!byName.has(n)) problems.push(`texte : carte introuvable ${n}`);
    for (const k of Object.keys(t)) if (!TEXT_FIELDS.includes(k)) problems.push(`texte de ${n} : champ interdit ${k}`);
  }
  // Renuméroter n'est sûr que si toutes les clés étrangères vers les cartes suivent.
  const fks = await prisma.$queryRawUnsafe(`
    select con.conrelid::regclass::text as "table", con.confupdtype::text as "onUpdate"
    from pg_constraint con where con.contype = 'f' and con.confrelid = 'public.cards'::regclass`);
  for (const f of fks) if (f.onUpdate !== 'c') problems.push(`${f.table} ne suit pas les changements d'identifiant`);
  if (problems.length) die(`Plan refusé, rien n'est modifié :\n  - ${problems.join('\n  - ')}`);

  const map = new Map(cards.map((c) => [c.id, target.get(c.name).id]).filter(([from, to]) => from !== to));
  const swap = (id) => map.get(id) ?? id;
  const swapText = (s) => s.replace(/card_\d{3,}/g, swap);
  const links = rules.map((l) => {
    const [a, b] = [target.get(l.a).id, target.get(l.b).id];
    const [cardAId, cardBId] = l.kind === 'COMBO' ? [a, b].sort() : [a, b]; // un duo est symétrique
    return { kind: l.kind, cardAId, cardBId, name: l.name, effect: l.effect, value: l.value };
  });
  const oldLinks = await prisma.cardLink.count();

  // Brouillons de l'atelier : ils prennent les numéros libres de leur catégorie (les essais ne comptent pas).
  const dirs = [PUBLIEES, A_FAIRE].filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('essai-')).map((e) => path.join(d, e.name, 'carte.json')).filter((f) => fs.existsSync(f)));
  const used = new Set([...target.values()].map((t) => t.id));
  const files = dirs.map((file) => {
    const card = JSON.parse(fs.readFileSync(file, 'utf8'));
    const live = target.get(card.name);
    if (live) return { file, card, ...live };
    const family = plan.brouillons?.[card.name] ?? card.family;
    const album = albumOf(family);
    if (!album) return { file, card, family: card.family, id: card.id };
    let n = album.from;
    while (used.has(cardId(n))) n++;
    used.add(cardId(n));
    return { file, card, family, id: cardId(n) };
  });

  // ---------------------------------------------------------------- résumé
  console.log(GO ? '\nCLASSEMENT (base réelle)' : '\nSIMULATION : rien n\'est modifié (ajoute --go pour appliquer)');
  for (const { family } of ALBUMS) {
    const list = cards.filter((c) => target.get(c.name).family === family).sort((a, b) => target.get(a.name).id.localeCompare(target.get(b.name).id));
    if (list.length) console.log(`\n${family}`);
    for (const c of list) console.log(`  ${target.get(c.name).id.slice(5)}  ${c.name.padEnd(24)} ${c.id === target.get(c.name).id ? '' : `(était ${c.id.slice(5)})`}${c.family === family ? '' : ` (était dans ${c.family})`}`);
  }
  const drafts = files.filter((f) => !byName.has(f.card.name));
  if (drafts.length) console.log(`\nBrouillons : ${drafts.map((f) => `${f.card.name} ${f.card.id} → ${f.id} (${f.family})`).join(' · ')}`);
  console.log('\nTextes retouchés');
  for (const [n, t] of Object.entries(plan.textes)) for (const [k, v] of Object.entries(t)) if (byName.get(n)[k] !== v) console.log(`  ${n} · ${k}\n    avant : ${byName.get(n)[k]}\n    après : ${v}`);
  console.log(`\nDuels : ${links.filter((l) => l.kind === 'COMBO').length} duos et ${links.filter((l) => l.kind === 'WEAKNESS').length} bêtes noires (remplacent les ${oldLinks} règles en place)`);
  console.log(`Réglages : ${Object.entries(plan.reglages ?? {}).map(([k, v]) => `${k} ${JSON.stringify(v)}`).join(' · ') || 'aucun'}`);
  if (!GO) process.exit(0);

  // ---------------------------------------------------------------- base, tout ou rien
  // Nouveaux types de boosters : ajout seul, hors transaction (Postgres l'exige avant de pouvoir les utiliser).
  for (const v of ['VIREE', 'REFS']) await prisma.$executeRawUnsafe(`ALTER TYPE "PackType" ADD VALUE IF NOT EXISTS '${v}'`);
  await prisma.$transaction(async (tx) => {
    // En deux temps (identifiants provisoires) pour ne jamais percuter une carte pas encore déplacée.
    for (const from of map.keys()) await tx.$executeRawUnsafe('update cards set id = $1 where id = $2', `tmp_${from}`, from);
    for (const [from, to] of map) await tx.$executeRawUnsafe('update cards set id = $1 where id = $2', to, `tmp_${from}`);
    for (const c of cards) await tx.card.update({ where: { id: target.get(c.name).id }, data: { family: target.get(c.name).family, ...plan.textes[c.name] } });
    // Le fil d'activité et les duels gardent des identifiants de cartes sans clé étrangère.
    for (const a of await tx.activity.findMany({ where: { cardId: { in: [...map.keys()] } }, select: { id: true, cardId: true } })) {
      await tx.activity.update({ where: { id: a.id }, data: { cardId: swap(a.cardId) } });
    }
    for (const d of await tx.duel.findMany({ select: { id: true, state: true } })) {
      await tx.duel.update({ where: { id: d.id }, data: { state: JSON.parse(swapText(JSON.stringify(d.state))) } });
    }
    await tx.cardLink.deleteMany({});
    await tx.cardLink.createMany({ data: links });
    for (const [key, v] of Object.entries(plan.reglages ?? {})) {
      const value = JSON.stringify(v);
      await tx.gameConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
    }
  }, { timeout: 60_000 });

  // ---------------------------------------------------------------- fichiers de l'atelier
  if (process.env.SANS_FICHIERS) { console.log('\nBase à jour (fichiers laissés tels quels).'); process.exit(0); }
  let rewritten = 0;
  for (const { file, card, id, family } of files) {
    const next = { ...card, id, family, ...plan.textes[card.name] };
    for (const c of next.duel?.combos ?? []) c.with = swap(c.with);
    for (const w of next.duel?.weaknesses ?? []) w.fears = swap(w.fears);
    fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
    rewritten++;
  }
  console.log(`\nBase à jour, ${rewritten} fichiers de l'atelier aussi.`);
} finally {
  await prisma.$disconnect();
}
