// Duels côté serveur : invitations, propositions du draft, arbitrage des coups, récompenses et vues par joueur.
// Le moteur (duel-engine) décide des règles ; ce fichier lit et écrit la base, et ne montre à chacun que ce qu'il a le droit de voir.
import { randomInt } from 'crypto';
import { Duel, DuelMode, DuelStatus, Prisma, Rarity } from '@prisma/client';
import { prisma } from './db';
import { GameError, Tx, getConfig, withTransaction } from './game';
import { DEFAULT_DUEL_REWARDS } from './game-constants';
import * as E from './duel-engine';
import type {
  AssaultView, DraftHint, DuelCardView, DuelLobby, DuelOutcome, DuelRewards, DuelSummary, DuelView, StatLineView, TeamStatsView, WeekRankingEntry,
} from './duel-types';
import type { PlayerRef } from './social-types';
import { PLAYER_SELECT, ownedCardIds, playerRef } from './social';
import { broadcast, duelTopic, playerTopic } from './realtime';
import { grantEggs, eggsFor } from './eggs';
import { isoWeek, parisDayStart } from './paris-time';

/** État stocké : celui du moteur, plus les cartes secrètes gagnées à la fin (easter egg). */
type Stored = E.DuelState & { eggs?: Partial<Record<E.Side, { cardId: string; rarity: Rarity }[]>> };

const INCLUDE = { challenger: { select: PLAYER_SELECT }, opponent: { select: PLAYER_SELECT } } as const;
type Row = Prisma.DuelGetPayload<{ include: typeof INCLUDE }>;

const OPEN: DuelStatus[] = ['PENDING', 'DRAFTING', 'COMBAT'];
const ACTIVE: DuelStatus[] = ['DRAFTING', 'COMBAT'];
const MAX_OUTGOING = 3;

class Conflict extends Error {}

const stateOf = (row: Duel) => row.state as unknown as Stored;
export const sideOf = (row: Pick<Duel, 'challengerId' | 'opponentId'>, userId: string): E.Side | null =>
  row.challengerId === userId ? 'A' : row.opponentId === userId ? 'B' : null;
const userOf = (row: Pick<Duel, 'challengerId' | 'opponentId'>, side: E.Side) => (side === 'A' ? row.challengerId : row.opponentId);

export async function getDuelRewards(db: Tx = prisma): Promise<DuelRewards> {
  return { ...DEFAULT_DUEL_REWARDS, ...(await getConfig<Partial<DuelRewards>>('DUEL_REWARDS', {}, db)) };
}

/** Erreurs de règle du moteur → message clair pour le joueur. */
function rule<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof E.DuelRuleError) throw new GameError(e.message);
    throw e;
  }
}

// ---------------------------------------------------------------- combos et propositions

export async function loadLinks(): Promise<E.LinkRule[]> {
  const rows = await prisma.cardLink.findMany();
  return rows.map((r) => ({ id: r.id, kind: r.kind, a: r.cardAId, b: r.cardBId, name: r.name, effect: r.effect, value: r.value }));
}

const DRAFT_RARITY_WEIGHTS: Record<Rarity, number> = { COMMUNE: 45, RARE: 30, ULTRA_RARE: 15, SHINY: 7, GOLD: 3 };

