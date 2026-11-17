// Valeurs par défaut du jeu, importables côté serveur ET côté navigateur (aucune dépendance Prisma).
// Surchargées par la table game_config (page Admin).

export type RarityKey = 'COMMUNE' | 'RARE' | 'ULTRA_RARE' | 'SHINY' | 'GOLD';

export const DEFAULT_DUST_VALUES: Record<RarityKey, number> = { COMMUNE: 5, RARE: 25, ULTRA_RARE: 100, SHINY: 250, GOLD: 500 };

/** Coût de fabrication par rareté. null = non fabricable (le Gold reste à tirer). */
export const DEFAULT_CRAFT_COSTS: Record<RarityKey, number | null> = { COMMUNE: 40, RARE: 150, ULTRA_RARE: 800, SHINY: 2500, GOLD: null };

/** Un hit (Ultra Rare ou mieux) est garanti au plus tard tous les N boosters standard. */
export const DEFAULT_PITY_THRESHOLD = 10;
