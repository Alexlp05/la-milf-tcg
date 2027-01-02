// Valeurs par défaut du jeu, importables côté serveur ET côté navigateur (aucune dépendance Prisma).
// Surchargées par la table game_config (page Admin).

export type RarityKey = 'COMMUNE' | 'RARE' | 'ULTRA_RARE' | 'SHINY' | 'GOLD';

export const RARITY_ORDER: RarityKey[] = ['COMMUNE', 'RARE', 'ULTRA_RARE', 'SHINY', 'GOLD'];
export const RARITY_LABELS: Record<RarityKey, string> = {
  COMMUNE: 'Commune', RARE: 'Rare', ULTRA_RARE: 'Ultra Rare', SHINY: 'Shiny', GOLD: 'Gold',
};
/** Raretés « hit » : Ultra Rare ou mieux. */
export const HIT_RARITY_KEYS: RarityKey[] = ['ULTRA_RARE', 'SHINY', 'GOLD'];

/** Poussière rendue au recyclage. Un booster entièrement recyclé doit rapporter moins que son prix (voir scripts/equilibrage). */
export const DEFAULT_DUST_VALUES: Record<RarityKey, number> = { COMMUNE: 5, RARE: 15, ULTRA_RARE: 60, SHINY: 150, GOLD: 400 };

/** Coût de fabrication par rareté. null = non fabricable (le Gold reste à tirer). */
export const DEFAULT_CRAFT_COSTS: Record<RarityKey, number | null> = { COMMUNE: 30, RARE: 100, ULTRA_RARE: 500, SHINY: 1500, GOLD: null };

/** Un hit (Ultra Rare ou mieux) est garanti au plus tard tous les N boosters (hors Premium). */
export const DEFAULT_PITY_THRESHOLD = 5;

/** Pondérations de tirage par emplacement (pas forcément sur 100). */
export type Weights = Partial<Record<RarityKey, number>>;

const positiveEntries = (w: Weights) =>
  RARITY_ORDER.map((r) => [r, Number(w[r] ?? 0)] as const).filter(([, v]) => Number.isFinite(v) && v > 0);

/** Pourcentage lisible : « 2 % », « 0,5 % ». */
export function formatPercent(p: number): string {
  return `${p.toLocaleString('fr-FR', { maximumFractionDigits: p < 1 ? 1 : 0 })} %`;
}

/** Probabilités ramenées en pourcentage, par rareté (raretés à 0 omises). */
export function toPercentages(w: Weights): [RarityKey, number][] {
  const entries = positiveEntries(w);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  return total > 0 ? entries.map(([r, v]) => [r, (v / total) * 100]) : [];
}

/** « Rare 70 % · Ultra Rare 20 % · Shiny 8 % · Gold 2 % » */
export function describeOdds(w: Weights): string {
  return toPercentages(w).map(([r, p]) => `${RARITY_LABELS[r]} ${formatPercent(p)}`).join(' · ');
}

/** Récompenses des duels en poussière (surchargées par la clé game_config DUEL_REWARDS). */
export const DEFAULT_DUEL_REWARDS = { win: 25, ko: 10, draw: 15, loss: 10, dailyCap: 4, podium: [250, 150, 75] };

/**
 * Déclencheurs d'easter eggs. Le geste est visible dans le code (le repo est public), mais quel geste
 * donne quelle carte, et les mots secrets, ne sont qu'en base. « code » : un mot secret tapé dans la
 * recherche de la collection ; « duel-ko » est vérifié par le serveur seul.
 */
export const EGG_TRIGGERS = {
  code: 'Un mot secret tapé dans la recherche de la collection',
  logo: 'Taper 7 fois de suite sur le logo de l’accueil',
  night: 'Ouvrir l’app entre 3 h et 4 h du matin',
  'duel-ko': 'Gagner un duel par K.O. dès le premier assaut',
  album: 'Posséder toutes les cartes de l’album (hors cartes secrètes)',
} as const;
export type EggTrigger = keyof typeof EGG_TRIGGERS;
/** Déclencheurs que le navigateur peut signaler (les autres sont vérifiés par le serveur). */
export const CLIENT_EGG_TRIGGERS: EggTrigger[] = ['code', 'logo', 'night', 'album'];