function sample<T>(list: T[], n: number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

function weightedRarity(available: Rarity[]): Rarity {
  const pool = available.length ? available : (['COMMUNE'] as Rarity[]);
  const total = pool.reduce((s, r) => s + DRAFT_RARITY_WEIGHTS[r], 0);
  let x = randomInt(Math.max(1, total));
  for (const r of pool) {
    if (x < DRAFT_RARITY_WEIGHTS[r]) return r;
    x -= DRAFT_RARITY_WEIGHTS[r];
  }
  return pool[0];
}

type CardStats = { id: string; type: E.DuelCardType; family: string | null; overallScore: number; actionValue: number };
const toDuelCard = (key: string, c: CardStats, rarity: Rarity, instanceId?: string): E.DuelCard => ({
  key, cardId: c.id, rarity, type: c.type, family: c.family, score: c.overallScore, action: c.actionValue, ...(instanceId ? { instanceId } : {}),
});

/** Variantes possédées par un joueur (une ligne par carte × rareté), de la plus forte à la plus faible. */
async function ownedVariants(userId: string) {
  const rows = await prisma.userCard.findMany({
    where: { ownerId: userId, isDusted: false },
    select: { instanceId: true, pulledRarity: true, card: { select: { id: true, type: true, family: true, overallScore: true, actionValue: true } } },
  });
  const seen = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!seen.has(`${r.card.id}-${r.pulledRarity}`)) seen.set(`${r.card.id}-${r.pulledRarity}`, r);
  return [...seen.values()].sort((a, b) =>
    b.card.overallScore + E.RARITY_POWER[b.pulledRarity] - (a.card.overallScore + E.RARITY_POWER[a.pulledRarity]));
}

/** Rôles pour lesquels un joueur n'a aucune carte (mode deck impossible tant que la liste n'est pas vide). */
export async function deckMissing(userId: string): Promise<E.Role[]> {
  const rows = await prisma.userCard.findMany({
    where: { ownerId: userId, isDusted: false }, distinct: ['cardId'], select: { card: { select: { type: true } } },
  });
  const types = new Set(rows.map((r) => r.card.type));
  return E.ROLES.filter((role) => !E.ROLE_TYPES[role].some((t) => types.has(t)));
}

async function buildOffers(mode: DuelMode, users: Record<E.Side, string>): Promise<Record<E.Side, E.DuelCard[][]>> {
  const offers: Record<E.Side, E.DuelCard[][]> = { A: [], B: [] };
  if (mode === 'DRAFT') {
    const cards = await prisma.card.findMany({
      where: { secret: false },
      select: { id: true, type: true, family: true, overallScore: true, actionValue: true, scarcityLimits: { select: { rarity: true } } },
    });
    for (const side of E.SIDES) {
      offers[side] = E.ROLES.map((role, step) => {
        const candidates = cards.filter((c) => E.ROLE_TYPES[role].includes(c.type));
        if (!candidates.length) throw new GameError(`Pas encore de carte « ${E.ROLE_LABELS[role]} » dans la série : draft impossible`);
        return sample(candidates, E.OFFERS_PER_STEP)
          .map((c, i) => toDuelCard(`${side}${step}${i}`, c, weightedRarity(c.scarcityLimits.map((s) => s.rarity))));
      });
    }
  } else {
    for (const side of E.SIDES) {
      const owned = await ownedVariants(users[side]);
      offers[side] = E.ROLES.map((role, step) => {
        const list = owned.filter((v) => E.ROLE_TYPES[role].includes(v.card.type)).slice(0, 40);
        if (!list.length) throw new GameError(`Il manque une carte « ${E.ROLE_LABELS[role]} » pour jouer en mode deck`);
        return list.map((v, i) => toDuelCard(`${side}${step}${i}`, v.card, v.pulledRarity, v.instanceId));
      });
    }
  }
  return offers;
}

// ---------------------------------------------------------------- lecture, écriture, arbitrage

async function load(id: string): Promise<Row | null> {
  return prisma.duel.findUnique({ where: { id }, include: INCLUDE });
}

