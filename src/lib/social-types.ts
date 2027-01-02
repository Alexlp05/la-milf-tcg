// Types partagés entre les API sociales et les pages (aucun import serveur ici).
import type { CardRarity, CardType } from '@/components/card/CardFrame';

export interface PlayerRef {
  id: string;
  name: string;
  image: string | null;
}

/**
 * Une carte vue par un joueur. Anti-spoil « mystère total » : seul celui qui possède la carte
 * en reçoit le contenu ; les autres n'ont que l'identifiant, le type et la famille.
 */
export type CardView =
  | { locked: true; id: string; type: CardType; family: string | null }
  | {
      locked: false;
      id: string;
      name: string;
      title: string;
      type: CardType;
      overallScore: number;
      illustrationUrl?: string;
      iconUrl?: string;
      actionDescription: string;
      actionValue: number;
      loreAlbum: string;
      family: string | null;
    };

export type ActivityKind = 'PULL' | 'CRAFT' | 'TRADE' | 'FAMILY_COMPLETE' | 'DUEL' | 'EGG';

export interface FeedEvent {
  id: string;
  type: ActivityKind;
  createdAt: string;
  user: PlayerRef;
  otherUser: PlayerRef | null;
  card: CardView | null;
  rarity: CardRarity | null;
  mintNumber: number | null;
  maxMint: number | null;
  otherCard: CardView | null;
  otherRarity: CardRarity | null;
  family: string | null;
  detail: string | null; // duel : « KO », « NUL », « FORFAIT » ou PV restants « 64-31 »
}

export interface PlayerStats {
  distinctCards: number;
  variants: number;
  totalCopies: number;
  byRarity: Record<CardRarity, number>;
  prestige: number;
  collectionRank: number;
  prestigeRank: number;
}

export interface LeaderboardEntry extends PlayerStats {
  player: PlayerRef;
}

export interface CardCopy {
  instanceId: string;
  mintNumber: number | null;
  maxMint: number | null;
}

export interface CollectionGroup {
  cardId: string;
  rarity: CardRarity;
  card: CardView;
  /** Faux pour une carte secrète : elle ne se donne pas et ne s'échange pas. */
  tradable: boolean;
  copies: CardCopy[];
}

export interface ShowcaseItem extends CardCopy {
  rarity: CardRarity;
  card: CardView;
}

export interface FamilyProgress {
  family: string;
  owned: number;
  total: number;
}

export interface PlayerProfile {
  player: PlayerRef;
  isMe: boolean;
  joinedAt: string;
  stats: PlayerStats;
  totalInGame: number;
  playerCount: number;
  showcase: ShowcaseItem[];
  families: FamilyProgress[];
  collection: CollectionGroup[];
}

export interface TradeView {
  id: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  direction: 'incoming' | 'outgoing';
  createdAt: string;
  decidedAt: string | null;
  dustFee: number;
  from: PlayerRef;
  to: PlayerRef;
  offered: (ShowcaseItem & { cardId: string }) | null;
  requested: (ShowcaseItem & { cardId: string }) | null;
}

export const SHOWCASE_SIZE = 3;
