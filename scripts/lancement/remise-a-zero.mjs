// Remise à zéro du jour du lancement : tout le monde repart de rien, les cartes de test disparaissent,
// et les vraies cartes sont renumérotées à partir de N°001.
//   node --env-file=.env scripts/lancement/remise-a-zero.mjs         simulation : affiche ce qui serait fait
//   node --env-file=.env scripts/lancement/remise-a-zero.mjs --go    exécute (base de PROD, irréversible)
//
// Efface pour tous les joueurs : exemplaires, boosters, poussière, vitrines, échanges, fil d'activité,
// duels, podiums et easter eggs trouvés ; remet à zéro les numéros de série tirés.
// Garde : les comptes (et leur statut), les réglages du jeu, les vraies cartes, leurs combos et leurs easter eggs.
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { A_FAIRE, PUBLIEES, parseArgs } from '../cartes/lib.mjs';

/** Cartes de test, décidé le 17 décembre 2026 : card_001 à card_009 (card_010, T-Max · Ty Zef, est une vraie carte). */
const TEST_CARDS = ['card_001', 'card_002', 'card_003', 'card_004', 'card_005', 'card_006', 'card_007', 'card_008', 'card_009'];

const args = parseArgs(process.argv.slice(2));
const GO = !!args.go;
const prisma = new PrismaClient();

const num = (id) => Number(/^card_(\d+)$/.exec(id ?? '')?.[1] ?? NaN);
const cardId = (n) => `card_${String(n).padStart(3, '0')}`;

