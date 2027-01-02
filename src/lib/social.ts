// Volet social côté serveur : fil d'activité, classement, profils, et l'anti-spoil qui va avec.
import { getServerSession } from 'next-auth';
import { Rarity } from '@prisma/client';
import { authOptions } from './auth';
import { prisma } from './db';
import { HIT_RARITIES, Tx } from './game';
import { RARITY_ORDER } from './game-constants';
import type {
  CardView, CollectionGroup, FamilyProgress, FeedEvent, LeaderboardEntry, PlayerProfile, PlayerRef, PlayerStats, ShowcaseItem,
} from './social-types';
import { SHOWCASE_SIZE } from './social-types';

type Db = Tx | typeof prisma;

/** Points de prestige par exemplaire, en plus de la note de la carte (même barème que l'admin). */
export const PRESTIGE_BONUS: Record<Rarity, number> = { COMMUNE: 5, RARE: 25, ULTRA_RARE: 100, SHINY: 250, GOLD: 500 };

export const PLAYER_SELECT = { id: true, username: true, name: true, image: true, avatarUrl: true } as const;

export function playerRef(u: { id: string; username: string; name: string | null; image: string | null; avatarUrl: string | null }): PlayerRef {
  return { id: u.id, name: u.username || u.name || 'Joueur', image: u.image || u.avatarUrl || null };
}

/** Joueur connecté et approuvé, sinon null (les routes répondent alors 401/403). */
export async function currentPlayer(): Promise<{ id: string } | { error: string; status: number }> {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id) return { error: 'Non authentifié', status: 401 };
  const user = await prisma.user.findUnique({ where: { id }, select: { status: true } });
  if (user?.status !== 'APPROVED') return { error: 'Compte non approuvé', status: 403 };
  return { id };
}

export async function ownedCardIds(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db.userCard.findMany({ where: { ownerId: userId, isDusted: false }, distinct: ['cardId'], select: { cardId: true } });
  return new Set(rows.map((r) => r.cardId));
}

/**
 * Prépare l'affichage de cartes pour un joueur : contenu complet s'il possède la carte
 * (ou si `reveal` est demandé), sinon seulement l'identifiant, le type et la famille.
 */