/** Récompenses, fil d'activité et easter egg de fin de duel (dans la transaction de la sauvegarde). */
async function settle(tx: Tx, row: Row, state: Stored, now: number) {
  const rewards = await getDuelRewards(tx);
  const dayStart = parisDayStart(new Date(now));
  const amounts: Record<E.Side, number> = { A: 0, B: 0 };
  for (const side of E.SIDES) {
    const userId = userOf(row, side);
    let amount = state.winner === side
      ? rewards.win + (state.reason === 'KO' ? rewards.ko : 0)
      : state.winner === null ? rewards.draw
      : state.reason === 'FORFEIT' ? 0 : rewards.loss;
    if (amount > 0) {
      const rewarded = await tx.duel.count({
        where: {
          status: 'FINISHED', finishedAt: { gte: dayStart },
          OR: [{ challengerId: userId, rewardChallenger: { gt: 0 } }, { opponentId: userId, rewardOpponent: { gt: 0 } }],
        },
      });
      if (rewarded >= rewards.dailyCap) amount = 0;
    }
    if (amount > 0) await tx.user.update({ where: { id: userId }, data: { dustBalance: { increment: amount } } });
    amounts[side] = amount;
  }

  const w = state.winner ?? 'A';
  const l = E.otherSide(w);
  const detail = state.reason === 'FORFEIT' ? 'FORFAIT' : state.winner === null ? 'NUL'
    : state.reason === 'KO' ? 'KO' : `${Math.max(0, state.hp[w])}-${Math.max(0, state.hp[l])}`;
  await tx.activity.create({ data: { type: 'DUEL', userId: userOf(row, w), otherUserId: userOf(row, l), detail, createdAt: new Date(now) } });

  // Easter egg : victoire par K.O. dès le premier assaut.
  const eggs: Stored['eggs'] = {};
  if (state.winner && state.reason === 'KO' && state.assaults.length === 1) {
    const winnerId = userOf(row, state.winner);
    const ids = await eggsFor(winnerId, 'duel-ko', undefined, tx);
    const granted = await grantEggs(tx, winnerId, ids);
    if (granted.length) eggs[state.winner] = granted.map((g) => ({ cardId: g.cardId, rarity: g.rarity }));
  }
  return { amounts, eggs };
}

async function save(row: Row, next: Stored, now: number): Promise<Row> {
  const prev = stateOf(row);
  const ended = (p: E.DuelPhase) => p === 'FINISHED' || p === 'CANCELLED';
  const finishing = next.phase === 'FINISHED' && prev.phase !== 'FINISHED';
  const saved = await withTransaction(async (tx) => {
    const done = await tx.duel.updateMany({
      where: { id: row.id, version: row.version },
      data: {
        state: next as unknown as Prisma.InputJsonValue,
        version: { increment: 1 },
        status: next.phase,
        deadline: next.deadline ? new Date(next.deadline) : null,
        winnerId: next.winner ? userOf(row, next.winner) : null,
        ...(ended(next.phase) && !ended(prev.phase) ? { finishedAt: new Date(now) } : {}),
      },
    });
    if (done.count !== 1) throw new Conflict();
    if (finishing) {
      const { amounts, eggs } = await settle(tx, row, next, now);
      await tx.duel.update({
        where: { id: row.id },
        data: { rewardChallenger: amounts.A, rewardOpponent: amounts.B, state: { ...next, eggs } as unknown as Prisma.InputJsonValue },
      });
    }
    return tx.duel.findUniqueOrThrow({ where: { id: row.id }, include: INCLUDE });
  });
  // Signaux temps réel : chacun relira l'API. Attendus, sinon une fonction serverless peut s'arrêter avant l'envoi.
  await Promise.all([
    broadcast(duelTopic(row.id), 'update', { version: saved.version }),
    ...(prev.phase !== next.phase ? [broadcast(playerTopic(row.challengerId), 'duels'), broadcast(playerTopic(row.opponentId), 'duels')] : []),
  ]);
  return saved;
}

/** Rattrape le temps écoulé (choix automatiques, assauts, expiration). Rien ne tourne en tâche de fond. */
async function refresh(row: Row): Promise<Row> {
  const state = stateOf(row);
  if (state.phase === 'FINISHED' || state.phase === 'CANCELLED') return row;
  const now = Date.now();
  const links = state.phase === 'DRAFTING' ? await loadLinks() : [];
  const next = E.applyTimeouts(state, now, () => links);
  if (next === state) return row;
  try {
    return await save(row, next, now);
  } catch (e) {
    if (e instanceof Conflict) return (await load(row.id)) ?? row;
    throw e;
  }
}

/** Rafraîchit les duels ouverts (invitations, drafts, combats) des joueurs donnés, ou de tout le monde. */
async function refreshOpen(userIds?: string[]) {
  const rows = await prisma.duel.findMany({
    where: { status: { in: OPEN }, ...(userIds ? { OR: [{ challengerId: { in: userIds } }, { opponentId: { in: userIds } }] } : {}) },
    include: INCLUDE,
  });
  return Promise.all(rows.map(refresh));
}

