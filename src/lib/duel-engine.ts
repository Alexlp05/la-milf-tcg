// Moteur de duel : règles pures, sans base de données ni dépendance serveur.
// Le serveur est le seul arbitre ; le navigateur n'importe d'ici que des libellés et des types.
//
// Déroulé :
//  1. Invitation, acceptée ou non.
//  2. Draft en 4 étapes simultanées (perso, objet, lieu, joker) : chacun choisit en secret parmi ses
//     propositions, puis les deux choix sont révélés (on peut donc contrer l'adversaire).
//  3. Combat en 3 assauts : les deux équipes frappent en même temps (dé, coups critiques) ;
//     avant chaque assaut, chacun peut jouer son Joker, une seule fois.
//  4. K.O. si les PV tombent à 0, sinon victoire aux points (le plus de PV restants).

export type Side = 'A' | 'B'; // A = celui qui défie, B = celui qui est défié
export const SIDES: Side[] = ['A', 'B'];
export const otherSide = (s: Side): Side => (s === 'A' ? 'B' : 'A');

export type DuelRarity = 'COMMUNE' | 'RARE' | 'ULTRA_RARE' | 'SHINY' | 'GOLD';
export type DuelCardType = 'PERSONNAGE' | 'SOUVENIR' | 'LIEU' | 'OBJET' | 'REFERENCE';
export type DuelModeKey = 'DRAFT' | 'DECK';
export type DuelPhase = 'PENDING' | 'DRAFTING' | 'COMBAT' | 'FINISHED' | 'CANCELLED';
export type FinishReason = 'KO' | 'POINTS' | 'FORFEIT' | 'TIMEOUT' | 'EXPIRED' | 'DECLINED';

export type Role = 'PERSO' | 'OBJET' | 'LIEU' | 'JOKER';
export const ROLES: Role[] = ['PERSO', 'OBJET', 'LIEU', 'JOKER'];
export const ROLE_TYPES: Record<Role, DuelCardType[]> = {
  PERSO: ['PERSONNAGE'], OBJET: ['OBJET'], LIEU: ['LIEU'], JOKER: ['SOUVENIR', 'REFERENCE'],
};
export const ROLE_LABELS: Record<Role, string> = { PERSO: 'Perso', OBJET: 'Objet', LIEU: 'Lieu', JOKER: 'Joker' };
export const ROLE_HINTS: Record<Role, string> = {
  PERSO: 'Le combattant : sa note fait l’attaque',
  OBJET: 'L’arme : la moitié de sa note s’ajoute à l’attaque',
  LIEU: 'Le terrain : un cinquième de sa note sert de défense',
  JOKER: 'Le coup spécial, une seule fois : en Attaque ou en Parade',
};

/** Instantané d'une carte pour la durée du duel : ses statistiques sont figées au départ. */
export interface DuelCard {
  key: string; // identifiant unique dans ce duel
  cardId: string;
  rarity: DuelRarity;
  type: DuelCardType;
  family: string | null;
  score: number; // note de la carte (0-100)
  action: number; // valeur de son action
  instanceId?: string; // mode deck : l'exemplaire du joueur
}

export type ComboEffect = 'ATT' | 'DEF' | 'CRIT' | 'HEAL';

/** Combo (deux cartes dans la même équipe) ou faiblesse (A dans mon équipe craint B dans l'équipe d'en face). */
export interface LinkRule {
  id: string;
  kind: 'COMBO' | 'WEAKNESS';
  a: string; // cardId
  b: string; // cardId
  name: string;
  effect: ComboEffect;
  value: number;
}

export type Team = Record<Role, DuelCard>;

export interface StatLine {
  kind: 'BASE' | 'FAMILY' | 'COMBO' | 'ACTION' | 'WEAKNESS';
  label: string;
  stat: 'ATT' | 'DEF' | 'HP' | 'CRIT';
  value: number;
  cards: string[]; // clés des cartes concernées
  linkId?: string;
}

