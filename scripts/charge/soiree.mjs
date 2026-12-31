// Test de charge « soirée » : 15 joueurs simultanés qui ouvrent, échangent, recyclent, fabriquent, achètent et jouent
// des duels, contre la vraie application (next start) et une base Postgres de TEST jetable. Vérifie ensuite que rien
// n'a été perdu, dupliqué ou dépassé.
//
//   docker run -d --name milf-charge-test -e POSTGRES_PASSWORD=charge -p 127.0.0.1:55432:5432 postgres:15
//   npm run build
//   node scripts/charge/soiree.mjs [--latence 75] [--connexions 3] [--duree 40] [--joueurs 15] [--port 3111]
//
// --latence    aller-retour simulé entre l'app et la base, en ms (75 ≈ Washington → Irlande, 0 = même ville)
// --connexions connection_limit imposé dans l'URL (3 = valeur par défaut de Prisma sur Vercel) ; absent = réglage de src/lib/db.ts
//
// Sécurité : l'adresse de la base est fixée ici, sur ce PC. Aucun fichier .env n'est lu par ce script, et les variables
// passées à l'app l'emportent sur ses éventuels .env.
import { execFileSync, spawn } from 'node:child_process';
import net from 'node:net';
import { PrismaClient } from '@prisma/client';
import { encode } from 'next-auth/jwt';
import { ALBUMS } from '../../src/lib/albums.ts';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};
const LATENCY = arg('latence', 0);
const POOL = arg('connexions', null);
const SECONDS = arg('duree', 40);
const PLAYERS = arg('joueurs', 15);
const PORT = arg('port', 3111);
const DB_PORT = 55432;
const PROXY_PORT = PORT + 1000;
const DB_NAME = `charge_${Date.now()}`;
const SECRET = 'secret-de-test-uniquement';
const BASE = `http://localhost:${PORT}`;