export type DuelAction =
  | { action: 'accept' } | { action: 'decline' } | { action: 'cancel' } | { action: 'forfeit' }
  | { action: 'pick'; key: string } | { action: 'joker'; move: E.JokerMove };

export function parseAction(body: unknown): DuelAction | null {
  const b = (body ?? {}) as Record<string, unknown>;
  switch (b.action) {
    case 'accept': case 'decline': case 'cancel': case 'forfeit': return { action: b.action };
    case 'pick': return typeof b.key === 'string' ? { action: 'pick', key: b.key } : null;
    case 'joker': return b.move === 'KEEP' || b.move === 'ATTACK' || b.move === 'PARRY' ? { action: 'joker', move: b.move } : null;
    default: return null;
  }
}

async function busyWith(userIds: string[], exceptId: string) {
  return prisma.duel.findMany({
    where: { id: { not: exceptId }, status: { in: ACTIVE }, OR: [{ challengerId: { in: userIds } }, { opponentId: { in: userIds } }] },
    select: { challengerId: true, opponentId: true },
  });
}

/** Joue un coup pour un joueur. Rejoue en cas d'écriture concurrente (les deux joueurs agissent en même temps). */
export async function act(id: string, userId: string, input: DuelAction): Promise<Row> {
  for (let attempt = 0; ; attempt++) {
    let row = await load(id);
    if (!row) throw new GameError('Duel introuvable', 404);
    const side = sideOf(row, userId);
    if (!side) throw new GameError('Ce duel ne te concerne pas', 403);
    row = await refresh(row);
    const now = Date.now();
    let s: Stored = stateOf(row);

    switch (input.action) {
      case 'accept': {
        if (side !== 'B') throw new GameError('Seul le joueur défié peut accepter', 403);
        if (s.phase !== 'PENDING') throw new GameError('Cette invitation n’est plus valable');
        await refreshOpen([row.challengerId, row.opponentId]);
        const busy = await busyWith([row.challengerId, row.opponentId], row.id);
        if (busy.length) throw new GameError('L’un de vous deux est déjà en plein duel', 409);
        const offers = await buildOffers(row.mode, { A: row.challengerId, B: row.opponentId });
        s = rule(() => E.startDraft(s, offers, now));
        break;
      }
      case 'decline':
      case 'cancel':
        if (s.phase !== 'PENDING') throw new GameError('Cette invitation n’est plus valable');
        if ((input.action === 'decline') !== (side === 'B')) throw new GameError('Action impossible', 403);
        s = rule(() => E.forfeit(s, side));
        break;
      case 'forfeit':
        s = rule(() => E.forfeit(s, side));
        break;
      case 'pick':
        s = rule(() => E.pick(s, side, input.key, now));
        break;
      case 'joker':
        s = rule(() => E.callJoker(s, side, input.move, now));
        break;
    }
    if (E.draftDone(s)) s = E.startCombat(s, await loadLinks(), now);
    s = E.applyTimeouts(s, now, () => []);

    try {
      return await save(row, s, now);
    } catch (e) {
      if (e instanceof Conflict && attempt < 3) continue;
      if (e instanceof Conflict) throw new GameError('Le duel vient de bouger, réessaie', 409);
      throw e;
    }
  }
}

