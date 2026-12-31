// Simule des milliers de duels avec le vrai moteur et les vraies cartes, pour régler l'équilibre. N'écrit rien.
//   npx tsx --env-file=.env scripts/equilibrage/duels.ts [--n 20000]            cartes et liens de la base (lecture seule)
//   npx tsx scripts/equilibrage/duels.ts --fichier cartes.json                  cartes et liens d'un fichier
import fs from 'node:fs';
import { PrismaClient } from '@prisma/client';
import * as E from '../../src/lib/duel-engine';
import { buildDraftOffers, type DraftCard } from '../../src/lib/duel-offers';

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const N = Number(arg('n') ?? 20000);

interface Data { cards: (DraftCard & { name: string })[]; links: E.LinkRule[] }
async function load(): Promise<Data> {
  const file = arg('fichier');
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const prisma = new PrismaClient();
  const [cards, links] = await Promise.all([
    prisma.card.findMany({ where: { secret: false }, include: { scarcityLimits: { select: { rarity: true } } } }),
    prisma.cardLink.findMany(),
  ]).finally(() => prisma.$disconnect());
  return {
    cards: cards.map((c) => ({ id: c.id, name: c.name, type: c.type, family: c.family, overallScore: c.overallScore, actionValue: c.actionValue, rarities: c.scarcityLimits.map((s) => s.rarity) })),
    links: links.map((l) => ({ id: l.id, kind: l.kind, a: l.cardAId, b: l.cardBId, name: l.name, effect: l.effect, value: l.value })),
  };
}

const rand = E.rng(20270102);
const int = (n: number) => Math.floor(rand() * n);
type Style = 'malin' | 'hasard';

/** Le joueur malin regarde ce qu'il voit vraiment : la note, ses duos possibles et les cartes adverses déjà révélées. */
function choose(style: Style, offer: E.DuelCard[], mine: E.DuelCard[], foe: E.DuelCard[], role: E.Role, links: E.LinkRule[]) {
  // Le perso se choisit au coup de cœur : c'est ce qui permet de comparer les clans entre eux.
  if (style === 'hasard' || role === 'PERSO') return offer[int(offer.length)];
  const value = (c: E.DuelCard) => {
    let v = role === 'OBJET' ? c.score / 2 : role === 'LIEU' ? (c.score / 5) * 3 : E.jokerDamage(c);
    for (const l of links) {
      const mate = l.a === c.cardId ? l.b : l.b === c.cardId ? l.a : null;
      if (l.kind === 'COMBO' && mate && mine.some((m) => m.cardId === mate)) v += (l.effect === 'CRIT' ? 14 : l.value) + 12;
      if (l.kind === 'WEAKNESS' && l.a === c.cardId && foe.some((f) => f.cardId === l.b)) v -= l.value;
      if (l.kind === 'WEAKNESS' && l.b === c.cardId && foe.some((f) => f.cardId === l.a)) v += l.value + 8;
    }
    return v;
  };
  return offer.reduce((a, b) => (value(b) > value(a) ? b : a));
}

function duel(data: Data, styles: Record<E.Side, Style>) {
  let s = E.startDraft(E.newInvite(int(2 ** 31), 'DRAFT', 0), buildDraftOffers(data.cards, data.links, int), 0);
  while (!E.draftDone(s)) {
    const role = E.ROLES[s.step];
    const picks = Object.fromEntries(E.SIDES.map((side) => {
      const f = E.otherSide(side);
      return [side, choose(styles[side], s.offers[side][s.step], Object.values(s.team[side]), Object.values(s.team[f]), role, data.links).key];
    })) as Record<E.Side, string>;
    for (const side of E.SIDES) s = E.pick(s, side, picks[side], 0);
  }
  s = E.startCombat(s, data.links, 0);
  while (s.phase === 'COMBAT') {
    for (const side of E.SIDES) {
      if (s.jokerUsed[side]) continue;
      const r = rand();
      s = E.callJoker(s, side, r < 0.33 ? 'ATTACK' : r < 0.6 ? 'PARRY' : 'KEEP', 0);
    }
    s = E.resolveAssault(s, 0);
  }
  return s;
}