export interface TeamStats {
  att: number;
  def: number;
  hp: number; // PV de départ
  crit: number; // chance de coup critique (0-1)
  critFirst: boolean; // coup critique garanti au premier assaut
  joker: number; // dégâts du Joker
  lines: StatLine[];
}

export interface Hit {
  dice: number; // multiplicateur du dé
  crit: boolean;
  base: number; // dégâts avant défense
  blocked: number; // absorbé par la défense adverse
  joker: number; // dégâts du Joker en Attaque (ignorent la défense)
  parried: boolean; // l'adversaire a paré : rien ne passe
  damage: number; // total infligé
}

/** Joker : garder pour plus tard, l'utiliser en Attaque (dégâts directs) ou en Parade (aucun dégât reçu sur l'assaut). */
export type JokerMove = 'KEEP' | 'ATTACK' | 'PARRY';

export interface Assault {
  n: number; // 1, 2 ou 3
  joker: Record<Side, JokerMove>;
  hits: Record<Side, Hit>; // coups portés par chaque camp
  hp: Record<Side, number>; // PV après l'assaut
  at: number; // horodatage de la résolution (ms)
}

export interface DuelState {
  v: 2;
  seed: number;
  mode: DuelModeKey;
  phase: DuelPhase;
  step: number; // draft : étape 0-3 ; combat : assaut 0-2
  offers: Record<Side, DuelCard[][]>; // propositions par étape
  team: Record<Side, Partial<Team>>;
  pending: Partial<Record<Side, { key: string; auto: boolean }>>; // choix secret de l'étape en cours
  reveals: { step: number; at: number }[]; // quand chaque étape du draft a été révélée
  links: LinkRule[]; // combos et faiblesses figés au début du combat
  stats: Record<Side, TeamStats> | null;
  hp: Record<Side, number>;
  jokerUsed: Record<Side, boolean>;
  jokerCall: Partial<Record<Side, JokerMove>>; // décision pour l'assaut en cours
  assaults: Assault[];
  combatAt: number | null; // début du combat (présentation des équipes)
  missed: Record<Side, number>; // choix automatiques consécutifs (absence)
  deadline: number | null; // échéance de l'étape en cours (ms)
  winner: Side | null;
  reason: FinishReason | null;
}

export class DuelRuleError extends Error {}

// ---------------------------------------------------------------- réglages

export const OFFERS_PER_STEP = 3;
export const ASSAULTS = 3;
export const START_HP = 100;
export const TIMING = {
  inviteMs: 10 * 60_000, // une invitation expire au bout de 10 minutes
  pickMs: 20_000, // par étape du draft
  introMs: 6_000, // présentation des équipes avant le premier assaut
  decisionMs: 7_000, // pour décider de jouer son Joker
  revealMs: 4_500, // animation d'un assaut
  maxMissed: 3, // choix automatiques d'affilée avant de perdre par absence
};

/** Bonus de rareté : attaque (perso) ou défense (lieu, la moitié). */
export const RARITY_POWER: Record<DuelRarity, number> = { COMMUNE: 0, RARE: 4, ULTRA_RARE: 8, SHINY: 12, GOLD: 16 };
const RARITY_RANK: Record<DuelRarity, number> = { COMMUNE: 0, RARE: 1, ULTRA_RARE: 2, SHINY: 3, GOLD: 4 };
export const FAMILY_BONUS = { pair: 10, full: 20, fullDef: 8 };
export const BASE_CRIT = 0.1;
export const CRIT_PER_RANK = 0.05;
export const CRIT_MULTIPLIER = 1.5;
export const DICE = { min: 0.8, max: 1.2 };
/** Part de l'attaque portée à chaque assaut (attaque ÷ HIT_DIVISOR × dé). */
export const HIT_DIVISOR = 3;
export const MIN_HIT = 2;

// ---------------------------------------------------------------- hasard reproductible