export async function cardViewer(viewerId: string, cardIds: (string | null)[]) {
  const ids = [...new Set(cardIds.filter((id): id is string => !!id))];
  const [cards, variants, owned] = await Promise.all([
    ids.length ? prisma.card.findMany({ where: { id: { in: ids } } }) : [],
    ids.length ? prisma.cardScarcity.findMany({ where: { cardId: { in: ids }, illustrationUrl: { not: null } }, select: { cardId: true, rarity: true, illustrationUrl: true } }) : [],
    ownedCardIds(prisma, viewerId),
  ]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const variantUrl = new Map(variants.map((v) => [`${v.cardId}-${v.rarity}`, v.illustrationUrl as string]));
  return {
    owned,
    view(cardId: string | null, rarity: Rarity | null, reveal = false): CardView | null {
      const c = cardId ? byId.get(cardId) : undefined;
      if (!c) return null;
      if (!reveal && !owned.has(c.id)) return { locked: true, id: c.id, type: c.type, family: c.family };
      return {
        locked: false, id: c.id, name: c.name, title: c.title, type: c.type, overallScore: c.overallScore,
        illustrationUrl: (rarity && variantUrl.get(`${c.id}-${rarity}`)) || c.illustrationUrl || undefined,
        iconUrl: c.iconUrl || undefined, actionDescription: c.actionDescription, actionValue: c.actionValue,
        loreAlbum: c.loreAlbum, family: c.family,
      };
    },
  };
}

// ---------------------------------------------------------------- fil d'activité

/** Familles que `userId` vient de compléter grâce à `cardIds` : un événement par famille, une seule fois. */
export async function recordFamilyCompletions(tx: Tx, userId: string, cardIds: string[]) {
  if (!cardIds.length) return;
  const touched = await tx.card.findMany({ where: { id: { in: cardIds }, family: { not: null } }, distinct: ['family'], select: { family: true } });
  for (const { family } of touched) {
    if (!family) continue;
    const already = await tx.activity.findFirst({ where: { userId, type: 'FAMILY_COMPLETE', family }, select: { id: true } });
    if (already) continue;
    const familyCards = await tx.card.findMany({ where: { family, secret: false }, select: { id: true } });
    if (familyCards.length < 2) continue; // une « famille » d'une seule carte n'a rien d'un exploit
    const owned = await tx.userCard.findMany({
      where: { ownerId: userId, isDusted: false, cardId: { in: familyCards.map((c) => c.id) } },
      distinct: ['cardId'], select: { cardId: true },
    });
    if (owned.length === familyCards.length) await tx.activity.create({ data: { type: 'FAMILY_COMPLETE', userId, family } });
  }
}

/** Beaux tirages et fabrications : seules les Ultra Rare et plus font parler d'elles. */
export function isFeedWorthy(rarity: Rarity) {
  return HIT_RARITIES.includes(rarity);
}

export async function getFeed(viewerId: string, opts: { userId?: string; before?: Date; limit?: number } = {}): Promise<FeedEvent[]> {
  const rows = await prisma.activity.findMany({
    where: {
      user: { status: 'APPROVED' },
      ...(opts.userId ? { OR: [{ userId: opts.userId }, { otherUserId: opts.userId }] } : {}),
      ...(opts.before ? { createdAt: { lt: opts.before } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(opts.limit ?? 30, 50),
    include: { user: { select: PLAYER_SELECT }, otherUser: { select: PLAYER_SELECT } },
  });
  const viewer = await cardViewer(viewerId, rows.flatMap((r) => [r.cardId, r.otherCardId]));
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    createdAt: r.createdAt.toISOString(),
    user: playerRef(r.user),
    otherUser: r.otherUser ? playerRef(r.otherUser) : null,
    card: viewer.view(r.cardId, r.rarity),
    rarity: r.rarity,
    mintNumber: r.mintNumber,
    maxMint: r.maxMint,
    otherCard: viewer.view(r.otherCardId, r.otherRarity),
    otherRarity: r.otherRarity,
    family: r.family,
    detail: r.detail,
  }));
}

// ---------------------------------------------------------------- classement

const emptyByRarity = () => Object.fromEntries(RARITY_ORDER.map((r) => [r, 0])) as Record<Rarity, number>;

const byCollection = (a: PlayerStats, b: PlayerStats) =>
  b.distinctCards - a.distinctCards || b.byRarity.GOLD - a.byRarity.GOLD || b.byRarity.SHINY - a.byRarity.SHINY
  || b.byRarity.ULTRA_RARE - a.byRarity.ULTRA_RARE || b.variants - a.variants;
const byPrestige = (a: PlayerStats, b: PlayerStats) => b.prestige - a.prestige || byCollection(a, b);

/** Rang « olympique » : les ex æquo partagent la même place. */
function assignRanks(list: LeaderboardEntry[], cmp: (a: PlayerStats, b: PlayerStats) => number, key: 'collectionRank' | 'prestigeRank') {
  const sorted = [...list].sort((a, b) => cmp(a, b) || a.player.name.localeCompare(b.player.name, 'fr'));
  sorted.forEach((e, i) => { e[key] = i > 0 && cmp(sorted[i - 1], e) === 0 ? sorted[i - 1][key] : i + 1; });
}

export async function getLeaderboard(): Promise<{ players: LeaderboardEntry[]; totalInGame: number }> {
  const [users, groups, cards] = await Promise.all([
    prisma.user.findMany({ where: { status: 'APPROVED' }, select: PLAYER_SELECT }),
    prisma.userCard.groupBy({ by: ['ownerId', 'cardId', 'pulledRarity'], where: { isDusted: false }, _count: { _all: true } }),
    prisma.card.findMany({ select: { id: true, overallScore: true, secret: true } }),
  ]);
  const score = new Map(cards.map((c) => [c.id, c.overallScore]));
  const secret = new Set(cards.filter((c) => c.secret).map((c) => c.id));
  const players: LeaderboardEntry[] = users.map((u) => {
    const mine = groups.filter((g) => g.ownerId === u.id);
    const byRarity = emptyByRarity();
    let prestige = 0;
    for (const g of mine) {
      byRarity[g.pulledRarity] += g._count._all;
      prestige += g._count._all * ((score.get(g.cardId) ?? 0) + PRESTIGE_BONUS[g.pulledRarity]);
    }
    return {
      player: playerRef(u),
      distinctCards: new Set(mine.filter((g) => !secret.has(g.cardId)).map((g) => g.cardId)).size,
      variants: mine.length,
      totalCopies: mine.reduce((s, g) => s + g._count._all, 0),
      byRarity, prestige, collectionRank: 0, prestigeRank: 0,
    };
  });
  assignRanks(players, byCollection, 'collectionRank');
  assignRanks(players, byPrestige, 'prestigeRank');
  players.sort((a, b) => a.collectionRank - b.collectionRank);
  return { players, totalInGame: cards.length - secret.size };
}

// ---------------------------------------------------------------- profil

export async function getProfile(viewerId: string, userId: string): Promise<PlayerProfile | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { ...PLAYER_SELECT, status: true, createdAt: true, approvedAt: true, showcase: true } });
  if (!user || user.status !== 'APPROVED') return null;

  const [instances, board, familyCards] = await Promise.all([
    prisma.userCard.findMany({
      where: { ownerId: userId, isDusted: false },
      select: { instanceId: true, cardId: true, pulledRarity: true, mintNumber: true, maxMint: true, card: { select: { secret: true } } },
      orderBy: [{ cardId: 'asc' }, { mintNumber: 'asc' }],
    }),
    getLeaderboard(),
    prisma.card.findMany({ where: { family: { not: null }, secret: false }, select: { id: true, family: true } }),
  ]);
  const entry = board.players.find((p) => p.player.id === userId);
  if (!entry) return null;
  const isMe = viewerId === userId;
  const viewer = await cardViewer(viewerId, instances.map((i) => i.cardId));
  const show = (cardId: string, rarity: Rarity) => viewer.view(cardId, rarity, isMe) as CardView;

  const groups = new Map<string, CollectionGroup>();
  for (const i of instances) {
    const key = `${i.cardId}-${i.pulledRarity}`;
    if (!groups.has(key)) groups.set(key, { cardId: i.cardId, rarity: i.pulledRarity, card: show(i.cardId, i.pulledRarity), tradable: !i.card.secret, copies: [] });
    groups.get(key)!.copies.push({ instanceId: i.instanceId, mintNumber: i.mintNumber, maxMint: i.maxMint });
  }
  const collection = [...groups.values()].sort((a, b) =>
    RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || a.cardId.localeCompare(b.cardId));

  // La vitrine ne garde que les exemplaires encore possédés (une carte échangée ou recyclée en sort d'elle-même).
  const byInstance = new Map(instances.map((i) => [i.instanceId, i]));
  const showcase: ShowcaseItem[] = user.showcase.map((id) => byInstance.get(id)).filter((i) => !!i).slice(0, SHOWCASE_SIZE)
    .map((i) => ({ instanceId: i.instanceId, rarity: i.pulledRarity, mintNumber: i.mintNumber, maxMint: i.maxMint, card: show(i.cardId, i.pulledRarity) }));

  const ownedIds = new Set(instances.map((i) => i.cardId));
  const familyMap = new Map<string, FamilyProgress>();
  for (const c of familyCards) {
    const f = familyMap.get(c.family!) ?? { family: c.family!, owned: 0, total: 0 };
    f.total++; if (ownedIds.has(c.id)) f.owned++;
    familyMap.set(c.family!, f);
  }

  const { player, ...stats } = entry;
  return {
    player, isMe, stats, showcase, collection,
    joinedAt: (user.approvedAt ?? user.createdAt).toISOString(),
    totalInGame: board.totalInGame,
    playerCount: board.players.length,
    families: [...familyMap.values()].sort((a, b) => b.owned / b.total - a.owned / a.total || a.family.localeCompare(b.family, 'fr')),
  };
}