export async function createInvite(userId: string, opponentId: string, mode: DuelMode): Promise<Row> {
  if (opponentId === userId) throw new GameError('Tu ne peux pas te défier toi-même');
  const opponent = await prisma.user.findUnique({ where: { id: opponentId }, select: { status: true } });
  if (opponent?.status !== 'APPROVED') throw new GameError('Joueur introuvable', 404);

  await refreshOpen([userId, opponentId]);
  const open = await prisma.duel.findMany({
    where: { status: { in: OPEN }, OR: [{ challengerId: { in: [userId, opponentId] } }, { opponentId: { in: [userId, opponentId] } }] },
    select: { challengerId: true, opponentId: true, status: true },
  });
  const involves = (d: { challengerId: string; opponentId: string }, u: string) => d.challengerId === u || d.opponentId === u;
  if (open.some((d) => d.status !== 'PENDING' && involves(d, userId))) throw new GameError('Termine d’abord ton duel en cours', 409);
  if (open.some((d) => d.status !== 'PENDING' && involves(d, opponentId))) throw new GameError('Ce joueur est déjà en plein duel', 409);
  if (open.some((d) => d.status === 'PENDING' && involves(d, userId) && involves(d, opponentId))) throw new GameError('Une invitation est déjà en attente entre vous', 409);
  if (open.filter((d) => d.status === 'PENDING' && d.challengerId === userId).length >= MAX_OUTGOING) {
    throw new GameError(`${MAX_OUTGOING} invitations en attente au maximum`, 409);
  }
  if (mode === 'DECK') {
    const [mine, theirs] = await Promise.all([deckMissing(userId), deckMissing(opponentId)]);
    if (mine.length) throw new GameError(`Il te manque : ${mine.map((r) => E.ROLE_LABELS[r]).join(', ')} pour jouer en mode deck`);
    if (theirs.length) throw new GameError('Ce joueur n’a pas encore de quoi composer un deck : propose-lui un draft');
  }

  const now = Date.now();
  const state = E.newInvite(randomInt(2 ** 31), mode, now);
  const row = await prisma.duel.create({
    data: {
      mode, challengerId: userId, opponentId, status: 'PENDING',
      state: state as unknown as Prisma.InputJsonValue, deadline: new Date(state.deadline!),
    },
    include: INCLUDE,
  });
  await broadcast(playerTopic(opponentId), 'duels', { invite: row.id });
  return row;
}

export async function getDuel(id: string, userId: string): Promise<Row> {
  const row = await load(id);
  if (!row) throw new GameError('Duel introuvable', 404);
  if (!sideOf(row, userId)) throw new GameError('Ce duel ne te concerne pas', 403);
  return refresh(row);
}

// ---------------------------------------------------------------- vues

const outcomeOf = (state: Stored, side: E.Side): DuelOutcome | null =>
  state.phase === 'CANCELLED' ? 'CANCELLED'
    : state.phase !== 'FINISHED' ? null
    : state.winner === null ? 'DRAW' : state.winner === side ? 'WIN' : 'LOSS';