/** Générateur pseudo-aléatoire déterministe (mulberry32). La graine ne quitte jamais le serveur. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- statistiques d'équipe

const teamCards = (t: Team) => ROLES.map((r) => t[r]);

/** Dégâts du Joker : un cinquième de sa note, la moitié de son action, et sa rareté. Ignorent la défense. */
export function jokerDamage(card: DuelCard): number {
  return Math.round(card.score / 5 + card.action / 2 + RARITY_POWER[card.rarity] / 2);
}

/** Statistiques d'une équipe face à une autre, avec le détail ligne par ligne. */
export function teamStats(team: Team, foe: Team, links: LinkRule[]): TeamStats {
  const { PERSO: perso, OBJET: objet, LIEU: lieu, JOKER: joker } = team;
  const lines: StatLine[] = [
    { kind: 'BASE', label: 'Note du perso', stat: 'ATT', value: perso.score, cards: [perso.key] },
    { kind: 'BASE', label: 'Objet (moitié de sa note)', stat: 'ATT', value: Math.floor(objet.score / 2), cards: [objet.key] },
    { kind: 'BASE', label: 'Lieu (un cinquième de sa note)', stat: 'DEF', value: Math.round(lieu.score / 5), cards: [lieu.key] },
  ];
  if (RARITY_POWER[perso.rarity]) lines.push({ kind: 'BASE', label: 'Rareté du perso', stat: 'ATT', value: RARITY_POWER[perso.rarity], cards: [perso.key] });
  if (RARITY_POWER[lieu.rarity]) lines.push({ kind: 'BASE', label: 'Rareté du lieu', stat: 'DEF', value: RARITY_POWER[lieu.rarity] / 2, cards: [lieu.key] });

  // Cartes qui participent à un combo : si le perso en fait partie, son action se déclenche.
  const inCombo = new Set<string>();

  // Combo de famille : la famille la plus représentée dans l'équipe.
  const byFamily = new Map<string, DuelCard[]>();
  for (const c of teamCards(team)) if (c.family) byFamily.set(c.family, [...(byFamily.get(c.family) ?? []), c]);
  const best = [...byFamily.entries()].sort((x, y) => y[1].length - x[1].length)[0];
  if (best && best[1].length >= 2) {
    const [family, cards] = best;
    const keys = cards.map((c) => c.key);
    if (cards.length >= 3) {
      lines.push({ kind: 'FAMILY', label: `Full famille « ${family} »`, stat: 'ATT', value: FAMILY_BONUS.full, cards: keys });
      lines.push({ kind: 'FAMILY', label: `Full famille « ${family} »`, stat: 'DEF', value: FAMILY_BONUS.fullDef, cards: keys });
    } else {
      lines.push({ kind: 'FAMILY', label: `Combo famille « ${family} »`, stat: 'ATT', value: FAMILY_BONUS.pair, cards: keys });
    }
    keys.forEach((k) => inCombo.add(k));
  }

  // Combos nommés : les deux cartes dans cette équipe.
  const mine = teamCards(team);
  const byCard = (cardId: string) => mine.find((c) => c.cardId === cardId);
  let critFirst = false;
  for (const l of links) {
    if (l.kind !== 'COMBO') continue;
    const a = byCard(l.a);
    const b = byCard(l.b);
    if (!a || !b || a === b) continue;
    const keys = [a.key, b.key];
    if (l.effect === 'CRIT') {
      critFirst = true;
      lines.push({ kind: 'COMBO', label: l.name, stat: 'CRIT', value: 0, cards: keys, linkId: l.id });
    } else {
      const stat: StatLine['stat'] = l.effect === 'HEAL' ? 'HP' : l.effect === 'DEF' ? 'DEF' : 'ATT';
      lines.push({ kind: 'COMBO', label: l.name, stat, value: l.value, cards: keys, linkId: l.id });
    }
    keys.forEach((k) => inCombo.add(k));
  }

  // Faiblesses : une de mes cartes craint une carte d'en face. Son action ne se déclenche plus.
  const blocked = new Set<string>();
  const foes = teamCards(foe);
  for (const l of links) {
    if (l.kind !== 'WEAKNESS') continue;
    const a = byCard(l.a);
    const b = foes.find((c) => c.cardId === l.b);
    if (!a || !b) continue;
    lines.push({ kind: 'WEAKNESS', label: l.name, stat: 'ATT', value: -Math.abs(l.value), cards: [a.key, b.key], linkId: l.id });
    blocked.add(a.key);
  }

  if (inCombo.has(perso.key) && !blocked.has(perso.key) && perso.action) {
    lines.push({ kind: 'ACTION', label: 'Action du perso', stat: 'ATT', value: perso.action, cards: [perso.key] });
  }

  const sum = (stat: StatLine['stat']) => lines.filter((l) => l.stat === stat).reduce((s, l) => s + l.value, 0);
  return {
    att: Math.max(10, sum('ATT')),
    def: Math.max(0, sum('DEF')),
    hp: START_HP + sum('HP'),
    crit: Math.min(0.6, BASE_CRIT + CRIT_PER_RANK * RARITY_RANK[perso.rarity]),
    critFirst,
    joker: jokerDamage(joker),
    lines,
  };
}