const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))} %`;

async function main() {
const data = await load();
const byId = new Map(data.cards.map((c) => [c.id, c]));

const smart = { win: 0, n: 0 };
for (let i = 0; i < N / 2; i++) {
  const s = duel(data, { A: 'malin', B: 'hasard' });
  if (s.winner) { smart.n++; if (s.winner === 'A') smart.win++; }
}

const st = { ko: 0, ko1: 0, draw: 0, combo: 0, weak: 0, clan: 0, margin: 0, comboN: 0, comboW: 0, weakN: 0, weakW: 0, clanN: 0, clanW: 0, dogN: 0, dogW: 0 };
const perCard = new Map<string, { n: number; w: number }>();
const perClan = new Map<string, { n: number; w: number }>();
for (let i = 0; i < N; i++) {
  const s = duel(data, { A: 'malin', B: 'malin' });
  if (s.reason === 'KO') st.ko++;
  if (s.reason === 'KO' && s.assaults.length === 1) st.ko1++;
  if (!s.winner) st.draw++;
  st.margin += Math.abs(Math.max(0, s.hp.A) - Math.max(0, s.hp.B));
  const has = (side: E.Side, kind: string) => s.stats![side].lines.some((l) => l.kind === kind);
  for (const side of E.SIDES) {
    const f = E.otherSide(side);
    const won = s.winner === side ? 1 : 0;
    if (has(side, 'COMBO')) { st.combo++; if (!has(f, 'COMBO')) { st.comboN++; st.comboW += won; } }
    if (has(side, 'WEAKNESS')) { st.weak++; if (!has(f, 'WEAKNESS')) { st.weakN++; st.weakW += won; } }
    if (has(side, 'CLAN')) { st.clan++; st.clanN++; st.clanW += won; }
    const me = s.team[side].PERSO!, foe = s.team[f].PERSO!;
    if (me.rarity === 'COMMUNE' && ['ULTRA_RARE', 'SHINY', 'GOLD'].includes(foe.rarity)) { st.dogN++; st.dogW += won; }
    for (const k of [me.family!, `${me.family} contre ${foe.family}`]) { const e = perClan.get(k) ?? { n: 0, w: 0 }; e.n++; e.w += won; perClan.set(k, e); }
    for (const c of Object.values(s.team[side])) {
      const e = perCard.get(c.cardId) ?? { n: 0, w: 0 };
      e.n++; e.w += won; perCard.set(c.cardId, e);
    }
  }
}
console.log(`${N} duels entre joueurs malins`);
console.log(`  bien choisir bat choisir au hasard        ${pct(smart.win, smart.n)}`);
console.log(`  K.O. ${pct(st.ko, N)} (dès le 1er assaut ${pct(st.ko1, N)}) · égalités ${pct(st.draw, N)} · écart moyen ${Math.round(st.margin / N)} PV`);
console.log(`  équipes avec un duo ${pct(st.combo, 2 * N)} · avec une bête noire en face ${pct(st.weak, 2 * N)} · face au clan craint ${pct(st.clan, 2 * N)}`);
console.log(`  victoires : seul à avoir un duo ${pct(st.comboW, st.comboN)} · seul à subir une bête noire ${pct(st.weakW, st.weakN)} · face au clan craint ${pct(st.clanW, st.clanN)}`);
console.log(`  un perso Commune contre un Ultra Rare ou mieux gagne ${pct(st.dogW, st.dogN)}`);
console.log(`\nClans : ${[...perClan.entries()].filter(([k]) => !k.includes(' contre ')).map(([k, e]) => `${k} ${pct(e.w, e.n)}`).join(' · ')}`);
for (const [k, e] of [...perClan.entries()].filter(([k]) => k.includes(' contre ')).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n).slice(0, 8)) console.log(`  ${k} ${pct(e.w, e.n)}`);
for (const role of E.ROLES) {
  const rows = [...perCard.entries()].filter(([id]) => E.ROLE_TYPES[role].includes(byId.get(id)!.type as E.DuelCardType))
    .map(([id, e]) => ({ name: byId.get(id)!.name, wr: e.w / e.n, n: e.n })).sort((a, b) => b.wr - a.wr);
  console.log(`\n${E.ROLE_LABELS[role]} : ${rows.map((r) => `${r.name} ${Math.round(r.wr * 100)}`).join(' · ')}`);
}
}

main().catch((e) => { console.error(e); process.exit(1); });
