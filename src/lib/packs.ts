// Les boosters : contenu, prix et méthode de tirage. Règles pures, partagées par le serveur (tirage),
// les écrans (taux affichés) et scripts/equilibrage (simulation). Réglages modifiables par la clé game_config PACKS.
//
// Une carte se tire en trois temps :
//  1. la rareté, selon les taux de l'emplacement ;
//  2. la catégorie, selon sa part (albums.ts) : ajouter dix refs ne dilue pas les membres ;
//  3. la carte, avec une préférence pour celles que le joueur n'a pas encore.
import { albumOf } from './albums';
import { HIT_RARITY_KEYS, RARITY_ORDER, toPercentages, type RarityKey, type Weights } from './game-constants';

export type PackKey = 'WELCOME' | 'STANDARD' | 'VIREE' | 'REFS' | 'PREMIUM';
export type PackTone = 'standard' | 'premium' | 'welcome' | 'viree' | 'refs';

export interface PackDef {
  key: PackKey;
  name: string;
  tagline: string;
  tone: PackTone;
  /** Prix en poussière ; null : jamais en vente. */
  cost: number | null;
  /** Taux de chaque emplacement, dans l'ordre d'ouverture : le meilleur en dernier. */
  slots: Weights[];
  /** Catégories dans lesquelles pioche le booster (toutes si absent). */
  families?: string[];
  /** Catégories du dernier emplacement seulement. */
  lastFrom?: string[];
  /** Compte pour la garantie anti-malchance. */
  pity: boolean;
  /** Nombre de cartes nécessaires dans ses catégories pour être proposé en boutique. */
  minCards?: number;
}

const MEMBERS = ['La Milf', 'Les Milfettes'];

export const DEFAULT_PACKS: Record<PackKey, PackDef> = {
  WELCOME: {
    key: 'WELCOME', name: 'Bienvenue', tagline: 'Un membre de la bande garanti', tone: 'welcome', cost: null, pity: true,
    slots: [{ COMMUNE: 100 }, { COMMUNE: 100 }, { COMMUNE: 40, RARE: 60 }, { RARE: 100 }, { ULTRA_RARE: 95, SHINY: 4, GOLD: 1 }],
    lastFrom: MEMBERS,
  },
  STANDARD: {
    key: 'STANDARD', name: 'Standard', tagline: 'Toute la bande, tous les coups', tone: 'standard', cost: 100, pity: true,
    slots: [{ COMMUNE: 100 }, { COMMUNE: 70, RARE: 30 }, { COMMUNE: 30, RARE: 70 }, { RARE: 60, ULTRA_RARE: 35, SHINY: 4, GOLD: 1 }],
  },
  VIREE: {
    key: 'VIREE', name: 'Virée', tagline: 'Lieux, objets, animaux et souvenirs', tone: 'viree', cost: 120, pity: true,
    slots: [{ COMMUNE: 60, RARE: 40 }, { RARE: 100 }, { RARE: 55, ULTRA_RARE: 40, SHINY: 5 }],
    families: ['Les Lieux', 'Les Objets', 'La Ménagerie', 'Les Figures', 'Les Souvenirs', 'Les Refs'],
  },
  REFS: {
    key: 'REFS', name: 'Refs', tagline: 'Les vidéos et les phrases cultes', tone: 'refs', cost: 120, pity: true,
    slots: [{ COMMUNE: 60, RARE: 40 }, { RARE: 100 }, { RARE: 55, ULTRA_RARE: 40, SHINY: 5 }],
    families: ['Les Refs'], minCards: 8,
  },
  PREMIUM: {
    key: 'PREMIUM', name: 'Premium', tagline: 'Que du lourd', tone: 'premium', cost: 500, pity: false,
    slots: [{ ULTRA_RARE: 100 }, { ULTRA_RARE: 100 }, { ULTRA_RARE: 80, SHINY: 15, GOLD: 5 }],
  },
};
/** Boosters offerts à l'inscription : un membre garanti, puis de quoi se lancer. La suite de la soirée part de la page Admin. */
export const STARTER_PACKS: PackKey[] = ['WELCOME', 'STANDARD', 'STANDARD'];
export const PACK_KEYS = Object.keys(DEFAULT_PACKS) as PackKey[];

/** Réglages enregistrés par l'admin : seuls les taux et le prix se modifient, le reste vient du code. */
export type PackOverrides = Partial<Record<PackKey, { cost?: number | null; slots?: Weights[] }>>;

const cleanWeights = (w: Weights | undefined, fallback: Weights): Weights => {
  const entries = RARITY_ORDER.map((r) => [r, Number(w?.[r] ?? 0)] as const).filter(([, v]) => Number.isFinite(v) && v > 0);
  return entries.length ? Object.fromEntries(entries) : fallback;
};