// ---------------------------------------------------------------- combat

function rollHit(rand: () => number, me: TeamStats, foe: TeamStats, n: number, mine: JokerMove, theirs: JokerMove): Hit {
  const dice = Math.round((DICE.min + rand() * (DICE.max - DICE.min)) * 100) / 100;
  const crit = (n === 1 && me.critFirst) || rand() < me.crit;
  const base = Math.round((me.att / HIT_DIVISOR) * dice * (crit ? CRIT_MULTIPLIER : 1));
  const blocked = Math.min(foe.def, Math.max(0, base - MIN_HIT));
  const joker = mine === 'ATTACK' ? me.joker : 0;
  const parried = theirs === 'PARRY';
  return { dice, crit, base, blocked, joker, parried, damage: parried ? 0 : base - blocked + joker };
}

/** Résout un assaut : les deux camps frappent en même temps. */
export function resolveAssault(state: DuelState, now: number): DuelState {
  if (state.phase !== 'COMBAT' || !state.stats) throw new DuelRuleError('Aucun combat en cours');
  const n = state.assaults.length + 1;
  const last = n === ASSAULTS;
  // Graine propre à chaque assaut : le résultat ne dépend pas de l'ordre des requêtes.
  const rand = rng(state.seed + n * 7919);
  // Au dernier assaut, un Joker encore en main part d'office en Attaque (sauf Parade demandée).
  const move = (s: Side): JokerMove => {
    if (state.jokerUsed[s]) return 'KEEP';
    const call = state.jokerCall[s] ?? 'KEEP';
    return call === 'KEEP' && last ? 'ATTACK' : call;
  };
  const joker = { A: move('A'), B: move('B') };
  const hits = {
    A: rollHit(rand, state.stats.A, state.stats.B, n, joker.A, joker.B),
    B: rollHit(rand, state.stats.B, state.stats.A, n, joker.B, joker.A),
  };
  const hp = { A: state.hp.A - hits.B.damage, B: state.hp.B - hits.A.damage };
  const next: DuelState = {
    ...state,
    step: n,
    hp,
    jokerUsed: { A: state.jokerUsed.A || joker.A !== 'KEEP', B: state.jokerUsed.B || joker.B !== 'KEEP' },
    jokerCall: {},
    assaults: [...state.assaults, { n, joker, hits, hp, at: now }],
  };
  const ko = hp.A <= 0 || hp.B <= 0;
  if (ko || last) {
    const winner: Side | null = hp.A === hp.B ? null : hp.A > hp.B ? 'A' : 'B';
    return finish(next, ko ? 'KO' : 'POINTS', winner);
  }
  return { ...next, deadline: now + TIMING.revealMs + decisionWindow(next) };
}

/** Une décision est attendue tant que le Joker n'est pas joué et que le joueur n'a pas encore choisi pour cet assaut. */
export function needsJokerDecision(state: DuelState, side: Side): boolean {
  return state.phase === 'COMBAT' && !state.jokerUsed[side] && state.jokerCall[side] === undefined;
}