/** Vue d'un duel pour l'un des deux joueurs : jamais la graine, ni le choix secret ou les propositions de l'adversaire. */
export async function duelView(row: Row, userId: string): Promise<DuelView> {
  const side = sideOf(row, userId)!;
  const foe = E.otherSide(side);
  const s = stateOf(row);

  const myOffers = s.phase === 'DRAFTING' ? s.offers[side][s.step] ?? [] : [];
  const visible: E.DuelCard[] = [...myOffers, ...Object.values(s.team.A), ...Object.values(s.team.B)].filter((c): c is E.DuelCard => !!c);
  const eggCards = s.eggs?.[side] ?? [];
  const ids = [...new Set([...visible.map((c) => c.cardId), ...eggCards.map((e) => e.cardId)])];
  const [cards, variants, owned, links] = await Promise.all([
    ids.length ? prisma.card.findMany({ where: { id: { in: ids } } }) : [],
    ids.length ? prisma.cardScarcity.findMany({ where: { cardId: { in: ids }, illustrationUrl: { not: null } }, select: { cardId: true, rarity: true, illustrationUrl: true } }) : [],
    ownedCardIds(prisma, userId),
    myOffers.length ? loadLinks() : ([] as E.LinkRule[]),
  ]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const variantUrl = new Map(variants.map((v) => [`${v.cardId}-${v.rarity}`, v.illustrationUrl as string]));

  const view = (c: E.DuelCard): DuelCardView => {
    const content = byId.get(c.cardId);
    const locked = !owned.has(c.cardId) || !content;
    return {
      key: c.key, cardId: c.cardId, rarity: c.rarity, type: c.type, family: c.family, score: c.score, action: c.action, locked,
      ...(locked ? {} : {
        name: content.name, title: content.title, actionDescription: content.actionDescription,
        illustrationUrl: variantUrl.get(`${c.cardId}-${c.rarity}`) || content.illustrationUrl || undefined,
      }),
    };
  };
  // Indices de draft : familles et combos nommés que la carte formerait (noms gardés secrets si une carte est inconnue).
  const myCards = Object.values(s.team[side]).filter((c): c is E.DuelCard => !!c);
  const foeCards = Object.values(s.team[foe]).filter((c): c is E.DuelCard => !!c);
  const known = (...cardIds: string[]) => cardIds.every((id) => owned.has(id));
  const hintsFor = (o: E.DuelCard): DraftHint[] => {
    const hints: DraftHint[] = [];
    if (o.family && myCards.some((c) => c.family === o.family)) hints.push({ kind: 'FAMILY', label: `Famille ${o.family}` });
    for (const l of links) {
      if (l.kind === 'COMBO') {
        const mate = l.a === o.cardId ? l.b : l.b === o.cardId ? l.a : null;
        if (mate && myCards.some((c) => c.cardId === mate)) hints.push({ kind: 'COMBO', label: known(l.a, l.b) ? l.name : 'Combo secret' });
      } else if (l.a === o.cardId && foeCards.some((c) => c.cardId === l.b)) {
        hints.push({ kind: 'WEAKNESS', label: known(l.a, l.b) ? l.name : 'Faiblesse secrète' });
      } else if (l.b === o.cardId && foeCards.some((c) => c.cardId === l.a)) {
        hints.push({ kind: 'COUNTER', label: known(l.a, l.b) ? l.name : 'Point faible adverse' });
      }
    }
    return hints;
  };

  const teamView = (t: Partial<E.Team>) => Object.fromEntries(Object.entries(t).map(([role, c]) => [role, view(c as E.DuelCard)])) as DuelView['team'];
  const lockedKeys = new Set(visible.filter((c) => !owned.has(c.cardId)).map((c) => c.key));
  const statsView = (t: E.TeamStats): TeamStatsView => ({
    ...t,
    lines: t.lines.map(({ linkId, ...l }): StatLineView => {
      // Combo ou faiblesse nommés entre des cartes que je n'ai jamais eues : le nom reste secret.
      const secret = !!linkId && l.cards.some((k) => lockedKeys.has(k));
      return secret ? { ...l, label: l.kind === 'WEAKNESS' ? 'Faiblesse secrète' : 'Combo secret', secret } : l;
    }),
  });
  const assaults: AssaultView[] = s.assaults.map((a) => ({
    n: a.n, at: a.at,
    me: { move: a.joker[side], hit: a.hits[side] },
    foe: { move: a.joker[foe], hit: a.hits[foe] },
    hp: { me: a.hp[side], foe: a.hp[foe] },
  }));
  const reward = side === 'A' ? row.rewardChallenger : row.rewardOpponent;
  const outcome = outcomeOf(s, side);
  const me = side === 'A' ? row.challenger : row.opponent;
  const them = side === 'A' ? row.opponent : row.challenger;

  return {
    id: row.id, mode: row.mode, phase: s.phase, version: row.version, iAmChallenger: side === 'A',
    me: playerRef(me), foe: playerRef(them), serverNow: Date.now(), deadline: s.deadline, createdAt: row.createdAt.toISOString(),
    step: s.step, role: E.currentRole(s), offers: myOffers.map((o) => ({ ...view(o), hints: hintsFor(o) })),
    myPick: s.phase === 'DRAFTING' ? s.pending[side]?.key ?? null : null,
    foeHasPicked: s.phase === 'DRAFTING' && !!s.pending[foe],
    team: teamView(s.team[side]), foeTeam: teamView(s.team[foe]),
    lastRevealAt: s.reveals.length ? s.reveals[s.reveals.length - 1].at : null,
    combatAt: s.combatAt,
    stats: s.stats ? { me: statsView(s.stats[side]), foe: statsView(s.stats[foe]) } : null,
    hp: { me: s.hp[side], foe: s.hp[foe] },
    maxHp: { me: s.stats?.[side].hp ?? E.START_HP, foe: s.stats?.[foe].hp ?? E.START_HP },
    joker: {
      used: s.jokerUsed[side], foeUsed: s.jokerUsed[foe], call: s.jokerCall[side] ?? null,
      foeHasCalled: s.jokerCall[foe] !== undefined, canDecide: E.needsJokerDecision(s, side),
    },
    assaults,
    result: outcome ? {
      outcome, reason: s.reason, reward,
      eggs: eggCards.map((e, i) => view({ key: `egg${i}`, cardId: e.cardId, rarity: e.rarity as E.DuelRarity, type: (byId.get(e.cardId)?.type ?? 'SOUVENIR') as E.DuelCardType, family: byId.get(e.cardId)?.family ?? null, score: byId.get(e.cardId)?.overallScore ?? 0, action: byId.get(e.cardId)?.actionValue ?? 0 })),
    } : null,
  };
}

function summary(row: Row, userId: string): DuelSummary {
  const side = sideOf(row, userId)!;
  const s = stateOf(row);
  const ended = s.phase === 'FINISHED';
  return {
    id: row.id, mode: row.mode, phase: s.phase, iAmChallenger: side === 'A',
    foe: playerRef(side === 'A' ? row.opponent : row.challenger),
    createdAt: row.createdAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null,
    deadline: row.deadline?.toISOString() ?? null,
    outcome: outcomeOf(s, side), reason: s.reason,
    reward: side === 'A' ? row.rewardChallenger : row.rewardOpponent,
    hp: ended ? { me: Math.max(0, s.hp[side]), foe: Math.max(0, s.hp[E.otherSide(side)]) } : null,
  };
}

// ---------------------------------------------------------------- classement de la semaine et podium

function rankWeek(rows: { challengerId: string; opponentId: string; winnerId: string | null }[]) {
  const tally = new Map<string, { wins: number; losses: number; draws: number }>();
  const get = (id: string) => tally.get(id) ?? (tally.set(id, { wins: 0, losses: 0, draws: 0 }), tally.get(id)!);
  for (const d of rows) {
    if (!d.winnerId) { get(d.challengerId).draws++; get(d.opponentId).draws++; continue; }
    get(d.winnerId).wins++;
    get(d.winnerId === d.challengerId ? d.opponentId : d.challengerId).losses++;
  }
  const list = [...tally.entries()].map(([userId, t]) => ({ userId, ...t }))
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.draws - a.draws);
  let rank = 0;
  return list.map((e, i) => {
    if (i === 0 || e.wins !== list[i - 1].wins || e.losses !== list[i - 1].losses) rank = i + 1;
    return { ...e, rank };
  });
}

