// Simule la première soirée (stocks partagés, vrais tirages) pour choisir les boosters à offrir. N'écrit rien.
//   npx tsx scripts/equilibrage/boosters.ts --fichier cartes.json [--joueurs 15] [--soirs 400] [--lots "WELCOME:1,STANDARD:5,VIREE:1,PREMIUM:1"]
import fs from 'node:fs';
import { DEFAULT_PACKS, PackKey, drawSlot, packAverage, packHitChance, type Candidate } from '../../src/lib/packs';
import { DEFAULT_DUST_VALUES, DEFAULT_PITY_THRESHOLD, HIT_RARITY_KEYS, RARITY_LABELS, RARITY_ORDER, type RarityKey, type Weights } from '../../src/lib/game-constants';

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const PLAYERS = Number(arg('joueurs', '15'));
const NIGHTS = Number(arg('soirs', '400'));
const PLAN = arg('lots', 'WELCOME:1,STANDARD:5,VIREE:1,PREMIUM:1').split(',').map((x) => x.split(':')).flatMap(([k, n]) => Array(Number(n)).fill(k) as PackKey[]);
interface Row { cardId: string; rarity: RarityKey; family: string | null; type: string; max: number | null }
const rows: Row[] = JSON.parse(fs.readFileSync(arg('fichier', ''), 'utf8'));
const total = new Set(rows.map((r) => r.cardId)).size;

for (const p of Object.values(DEFAULT_PACKS)) {
  console.log(`${p.name.padEnd(10)} ${p.slots.length} cartes · ${packAverage(p).map(([r, v]) => `${RARITY_LABELS[r]} ${v.toFixed(2)}`).join(' · ')} · au moins une Ultra Rare : ${Math.round(packHitChance(p))} %`);
}

const acc = { cards: 0, common: 0, distinct: [] as number[], members: [] as number[], hits: [] as number[], shiny: 0, gold: 0, dust: 0, dup: 0, deck: 0, noMember: 0, left: { UR: 0, SHINY: 0, GOLD: 0 } };
for (let n = 0; n < NIGHTS; n++) {
  const supply = new Map(rows.map((r) => [`${r.cardId}-${r.rarity}`, 0]));
  const pool: (Candidate & Row)[] = rows.map((r) => ({ ...r, inStock: true }));
  const players = Array.from({ length: PLAYERS }, () => ({ owned: new Set<string>(), since: 0, got: [] as Row[] }));
  for (const key of PLAN) for (const pl of players) {
    const pack = DEFAULT_PACKS[key];
    const skip = new Set<string>();
    const lucky = pack.pity && pl.since >= DEFAULT_PITY_THRESHOLD - 1;
    let hit = false;
    pack.slots.forEach((w, i) => {
      let weights: Weights = w;
      if (lucky && i === pack.slots.length - 1) weights = Object.fromEntries(Object.entries(w).filter(([r]) => HIT_RARITY_KEYS.includes(r as RarityKey)));
      const c = drawSlot(pool, pack, i, weights, Math.random, pl.owned, skip);
      if (!c) return;
      const k = `${c.cardId}-${c.rarity}`;
      supply.set(k, supply.get(k)! + 1);
      if (c.max !== null && supply.get(k)! >= c.max) c.inStock = false;
      if (pl.owned.has(k)) { acc.dup++; acc.dust += DEFAULT_DUST_VALUES[c.rarity]; }
      pl.owned.add(k); skip.add(c.cardId); pl.got.push(c);
      if (HIT_RARITY_KEYS.includes(c.rarity)) hit = true;
    });
    pl.since = hit ? 0 : pl.since + (pack.pity ? 1 : 0);
  }
  for (const pl of players) {
    acc.cards += pl.got.length;
    acc.common += pl.got.filter((c) => c.rarity === 'COMMUNE').length;
    acc.distinct.push(new Set(pl.got.map((c) => c.cardId)).size);
    const members = new Set(pl.got.filter((c) => c.family === 'La Milf' || c.family === 'Les Milfettes').map((c) => c.cardId)).size;
    acc.members.push(members);
    if (!members) acc.noMember++;
    acc.hits.push(pl.got.filter((c) => HIT_RARITY_KEYS.includes(c.rarity)).length);
    acc.shiny += pl.got.filter((c) => c.rarity === 'SHINY').length;
    acc.gold += pl.got.filter((c) => c.rarity === 'GOLD').length;
    const types = new Set(pl.got.map((c) => c.type));
    if (types.has('PERSONNAGE') && types.has('OBJET') && types.has('LIEU') && (types.has('SOUVENIR') || types.has('REFERENCE'))) acc.deck++;
  }
}
const N = NIGHTS * PLAYERS;
const q = (l: number[], p: number) => [...l].sort((a, b) => a - b)[Math.floor(p * (l.length - 1))];
const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
const cardsEach = acc.cards / N;
const stock = (r: RarityKey) => rows.filter((x) => x.rarity === r).reduce((s, x) => s + (x.max ?? 0), 0);
console.log(`\nSoirée : ${PLAYERS} joueurs, chacun ${PLAN.length} boosters (${PLAN.join(' ')}) = ${cardsEach.toFixed(0)} cartes`);
console.log(`  durée d'ouverture par joueur : ${Math.round((PLAN.length * 12 + cardsEach * 7) / 60)} min environ (7 s par carte, 12 s par booster)`);
console.log(`  communes ${Math.round((100 * acc.common) / acc.cards)} % · doublons ${Math.round((100 * acc.dup) / acc.cards)} % · poussière des doublons ${Math.round(acc.dust / N)}`);
console.log(`  cartes différentes : ${avg(acc.distinct).toFixed(1)} sur ${total} (${Math.round((100 * avg(acc.distinct)) / total)} %), de ${q(acc.distinct, 0.05)} à ${q(acc.distinct, 0.95)}`);
console.log(`  membres différents : ${avg(acc.members).toFixed(1)} sur 19, de ${q(acc.members, 0.05)} à ${q(acc.members, 0.95)} · joueurs sans aucun membre ${((100 * acc.noMember) / N).toFixed(1)} %`);
console.log(`  Ultra Rares ou mieux : ${avg(acc.hits).toFixed(1)} · peut jouer en deck : ${Math.round((100 * acc.deck) / N)} %`);
console.log(`  sur toute la bande : ${(acc.shiny / NIGHTS).toFixed(1)} Shiny sur ${stock('SHINY')} · ${(acc.gold / NIGHTS).toFixed(1)} Gold sur ${stock('GOLD')} · Ultra Rares ${Math.round((avg(acc.hits) * PLAYERS) - (acc.shiny + acc.gold) / NIGHTS)} sur ${stock('ULTRA_RARE')}`);
void RARITY_ORDER;
