import type { CardData, CardRarity, CardType } from '@/components/card/CardFrame';

/** Ce que l'API dévoile d'une carte de l'album : rien d'autre tant qu'elle n'est pas possédée. */
export interface AlbumCard { id: string; type: CardType; family: string | null }

export type FullCard = CardData & { loreAlbum: string; family?: string | null };

export interface CollectionItem {
  card: FullCard;
  rarity: CardRarity;
  mintNumber: number | null;
  maxMint: number | null;
  quantity: number;
  instances: string[];
  dustValue: number;
}

/** Contenu d'une carte non possédée : réservé aux admins. */
export interface CardPreview {
  card: FullCard;
  variants: { rarity: CardRarity; illustrationUrl: string | null }[];
}

/** Duos et bêtes noires d'une carte possédée. `card` et `name` restent null tant que l'autre carte est inconnue. */
export interface DuelInfo {
  duos: { card: string | null; name: string | null; effect: 'ATT' | 'DEF' | 'CRIT' | 'HEAL'; value: number }[];
  fears: { card: string | null; name: string | null; value: number }[];
  fearedBy: { card: string | null; name: string | null; value: number }[];
}

export interface Entry extends AlbumCard {
  number: string | null;
  versions: { rarity: CardRarity; item?: CollectionItem }[]; // de la plus commune à la plus rare
}

export type CraftCosts = Partial<Record<CardRarity, number | null>>;

/** La plus belle version possédée. */
export const bestOf = (e: Entry) => [...e.versions].reverse().find((v) => v.item)?.item;
/** Exemplaires en trop, toutes versions confondues. */
export const extrasOf = (e: Entry) => e.versions.reduce((n, v) => n + Math.max(0, (v.item?.quantity ?? 0) - 1), 0);