try {
  // ---------------------------------------------------------------- état actuel
  const cards = await prisma.card.findMany({ select: { id: true, name: true, title: true, secret: true }, orderBy: { id: 'asc' } });
  const tests = cards.filter((c) => TEST_CARDS.includes(c.id));
  const real = cards.filter((c) => !TEST_CARDS.includes(c.id)).sort((a, b) => num(a.id) - num(b.id));
  const odd = real.filter((c) => Number.isNaN(num(c.id)));
  if (odd.length) throw new Error(`Identifiants inattendus : ${odd.map((c) => c.id).join(', ')}`);

  // Vraies cartes numérotées N°001, N°002… dans leur ordre actuel.
  const renumber = real.map((c, i) => ({ from: c.id, to: cardId(i + 1), name: c.name })).filter((r) => r.from !== r.to);
  const map = new Map(renumber.map((r) => [r.from, r.to]));

  // Renuméroter n'est sûr que si toutes les clés étrangères vers les cartes suivent (ON UPDATE CASCADE).
  const fks = await prisma.$queryRawUnsafe(`
    select tc.table_name as "table", kcu.column_name as "column", rc.update_rule as "onUpdate"
    from information_schema.referential_constraints rc
    join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name and tc.table_schema = 'public'
    join information_schema.key_column_usage kcu on kcu.constraint_name = rc.constraint_name and kcu.table_schema = 'public'
    join information_schema.constraint_column_usage ccu on ccu.constraint_name = rc.unique_constraint_name and ccu.table_schema = 'public'
    where ccu.table_name = 'cards'`);
  const stuck = fks.filter((f) => f.onUpdate !== 'CASCADE');
  if (renumber.length && stuck.length) {
    throw new Error(`Renumérotation impossible : ${stuck.map((f) => `${f.table}.${f.column} (${f.onUpdate})`).join(', ')} ne suit pas les changements d'identifiant`);
  }

  const [userCards, boosters, trades, activities, duels, podiums, eggFinds, links, users, minted] = await Promise.all([
    prisma.userCard.count(),
    prisma.boosterPack.count(),
    prisma.trade.count(),
    prisma.activity.count(),
    prisma.duel.count(),
    prisma.duelPodium.count(),
    prisma.easterEggFind.count(),
    prisma.cardLink.count({ where: { OR: [{ cardAId: { in: TEST_CARDS } }, { cardBId: { in: TEST_CARDS } }] } }),
    prisma.user.findMany({ select: { name: true, dustBalance: true, showcase: true } }),
    prisma.cardScarcity.count({ where: { currentSupply: { gt: 0 } } }),
  ]);

  // Fichiers de l'atelier (cartes/) qui portent des identifiants à renuméroter.
  const localFiles = [PUBLIEES, A_FAIRE].filter((d) => fs.existsSync(d)).flatMap((d) =>
    fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name, 'carte.json')).filter((f) => fs.existsSync(f)));
  // Brouillons pas encore publiés : ils reprennent la numérotation juste après les vraies cartes.
  const drafts = localFiles
    .map((f) => ({ file: f, card: JSON.parse(fs.readFileSync(f, 'utf8')) }))
    .filter(({ card }) => card.id && !cards.some((c) => c.id === card.id))
    .sort((a, b) => num(a.card.id) - num(b.card.id));
  drafts.forEach(({ card }, i) => {
    const to = cardId(real.length + 1 + i);
    if (card.id !== to) map.set(card.id, to);
  });

  // ---------------------------------------------------------------- résumé
  const line = (label, n) => console.log(`  ${label.padEnd(38)} ${n}`);
  console.log(GO ? '\nREMISE À ZÉRO (base de prod)\n' : '\nSIMULATION : rien n\'est modifié (ajoute --go pour exécuter)\n');
  console.log('Effacé pour tous les joueurs :');
  line('exemplaires de cartes', userCards);
  line('boosters (ouverts ou non)', boosters);
  line('échanges', trades);
  line('événements du fil d\'activité', activities);
  line('duels / podiums', `${duels} / ${podiums}`);
  line('easter eggs trouvés', eggFinds);
  line('variantes dont les numéros repartent à 1', minted);
  console.log('  poussière et vitrine remises à zéro :', users.map((u) => `${u.name ?? '?'} (${u.dustBalance} poussière, vitrine ${u.showcase.length})`).join(' · '));
  console.log(`\nCartes de test supprimées (${tests.length}), avec leurs ${links} combos et faiblesses :`);
  for (const c of tests) console.log(`  ${c.id}  ${c.name} · ${c.title}`);
  console.log(`\nVraies cartes gardées : ${real.length}`);
  for (const c of real) console.log(`  ${c.id}${map.has(c.id) ? ` → ${map.get(c.id)}` : ''}  ${c.name} · ${c.title}${c.secret ? ' (secrète)' : ''}`);
  if (drafts.length) {
    console.log(`\nBrouillons de l'atelier renumérotés (${drafts.length}) :`);
    for (const { card } of drafts) console.log(`  ${card.id}${map.has(card.id) ? ` → ${map.get(card.id)}` : ''}  ${card.name ?? '(sans nom)'}`);
  }
  if (!GO) process.exit(0);

  // ---------------------------------------------------------------- exécution
  await prisma.$transaction(async (tx) => {
    await tx.trade.deleteMany({});
    await tx.duelPodium.deleteMany({});
    await tx.duel.deleteMany({});
    await tx.easterEggFind.deleteMany({});
    await tx.activity.deleteMany({});
    await tx.userCard.deleteMany({});
    await tx.boosterPack.deleteMany({});
    await tx.user.updateMany({ data: { dustBalance: 0, showcase: [] } });
    await tx.cardScarcity.updateMany({ data: { currentSupply: 0 } });
    await tx.card.deleteMany({ where: { id: { in: TEST_CARDS } } });
    // En deux temps (identifiants provisoires) pour ne jamais percuter une carte pas encore déplacée.
    for (const r of renumber) await tx.$executeRawUnsafe('update cards set id = $1 where id = $2', `tmp_${r.from}`, r.from);
    for (const r of renumber) await tx.$executeRawUnsafe('update cards set id = $1 where id = $2', r.to, `tmp_${r.from}`);
  }, { timeout: 60000 });

  // Atelier local : identifiants et références (combos, faiblesses) suivent la renumérotation.
  let rewritten = 0;
  for (const file of localFiles) {
    const card = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    const swap = (id) => { const to = map.get(id); if (to) changed = true; return to ?? id; };
    card.id = swap(card.id);
    for (const c of card.duel?.combos ?? []) c.with = swap(c.with);
    for (const w of card.duel?.weaknesses ?? []) w.fears = swap(w.fears);
    if (changed) { fs.writeFileSync(file, JSON.stringify(card, null, 2) + '\n'); rewritten++; }
  }

  const after = await prisma.card.findMany({ select: { id: true, name: true }, orderBy: { id: 'asc' } });
  console.log(`\nTerminé. Cartes en jeu : ${after.map((c) => `${c.id} ${c.name}`).join(' · ') || '(aucune)'}`);
  if (rewritten) console.log(`Fichiers de l'atelier mis à jour : ${rewritten}`);
  console.log('Reste à faire : distribuer les boosters de lancement depuis l\'admin.');
} finally {
  await prisma.$disconnect();
}
