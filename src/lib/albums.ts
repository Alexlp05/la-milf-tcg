// Les catégories de l'album : une par famille de cartes. Une seule source pour l'ordre et les numéros (collection),
// la part de chacune dans les boosters (tirage) et la bête noire des clans (duels).
// Importable partout : aucune dépendance serveur.

export interface Album {
  /** Valeur exacte de Card.family. */
  family: string;
  /** Premier numéro de la catégorie. Chacune a sa plage : ajouter une carte ne décale jamais les autres. */
  from: number;
  hint: string;
  /**
   * Part de la catégorie quand une rareté sort, à comparer aux autres catégories qui ont cette rareté.
   * Dix refs de plus se partagent la part des refs : elles ne diluent pas les membres.
   */
  share: number;
  /** Duels : le clan que craignent les persos de cette catégorie. */
  fears?: { family: string; label: string };
}

export const ALBUMS: Album[] = [
  { family: 'La Milf', from: 1, hint: 'Les membres', share: 40, fears: { family: 'La Ménagerie', label: 'Fond devant une bête à poils' } },
  { family: 'Les Milfettes', from: 21, hint: 'Les membres, côté filles', share: 22, fears: { family: 'Le Mercato', label: 'Encore un match à regarder' } },
  { family: 'Les Lieux', from: 31, hint: 'Les QG et les vacances', share: 16 },
  { family: 'Les Objets', from: 51, hint: 'Ce qui traîne sur la table', share: 14 },
  { family: 'La Ménagerie', from: 71, hint: 'Les animaux', share: 14, fears: { family: 'Les Milfettes', label: 'Câlins forcés' } },
  { family: 'Les Figures', from: 81, hint: 'Les rencontres', share: 12 },
  { family: 'Les Souvenirs', from: 101, hint: 'Les soirs dont on reparle', share: 16 },
  { family: 'Le Mercato', from: 131, hint: 'L’effectif de Saint-Jean', share: 18, fears: { family: 'La Milf', label: 'Les vrais titulaires' } },
  { family: 'Les Refs', from: 151, hint: 'Les vidéos et les phrases cultes', share: 18 },
];

const BY_FAMILY = new Map(ALBUMS.map((a) => [a.family, a]));
export const albumOf = (family: string | null | undefined): Album | undefined => (family ? BY_FAMILY.get(family) : undefined);

/** Rang d'une catégorie dans l'album (les inconnues à la fin). */
export function albumRank(family: string | null | undefined): number {
  const i = ALBUMS.findIndex((a) => a.family === family);
  return i < 0 ? ALBUMS.length : i;
}

/** Numéro affiché d'une carte : « 014 » pour card_014. */
export const cardNumber = (id: string): string | null => /(\d+)\s*$/.exec(id)?.[1].padStart(3, '0') ?? null;

/** Prochain identifiant libre d'une catégorie, ou null si elle n'existe pas. */
export function nextCardId(family: string, usedIds: string[]): string | null {
  const album = albumOf(family);
  if (!album) return null;
  const used = new Set(usedIds);
  let n = album.from;
  while (used.has(`card_${String(n).padStart(3, '0')}`)) n++;
  return `card_${String(n).padStart(3, '0')}`;
}