function decisionWindow(state: DuelState): number {
  return SIDES.some((s) => needsJokerDecision(state, s)) ? TIMING.decisionMs : 0;
}

/** Décision Joker pour l'assaut à venir. */
export function callJoker(state: DuelState, side: Side, move: JokerMove, now: number): DuelState {
  if (state.phase !== 'COMBAT') throw new DuelRuleError('Aucun combat en cours');
  if (state.jokerUsed[side]) throw new DuelRuleError('Ton Joker est déjà joué');
  if (state.jokerCall[side] !== undefined) throw new DuelRuleError('Tu as déjà décidé pour cet assaut');
  const next: DuelState = { ...state, jokerCall: { ...state.jokerCall, [side]: move }, missed: { ...state.missed, [side]: 0 } };
  // Les deux ont décidé : l'assaut part sans attendre la fin du compte à rebours (mais après l'animation précédente).
  if (!SIDES.some((s) => needsJokerDecision(next, s))) {
    const earliest = state.assaults.length ? state.assaults[state.assaults.length - 1].at + TIMING.revealMs : (state.combatAt ?? now) + TIMING.introMs;
    return { ...next, deadline: Math.max(now, earliest) };
  }
  return next;
}

// ---------------------------------------------------------------- états

const empty = (seed: number, mode: DuelModeKey): DuelState => ({
  v: 2, seed, mode, phase: 'PENDING', step: 0, offers: { A: [], B: [] }, team: { A: {}, B: {} }, pending: {},
  reveals: [], links: [], stats: null, hp: { A: START_HP, B: START_HP }, jokerUsed: { A: false, B: false }, jokerCall: {},
  assaults: [], combatAt: null, missed: { A: 0, B: 0 }, deadline: null, winner: null, reason: null,
});

export function newInvite(seed: number, mode: DuelModeKey, now: number): DuelState {
  return { ...empty(seed, mode), deadline: now + TIMING.inviteMs };
}

/** Invitation acceptée : les propositions des 4 étapes sont fixées d'avance, le draft commence. */
export function startDraft(state: DuelState, offers: Record<Side, DuelCard[][]>, now: number): DuelState {
  if (state.phase !== 'PENDING') throw new DuelRuleError('Ce duel a déjà commencé');
  for (const s of SIDES) {
    if (offers[s].length !== ROLES.length || offers[s].some((o) => o.length === 0)) {
      throw new DuelRuleError('Il manque des cartes pour composer une équipe');
    }
  }
  return { ...state, phase: 'DRAFTING', step: 0, offers, deadline: now + TIMING.pickMs };
}

export function currentRole(state: DuelState): Role | null {
  return state.phase === 'DRAFTING' ? ROLES[state.step] ?? null : null;
}

/** Choix secret pour l'étape en cours du draft. */
export function pick(state: DuelState, side: Side, key: string, now: number, auto = false): DuelState {
  if (state.phase !== 'DRAFTING') throw new DuelRuleError('Le draft est terminé');
  if (state.pending[side]) throw new DuelRuleError('Tu as déjà choisi pour cette étape');
  if (!state.offers[side][state.step]?.some((c) => c.key === key)) throw new DuelRuleError('Cette carte ne fait pas partie de tes propositions');
  const missed = auto ? state.missed[side] + 1 : 0;
  let next: DuelState = { ...state, pending: { ...state.pending, [side]: { key, auto } }, missed: { ...state.missed, [side]: missed } };
  if (missed >= TIMING.maxMissed) return finish(next, 'TIMEOUT', otherSide(side));
  if (!(next.pending.A && next.pending.B)) return next;

  // Les deux ont choisi : révélation, puis étape suivante (ou combat).
  const role = ROLES[state.step];
  const take = (s: Side) => next.offers[s][next.step].find((c) => c.key === next.pending[s]!.key)!;
  next = {
    ...next,
    team: { A: { ...next.team.A, [role]: take('A') }, B: { ...next.team.B, [role]: take('B') } },
    pending: {},
    reveals: [...next.reveals, { step: next.step, at: now }],
    step: next.step + 1,
    // Après la dernière étape, le serveur enchaîne sur le combat (startCombat) dès qu'il a les combos.
    deadline: next.step + 1 >= ROLES.length ? now : now + TIMING.pickMs,
  };
  return next;
}