const dbUrl = (port, extra = '') => `postgresql://postgres:charge@127.0.0.1:${port}/${DB_NAME}?${extra}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (n) => Math.floor(Math.random() * n);
const choose = (list) => list[rand(list.length)];

// ---------------------------------------------------------------- latence simulée entre l'app et la base

function startProxy() {
  const pipe = (from, to) => {
    from.on('data', (chunk) => {
      if (!LATENCY) return void to.write(chunk);
      setTimeout(() => to.writable && to.write(chunk), LATENCY / 2);
    });
    from.on('close', () => setTimeout(() => to.destroy(), LATENCY));
    from.on('error', () => to.destroy());
  };
  const server = net.createServer({ noDelay: true }, (client) => {
    const db = net.connect({ port: DB_PORT, host: '127.0.0.1', noDelay: true });
    pipe(client, db);
    pipe(db, client);
  });
  return new Promise((r) => server.listen(PROXY_PORT, '127.0.0.1', () => r(server)));
}

// ---------------------------------------------------------------- données de départ

const TYPES = ['PERSONNAGE', 'OBJET', 'LIEU', 'SOUVENIR', 'REFERENCE'];
// Stocks volontairement minuscules : tout le monde se bat pour les mêmes derniers exemplaires.
const SUPPLY = { COMMUNE: null, RARE: 12, ULTRA_RARE: 5, SHINY: 2, GOLD: 1 };
const START_DUST = 6000;
const START_PACKS = 25;
/** Nombre de cartes attendu par booster (écrit ici exprès : le test vérifie l'app, il ne la recopie pas). */
const CARDS_IN = { WELCOME: 5, STANDARD: 4, VIREE: 3, REFS: 3, PREMIUM: 3 };

async function seed(db) {
  const cards = Array.from({ length: 25 }, (_, i) => ({
    id: `test_${String(i).padStart(2, '0')}`, name: `Carte ${i}`, title: 'Test', type: TYPES[i % 5], overallScore: 40 + ((i * 7) % 60),
    actionDescription: 'Test', actionValue: 10 + (i % 20), loreAlbum: 'Test', family: ALBUMS[i % ALBUMS.length].family, secret: false,
  }));
  cards.push({ ...cards[0], id: 'test_secret', name: 'Secrète', secret: true, family: null });
  await db.card.createMany({ data: cards });
  await db.cardScarcity.createMany({
    data: cards.flatMap((c) => Object.entries(SUPPLY).map(([rarity, maxSupply]) => ({ cardId: c.id, rarity, maxSupply }))),
  });
  await db.easterEgg.create({ data: { id: 'egg_ko', trigger: 'duel-ko', cardId: 'test_secret', rarity: 'SHINY' } });
  await db.gameConfig.create({ data: { key: 'TRADE_FEE', value: '50' } });
  const users = Array.from({ length: 20 }, (_, i) => ({
    id: `joueur-${i}`, email: `joueur${i}@test.invalid`, username: `Joueur ${i}`, status: 'APPROVED', dustBalance: START_DUST,
  }));
  await db.user.createMany({ data: users });
  await db.boosterPack.createMany({
    data: users.flatMap((u) => Array.from({ length: START_PACKS }, (_, i) => ({ ownerId: u.id, packType: ['PREMIUM', 'STANDARD', 'VIREE', 'STANDARD', 'WELCOME'][i % 5] }))),
  });
  return users.slice(0, PLAYERS);
}

// ---------------------------------------------------------------- appels à l'app, mesurés

const calls = [];
const ledger = { spent: new Map(), crafted: 0, bought: 0, opened: new Map(), accepted: new Map() };
const bump = (map, key, n = 1) => map.set(key, (map.get(key) ?? 0) + n);

async function call(player, label, method, path, body) {
  const t = performance.now();
  let status = 0;
  let data = {};
  try {
    const res = await fetch(BASE + path, {
      method, headers: { cookie: player.cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    data = await res.json().catch(() => ({}));
  } catch (e) {
    data = { error: String(e.cause?.code ?? e.message) };
  }
  calls.push({ label, status, ms: performance.now() - t, error: status === 200 || status === 201 ? null : data.error ?? '?' });
  return { ok: status === 200 || status === 201, status, data };
}

// ---------------------------------------------------------------- ce que fait un joueur

const cardsOf = (db, ownerId) => db.userCard.findMany({ where: { ownerId, isDusted: false } });

async function openPack(db, p) {
  const packs = await db.boosterPack.findMany({ where: { ownerId: p.id, status: 'UNOPENED' }, take: 5 });
  if (!packs.length) return buy(db, p);
  const packId = choose(packs).id;
  // Une fois sur trois, double tap : deux ouvertures du même booster au même instant.
  const taps = await Promise.all(Array.from({ length: rand(3) === 0 ? 2 : 1 }, () => call(p, 'ouvrir', 'POST', '/api/boosters/open', { packId })));
  for (const t of taps) if (t.ok) bump(ledger.opened, packId);
}

async function buy(db, p) {
  const r = await call(p, 'acheter', 'POST', '/api/shop/buy', { packType: choose(['STANDARD', 'STANDARD', 'VIREE']), count: 1 + rand(3) });
  if (r.ok) { bump(ledger.spent, p.id, r.data.cost); ledger.bought += r.data.packs; }
}

async function craft(db, p) {
  // Les mêmes cartes pour tous, pour que les fabrications se disputent le stock ; parfois deux à la fois.
  const body = { cardId: `test_0${rand(6)}`, rarity: choose(['COMMUNE', 'RARE', 'RARE', 'ULTRA_RARE']) };
  const rs = await Promise.all(Array.from({ length: 1 + rand(2) }, () => call(p, 'fabriquer', 'POST', '/api/craft', body)));
  for (const r of rs) if (r.ok) { bump(ledger.spent, p.id, r.data.cost); ledger.crafted++; }
}

async function dust(db, p) {
  const groups = new Map();
  for (const c of await cardsOf(db, p.id)) groups.set(`${c.cardId}-${c.pulledRarity}`, [...(groups.get(`${c.cardId}-${c.pulledRarity}`) ?? []), c]);
  const doubles = [...groups.values()].filter((g) => g.length > 1);
  if (!doubles.length) return;
  const g = choose(doubles);
  // Tous les exemplaires en même temps, dont un en double tap : il doit toujours en rester un.
  await Promise.all([...g.slice(0, 3), g[0]].map((c) => call(p, 'recycler', 'POST', '/api/collection/dust', { instanceId: c.instanceId })));
}

async function trade(db, p, players) {
  const other = choose(players.filter((x) => x.id !== p.id));
  const [mine, theirs] = await Promise.all([cardsOf(db, p.id), cardsOf(db, other.id)]);
  if (!mine.length || !theirs.length) return;
  const a = choose(mine).instanceId;
  const b = choose(theirs).instanceId;
  // Deux offres croisées sur les deux mêmes cartes, acceptées au même instant (et l'une en double tap) :
  // une seule peut aboutir. C'est le cas typique d'interblocage.
  const [o1, o2] = await Promise.all([
    call(p, 'proposer', 'POST', '/api/trades', { toUserId: other.id, offeredInstanceId: a, requestedInstanceId: b }),
    call(other, 'proposer', 'POST', '/api/trades', { toUserId: p.id, offeredInstanceId: b, requestedInstanceId: a }),
  ]);
  const accept = async (who, o) => {
    if (!o.ok) return;
    const r = await call(who, 'accepter', 'PATCH', `/api/trades/${o.data.trade.id}`, { action: 'accept' });
    if (r.ok) bump(ledger.accepted, o.data.trade.id);
  };
  await Promise.all([accept(other, o1), accept(other, o1), accept(p, o2)]);
}

const PAGES = ['/api/collection', '/api/feed', '/api/me', '/api/duels', '/api/players', '/api/trades', '/api/boosters/open', '/api/shop/buy'];
const browse = (db, p) => call(p, 'lire une page', 'GET', choose(PAGES));

async function live(db, p, players, until) {
  const actions = [openPack, openPack, openPack, craft, dust, dust, trade, trade, buy, browse, browse, browse];
  while (Date.now() < until) {
    await choose(actions)(db, p, players);
    await sleep(100 + rand(500));
  }
}

/** Les duels tournent en parallèle du reste, tous lancés au même instant pour qu'ils finissent en même temps. */
async function duels(a, b, until) {
  while (Date.now() < until - 22_000) {
    const invite = await call(a, 'défier', 'POST', '/api/duels', { opponentId: b.id, mode: 'DRAFT' });
    if (!invite.ok) { await sleep(1000); continue; }
    const path = `/api/duels/${invite.data.id}`;
    await call(b, 'jouer un coup', 'POST', path, { action: 'accept' });
    const play = async (p) => {
      for (let i = 0; i < 90; i++) {
        const { ok, data: d } = await call(p, 'relire le duel', 'GET', path);
        if (ok && (d.phase === 'FINISHED' || d.phase === 'CANCELLED')) return;
        if (ok && d.phase === 'DRAFTING' && !d.myPick && d.offers.length) await call(p, 'jouer un coup', 'POST', path, { action: 'pick', key: choose(d.offers).key });
        else if (ok && d.phase === 'COMBAT' && d.joker.canDecide) await call(p, 'jouer un coup', 'POST', path, { action: 'joker', move: choose(['KEEP', 'ATTACK', 'PARRY']) });
        else await sleep(1000);
      }
    };
    await Promise.all([play(a), play(b)]);
  }
}

// ---------------------------------------------------------------- vérifications

async function verify(db, players) {
  const [scarcity, cards, users, packs, trades, duelRows, activities, eggs] = await Promise.all([
    db.cardScarcity.findMany(), db.userCard.findMany(), db.user.findMany(), db.boosterPack.findMany(), db.trade.findMany(),
    db.duel.findMany(), db.activity.findMany(), db.easterEggFind.findMany(),
  ]);
  const checks = [];
  const check = (name, bad, total) => checks.push({ name, ok: bad.length === 0, total, bad: bad.slice(0, 5) });
  const alive = cards.filter((c) => !c.isDusted);
  const key = (c) => `${c.cardId}-${c.rarity ?? c.pulledRarity}`;

  check('Aucun stock dépassé', scarcity.filter((s) => s.maxSupply !== null && s.currentSupply > s.maxSupply).map(key), scarcity.length);
  const count = new Map();
  for (const c of alive) bump(count, key(c));
  check('Compteur de stock = cartes réellement détenues', scarcity.filter((s) => s.currentSupply !== (count.get(key(s)) ?? 0)).map((s) => `${key(s)} : ${s.currentSupply} ≠ ${count.get(key(s)) ?? 0}`), scarcity.length);
  const mints = new Map();
  for (const c of alive) if (c.mintNumber !== null) bump(mints, `${key(c)} n°${c.mintNumber}`);
  check('Aucun numéro en double', [...mints].filter(([, n]) => n > 1).map(([k]) => k), mints.size);
  check('Aucun numéro au-delà du tirage', alive.filter((c) => c.mintNumber !== null && c.mintNumber > c.maxMint).map(key), mints.size);
  check('Aucun solde négatif', users.filter((u) => u.dustBalance < 0).map((u) => u.id), users.length);

  const wrong = [];
  for (const u of users) {
    const recycled = cards.filter((c) => c.ownerId === u.id && c.isDusted).reduce((s, c) => s + c.dustValue, 0);
    const fees = trades.filter((t) => t.fromUserId === u.id && t.status === 'ACCEPTED').reduce((s, t) => s + t.dustFee, 0);
    const won = duelRows.reduce((s, d) => s + (d.challengerId === u.id ? d.rewardChallenger : d.opponentId === u.id ? d.rewardOpponent : 0), 0);
    const expected = START_DUST + recycled + won - fees - (ledger.spent.get(u.id) ?? 0);
    if (expected !== u.dustBalance) wrong.push(`${u.id} : ${u.dustBalance} au lieu de ${expected}`);
  }
  check('Poussière exacte au grain près, joueur par joueur', wrong, users.length);

  const opened = packs.filter((p) => p.status === 'OPENED');
  check('Un booster ouvert une seule fois', [...ledger.opened].filter(([, n]) => n > 1).map(([k]) => k), opened.length);
  check('Boosters ouverts = réponses reçues', opened.length === ledger.opened.size ? [] : [`${opened.length} ≠ ${ledger.opened.size}`], opened.length);
  check('Boosters achetés tous livrés', packs.length === 20 * START_PACKS + ledger.bought ? [] : [`${packs.length} ≠ ${20 * START_PACKS + ledger.bought}`], ledger.bought);
  const due = opened.reduce((s, p) => s + CARDS_IN[p.packType], 0) + ledger.crafted + eggs.length;
  check('Aucune carte perdue ni créée en trop', cards.length === due ? [] : [`${cards.length} ≠ ${due}`], cards.length);

  const done = trades.filter((t) => t.status === 'ACCEPTED');
  check('Un échange accepté une seule fois', [...ledger.accepted].filter(([, n]) => n > 1).map(([k]) => k), done.length);
  check('Échanges conclus = annoncés', done.length === activities.filter((a) => a.type === 'TRADE').length ? [] : ['écart'], done.length);

  const finished = duelRows.filter((d) => d.status === 'FINISHED');
  check('Duels finis = récompensés une fois', finished.length === activities.filter((a) => a.type === 'DUEL').length ? [] : ['écart'], finished.length);
  const busy = new Map();
  for (const d of duelRows.filter((x) => x.status === 'DRAFTING' || x.status === 'COMBAT')) { bump(busy, d.challengerId); bump(busy, d.opponentId); }
  check('Aucun duel resté bloqué', [...busy].map(([k]) => k), duelRows.length);
  check('Tous les joueurs ont joué', players.filter((p) => !cards.some((c) => c.ownerId === p.id)).map((p) => p.id), players.length);
  return checks;
}

function report(checks) {
  const pct = (list, q) => Math.round(list[Math.min(list.length - 1, Math.floor(list.length * q))]);
  console.log(`\nLatence ${LATENCY} ms, connexions ${POOL ?? 'réglage de l’app'}, ${PLAYERS} joueurs, ${SECONDS} s : ${calls.length} requêtes`);
  const rows = {};
  for (const label of [...new Set(calls.map((c) => c.label)), 'TOUT']) {
    const list = calls.filter((c) => label === 'TOUT' || c.label === label);
    const ms = list.map((c) => c.ms).sort((a, b) => a - b);
    rows[label] = {
      requêtes: list.length, 'médiane ms': pct(ms, 0.5), '95 % ms': pct(ms, 0.95), 'max ms': pct(ms, 1),
      refus: list.filter((c) => c.status >= 400 && c.status < 500).length, pannes: list.filter((c) => c.status === 0 || c.status >= 500).length,
    };
  }
  console.table(rows);
  const messages = new Map();
  for (const c of calls) if (c.error) bump(messages, `${c.status} ${c.label} : ${c.error}`);
  console.log('Refus et pannes :');
  for (const [m, n] of [...messages].sort((a, b) => b[1] - a[1])) console.log(`  ${n} × ${m}`);
  console.log('\nVérifications :');
  for (const c of checks) console.log(`  ${c.ok ? 'OK    ' : 'ÉCHEC '} ${c.name} (${c.total})${c.ok ? '' : ` → ${c.bad.join(' ; ')}`}`);
}

// ---------------------------------------------------------------- déroulé

const direct = dbUrl(DB_PORT);
execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], {
  env: { ...process.env, DATABASE_URL: direct, DIRECT_URL: direct }, stdio: ['ignore', 'ignore', 'inherit'],
});
const db = new PrismaClient({ datasourceUrl: direct });
const proxy = await startProxy();
const appUrl = dbUrl(PROXY_PORT, `pgbouncer=true${POOL ? `&connection_limit=${POOL}` : ''}`);
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
  // Clés Supabase vidées : le test n'envoie aucun signal au vrai projet.
  env: {
    ...process.env, NODE_ENV: 'production', DATABASE_URL: appUrl, DIRECT_URL: appUrl, NEXTAUTH_SECRET: SECRET, NEXTAUTH_URL: BASE,
    NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '', SUPABASE_ANON_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'ignore', 'pipe'],
});
const serverErrors = new Map();
server.stderr.on('data', (d) => { for (const m of String(d).matchAll(/code: '(P\d{4})'|\b(40P01)\b|(deadlock detected)/g)) bump(serverErrors, m[1] ?? m[2] ?? m[3]); });
let failed = true;
try {
  const users = await seed(db);
  for (const u of users) u.cookie = `next-auth.session-token=${await encode({ token: { id: u.id, status: 'APPROVED', role: 'PLAYER' }, secret: SECRET })}`;
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/me`).then(() => true, () => false)) break;
    if (i > 60) throw new Error('L’app ne démarre pas');
    await sleep(250);
  }
  // Tour de chauffe : le premier chargement de chaque route ne doit pas fausser les mesures.
  await Promise.all(PAGES.map((path) => call(users[0], 'chauffe', 'GET', path)));
  calls.length = 0;

  const until = Date.now() + SECONDS * 1000;
  await Promise.all([
    ...users.map((p) => live(db, p, users, until)),
    ...Array.from({ length: Math.floor(users.length / 2) }, (_, i) => duels(users[2 * i], users[2 * i + 1], until)),
  ]);
  const checks = await verify(db, users);
  report(checks);
  console.log('\nErreurs techniques côté serveur :', serverErrors.size ? Object.fromEntries(serverErrors) : 'aucune');
  failed = checks.some((c) => !c.ok);
} finally {
  server.kill();
  proxy.close();
  await db.$disconnect();
}
process.exit(failed ? 1 : 0);
