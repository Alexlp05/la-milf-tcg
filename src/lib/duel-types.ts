// Types partagés entre l'API des duels et les pages (aucun import serveur ici).
import type { CardRarity, CardType } from '@/components/card/CardFrame';
import type { PlayerRef } from './social-types';
import type { DuelModeKey, DuelPhase, FinishReason, JokerMove, Role, StatLine } from './duel-engine';

export type { DuelModeKey, DuelPhase, FinishReason, JokerMove, Role } from './duel-engine';

/**
 * Une carte en duel vue par un joueur. Mystère partiel : pour une carte qu'il n'a jamais eue,
 * il voit la note, le type, la famille et la rareté (de quoi jouer), mais ni le nom, ni l'image, ni le texte.
 */
export interface DuelCardView {
  key: string;
  cardId: string;
  rarity: CardRarity;
  type: CardType;
  family: string | null;
  score: number;
  action: number;
  locked: boolean;
  name?: string;
  title?: string;
  illustrationUrl?: string;
  actionDescription?: string;
  /** Draft : ce que cette carte ferait avec mon équipe (famille, combo nommé) ou face aux choix adverses déjà révélés. */
  hints?: DraftHint[];
}

export interface DraftHint {
  kind: 'FAMILY' | 'COMBO' | 'WEAKNESS' | 'COUNTER'; // COUNTER : une carte adverse craint celle-ci
  label: string;
}

export type StatLineView = Omit<StatLine, 'linkId'> & { secret?: boolean };

export interface TeamStatsView {
  att: number;
  def: number;
  hp: number;
  crit: number;
  critFirst: boolean;
  joker: number;
  lines: StatLineView[];
}

export interface HitView {
  dice: number;
  crit: boolean;
  base: number;
  blocked: number;
  joker: number;
  parried: boolean;
  damage: number;
}

export interface AssaultView {
  n: number;
  at: number;
  me: { move: JokerMove; hit: HitView }; // hit = coup que je porte
  foe: { move: JokerMove; hit: HitView }; // hit = coup que je reçois
  hp: { me: number; foe: number };
}

export type DuelOutcome = 'WIN' | 'LOSS' | 'DRAW' | 'CANCELLED';

export interface DuelView {
  id: string;
  mode: DuelModeKey;
  phase: DuelPhase;
  version: number;
  iAmChallenger: boolean;
  me: PlayerRef;
  foe: PlayerRef;
  serverNow: number;
  deadline: number | null;
  createdAt: string;

  // Draft
  step: number;
  role: Role | null;
  offers: DuelCardView[]; // mes propositions pour l'étape en cours
  myPick: string | null;
  foeHasPicked: boolean;
  team: Partial<Record<Role, DuelCardView>>;
  foeTeam: Partial<Record<Role, DuelCardView>>; // choix adverses déjà révélés
  lastRevealAt: number | null;

  // Combat
  combatAt: number | null;
  stats: { me: TeamStatsView; foe: TeamStatsView } | null;
  hp: { me: number; foe: number };
  maxHp: { me: number; foe: number };
  joker: { used: boolean; foeUsed: boolean; call: JokerMove | null; foeHasCalled: boolean; canDecide: boolean };
  assaults: AssaultView[];

  // Fin
  result: { outcome: DuelOutcome; reason: FinishReason | null; reward: number; eggs: DuelCardView[] } | null;
}

export interface DuelSummary {
  id: string;
  mode: DuelModeKey;
  phase: DuelPhase;
  foe: PlayerRef;
  iAmChallenger: boolean;
  createdAt: string;
  finishedAt: string | null;
  deadline: string | null;
  outcome: DuelOutcome | null;
  reason: FinishReason | null;
  reward: number;
  hp: { me: number; foe: number } | null;
}

export interface WeekRankingEntry {
  player: PlayerRef;
  wins: number;
  losses: number;
  draws: number;
  rank: number;
}

export interface DuelRewards {
  win: number;
  ko: number; // bonus en cas de victoire par K.O.
  draw: number;
  loss: number;
  dailyCap: number; // duels récompensés par jour et par joueur
  podium: number[]; // bonus hebdomadaire des 3 premiers
}

export interface DuelLobby {
  me: PlayerRef;
  players: (PlayerRef & { busy: boolean; canDeck: boolean; pendingWithMe: boolean })[];
  incoming: DuelSummary[];
  outgoing: DuelSummary[];
  active: DuelSummary[];
  history: DuelSummary[];
  week: { key: string; ranking: WeekRankingEntry[] };
  rewards: DuelRewards;
  rewardedToday: number;
  canDeck: boolean;
  deckMissing: Role[];
  podiumWon: { week: string; rank: number; amount: number } | null; // mon dernier bonus de podium (moins de 7 jours)
}