/** Fin du draft : les liens utiles sont figés, les statistiques calculées, le combat commence. */
export function startCombat(state: DuelState, links: LinkRule[], now: number): DuelState {
  if (state.phase !== 'DRAFTING' || state.step < ROLES.length) throw new DuelRuleError('Le draft n’est pas terminé');
  const A = state.team.A as Team;
  const B = state.team.B as Team;
  const ids = new Set([...teamCards(A), ...teamCards(B)].map((c) => c.cardId));
  const useful = links.filter((l) => ids.has(l.a) && ids.has(l.b));
  const stats = { A: teamStats(A, B, useful), B: teamStats(B, A, useful) };
  const next: DuelState = {
    ...state, phase: 'COMBAT', step: 0, links: useful, stats,
    hp: { A: stats.A.hp, B: stats.B.hp }, combatAt: now, jokerCall: {}, missed: { A: 0, B: 0 },
  };
  return { ...next, deadline: now + TIMING.introMs + decisionWindow(next) };
}

export function draftDone(state: DuelState): boolean {
  return state.phase === 'DRAFTING' && state.step >= ROLES.length;
}

/** Fin du duel. Un abandon avant le combat annule simplement le duel. */
export function finish(state: DuelState, reason: FinishReason, winner: Side | null): DuelState {
  const beforeCombat = state.phase === 'PENDING' || state.phase === 'DRAFTING';
  const cancelled = reason === 'EXPIRED' || reason === 'DECLINED' || (beforeCombat && reason !== 'KO' && reason !== 'POINTS');
  return {
    ...state,
    phase: cancelled ? 'CANCELLED' : 'FINISHED',
    winner: cancelled ? null : winner,
    reason, pending: {}, jokerCall: {}, deadline: null,
  };
}

export function forfeit(state: DuelState, side: Side): DuelState {
  if (state.phase === 'FINISHED' || state.phase === 'CANCELLED') throw new DuelRuleError('Ce duel est terminé');
  if (state.phase === 'PENDING') return finish(state, 'DECLINED', null);
  return finish(state, 'FORFEIT', otherSide(side));
}

// ---------------------------------------------------------------- absences

/** Choix automatique au draft : la proposition la mieux notée. */
function bestOffer(state: DuelState, side: Side): DuelCard {
  return state.offers[side][state.step].reduce((best, c) => (c.score + RARITY_POWER[c.rarity] > best.score + RARITY_POWER[best.rarity] ? c : best));
}

/**
 * Applique les échéances dépassées : choix automatiques pour les absents, invitation expirée, assauts.
 * Rien ne tourne en tâche de fond : chaque lecture ou coup rattrape le temps écoulé.
 * `links` fournit les combos et faiblesses au moment où le combat commence.
 */
export function applyTimeouts(state: DuelState, now: number, links: () => LinkRule[]): DuelState {
  let s = state;
  for (let guard = 0; guard < 32; guard++) {
    if (draftDone(s)) { s = startCombat(s, links(), s.reveals[s.reveals.length - 1]?.at ?? now); continue; }
    if (s.deadline === null || now < s.deadline) break;
    const at = s.deadline;
    if (s.phase === 'PENDING') s = finish(s, 'EXPIRED', null);
    else if (s.phase === 'DRAFTING') {
      const step = s.step;
      for (const side of SIDES) {
        // Une fois l'étape révélée, l'autre camp ne doit pas être joué d'office pour l'étape suivante.
        if (s.phase !== 'DRAFTING' || s.step !== step || s.pending[side]) continue;
        s = pick(s, side, bestOffer(s, side).key, at, true);
      }
    } else if (s.phase === 'COMBAT') s = resolveAssault(s, at);
    else break;
  }
  return s;
}