/** Verse une fois pour toutes le bonus du podium de la semaine écoulée (au premier passage de la nouvelle semaine). */
async function settleLastWeek() {
  const week = isoWeek(new Date(Date.now() - 7 * 86_400_000));
  if (await prisma.duelPodium.findFirst({ where: { week: week.key } })) return;
  const rows = await prisma.duel.findMany({
    where: { status: 'FINISHED', finishedAt: { gte: week.start, lt: week.end } },
    select: { challengerId: true, opponentId: true, winnerId: true },
  });
  const { podium } = await getDuelRewards();
  const winners = rankWeek(rows).filter((e) => e.wins > 0 && e.rank <= podium.length);
  if (!winners.length) return;
  try {
    await withTransaction(async (tx) => {
      for (const e of winners) {
        const amount = podium[e.rank - 1] ?? 0;
        await tx.duelPodium.create({ data: { week: week.key, userId: e.userId, rank: e.rank, wins: e.wins, amount } });
        if (amount > 0) await tx.user.update({ where: { id: e.userId }, data: { dustBalance: { increment: amount } } });
      }
    });
  } catch (e) {
    // Une autre requête a versé le podium en même temps : rien à faire.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
  }
}

export async function getLobby(userId: string): Promise<DuelLobby> {
  await Promise.all([refreshOpen(), settleLastWeek()]);
  const week = isoWeek();
  const [me, users, mine, weekRows, rewards, rewardedToday, podiumWon, cardsByOwner] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: PLAYER_SELECT }),
    prisma.user.findMany({ where: { status: 'APPROVED', id: { not: userId } }, select: PLAYER_SELECT, orderBy: { username: 'asc' } }),
    prisma.duel.findMany({
      where: { OR: [{ challengerId: userId }, { opponentId: userId }], NOT: { status: 'CANCELLED' } },
      include: INCLUDE, orderBy: { createdAt: 'desc' }, take: 30,
    }),
    prisma.duel.findMany({
      where: { status: 'FINISHED', finishedAt: { gte: week.start, lt: week.end } },
      select: { challengerId: true, opponentId: true, winnerId: true },
    }),
    getDuelRewards(),
    prisma.duel.count({
      where: {
        status: 'FINISHED', finishedAt: { gte: parisDayStart() },
        OR: [{ challengerId: userId, rewardChallenger: { gt: 0 } }, { opponentId: userId, rewardOpponent: { gt: 0 } }],
      },
    }),
    prisma.duelPodium.findFirst({ where: { userId, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, orderBy: { createdAt: 'desc' } }),
    prisma.userCard.findMany({ where: { isDusted: false }, distinct: ['ownerId', 'cardId'], select: { ownerId: true, card: { select: { type: true } } } }),
  ]);
  const openDuels = await prisma.duel.findMany({ where: { status: { in: OPEN } }, select: { challengerId: true, opponentId: true, status: true } });

  const typesByOwner = new Map<string, Set<string>>();
  for (const r of cardsByOwner) typesByOwner.set(r.ownerId, (typesByOwner.get(r.ownerId) ?? new Set()).add(r.card.type));
  const missingFor = (id: string) => E.ROLES.filter((role) => !E.ROLE_TYPES[role].some((t) => typesByOwner.get(id)?.has(t)));
  const involves = (d: { challengerId: string; opponentId: string }, u: string) => d.challengerId === u || d.opponentId === u;

  const players = users.map((u) => ({
    ...playerRef(u),
    busy: openDuels.some((d) => d.status !== 'PENDING' && involves(d, u.id)),
    canDeck: missingFor(u.id).length === 0,
    pendingWithMe: openDuels.some((d) => d.status === 'PENDING' && involves(d, u.id) && involves(d, userId)),
  }));
  const summaries = mine.map((r) => summary(r, userId));
  const refs = new Map<string, PlayerRef>([[me.id, playerRef(me)], ...users.map((u) => [u.id, playerRef(u)] as [string, PlayerRef])]);
  const ranking: WeekRankingEntry[] = rankWeek(weekRows)
    .filter((e) => refs.has(e.userId))
    .map((e) => ({ player: refs.get(e.userId)!, wins: e.wins, losses: e.losses, draws: e.draws, rank: e.rank }));

  return {
    me: playerRef(me),
    players,
    incoming: summaries.filter((d) => d.phase === 'PENDING' && !d.iAmChallenger),
    outgoing: summaries.filter((d) => d.phase === 'PENDING' && d.iAmChallenger),
    active: summaries.filter((d) => d.phase === 'DRAFTING' || d.phase === 'COMBAT'),
    history: summaries.filter((d) => d.phase === 'FINISHED').slice(0, 10),
    week: { key: week.key, ranking },
    rewards, rewardedToday,
    canDeck: missingFor(userId).length === 0,
    deckMissing: missingFor(userId),
    podiumWon: podiumWon ? { week: podiumWon.week, rank: podiumWon.rank, amount: podiumWon.amount } : null,
  };
}

/** Invitations reçues en attente (bandeau global). */
export async function getIncoming(userId: string): Promise<DuelSummary[]> {
  const rows = await refreshOpen([userId]);
  return rows.filter((r) => r.status === 'PENDING' && r.opponentId === userId).map((r) => summary(r, userId));
}