export function mergePacks(overrides: PackOverrides | null | undefined): Record<PackKey, PackDef> {
  return Object.fromEntries(PACK_KEYS.map((k) => {
    const def = DEFAULT_PACKS[k];
    const o = overrides?.[k];
    const cost = def.cost !== null && Number.isFinite(Number(o?.cost)) && Number(o?.cost) >= 1 ? Math.round(Number(o!.cost)) : def.cost;
    return [k, { ...def, cost, slots: def.slots.map((s, i) => cleanWeights(o?.slots?.[i], s)) }];
  })) as Record<PackKey, PackDef>;
}

/** Chance (en %) d'avoir au moins une Ultra Rare ou mieux dans le booster. */
export function packHitChance(p: PackDef): number {
  const miss = p.slots.reduce((m, w) => m * (1 - toPercentages(w).reduce((s, [r, v]) => s + (HIT_RARITY_KEYS.includes(r) ? v : 0), 0) / 100), 1);
  return (1 - miss) * 100;
}

/** Nombre moyen de cartes de chaque rareté dans un booster. */
export function packAverage(p: PackDef): [RarityKey, number][] {
  const sum = new Map<RarityKey, number>();
  for (const w of p.slots) for (const [r, v] of toPercentages(w)) sum.set(r, (sum.get(r) ?? 0) + v / 100);
  return RARITY_ORDER.filter((r) => sum.has(r)).map((r) => [r, sum.get(r)!]);
}

// ---------------------------------------------------------------- tirage

export interface Candidate {
  cardId: string;
  rarity: RarityKey;
  family: string | null;
  inStock: boolean;
}

/** Une carte que le joueur n'a pas encore dans cette rareté sort trois fois plus souvent que celles qu'il a. */
export const NEW_CARD_BONUS = 3;
/** Une catégorie qui a peu de cartes dans la rareté tirée ne prend pas toute sa part : sinon les mêmes sortiraient tout le temps. */
const FULL_SHARE_FROM = 3;
const DEFAULT_SHARE = 10;

function weighted<T>(list: [T, number][], random: () => number): T | null {
  const total = list.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return null;
  let x = random() * total;
  for (const [v, w] of list) { x -= w; if (x <= 0) return v; }
  return list[list.length - 1][0];
}

/**
 * Tire une carte. Une rareté épuisée est retirée du tirage.
 * `skip` : variantes déjà essayées (« carte-rareté ») et cartes déjà sorties dans ce booster (« carte »).
 */
export function drawCard<T extends Candidate>(
  rows: T[], weights: Weights, random: () => number,
  opts: { families?: string[]; owned?: Set<string>; skip?: Set<string> } = {},
): T | null {
  const { families, owned, skip } = opts;
  const pool = rows.filter((r) => r.inStock && (weights[r.rarity] ?? 0) > 0
    && !skip?.has(r.cardId) && !skip?.has(`${r.cardId}-${r.rarity}`)
    && (!families || (r.family !== null && families.includes(r.family))));
  const rarity = weighted(RARITY_ORDER.filter((r) => pool.some((c) => c.rarity === r)).map((r) => [r, weights[r]!]), random);
  if (!rarity) return null;
  const byFamily = new Map<string | null, T[]>();
  for (const c of pool) if (c.rarity === rarity) byFamily.set(c.family, [...(byFamily.get(c.family) ?? []), c]);
  const family = weighted([...byFamily.values()].map((list) =>
    [list, (albumOf(list[0].family)?.share ?? DEFAULT_SHARE) * Math.min(1, list.length / FULL_SHARE_FROM)] as [T[], number]), random);
  return family && weighted(family.map((c) => [c, owned?.has(`${c.cardId}-${c.rarity}`) ? 1 : NEW_CARD_BONUS]), random);
}

/** Tire une carte pour un emplacement, en élargissant le tirage si la règle stricte ne donne plus rien (stock épuisé). */
export function drawSlot<T extends Candidate>(rows: T[], pack: PackDef, index: number, weights: Weights, random: () => number, owned: Set<string>, skip: Set<string>): T | null {
  const last = index === pack.slots.length - 1;
  const families = last && pack.lastFrom ? pack.lastFrom : pack.families;
  const variantsOnly = new Set([...skip].filter((k) => rows.some((r) => `${r.cardId}-${r.rarity}` === k)));
  return drawCard(rows, weights, random, { families, owned, skip })
    ?? drawCard(rows, weights, random, { families, owned, skip: variantsOnly })
    ?? drawCard(rows, weights, random, { owned, skip: variantsOnly });
}
