// Propositions du mode draft : quelles cartes chaque joueur voit à chaque étape. Règles pures, sans base de données.
import * as E from './duel-engine';

export interface DraftCard {
  id: string;
  type: E.DuelCardType;
  family: string | null;
  overallScore: number;
  actionValue: number;
  rarities: E.DuelRarity[];
}

const RARITY_WEIGHTS: Record<E.DuelRarity, number> = { COMMUNE: 45, RARE: 30, ULTRA_RARE: 15, SHINY: 7, GOLD: 3 };

type Int = (max: number) => number;

function shuffle<T>(list: T[], int: Int): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function weightedRarity(available: E.DuelRarity[], int: Int): E.DuelRarity {
  const pool: E.DuelRarity[] = available.length ? available : ['COMMUNE'];
  let x = int(pool.reduce((s, r) => s + RARITY_WEIGHTS[r], 0));
  for (const r of pool) {
    if (x < RARITY_WEIGHTS[r]) return r;
    x -= RARITY_WEIGHTS[r];
  }
  return pool[0];
}

export const toDuelCard = (key: string, c: Omit<DraftCard, 'rarities'>, rarity: E.DuelRarity, instanceId?: string): E.DuelCard => ({
  key, cardId: c.id, rarity, type: c.type, family: c.family, score: c.overallScore, action: c.actionValue, ...(instanceId ? { instanceId } : {}),
});

/**
 * Trois propositions par étape et par joueur.
 * - Persos : trois catégories différentes, pour que le choix du clan compte.
 * - Ensuite : chaque perso proposé a au moins un duo possible dans les étapes suivantes.
 */
export function buildDraftOffers(cards: DraftCard[], links: E.LinkRule[], int: Int): Record<E.Side, E.DuelCard[][]> {
  const mates = (id: string) => links.filter((l) => l.kind === 'COMBO' && (l.a === id || l.b === id)).map((l) => (l.a === id ? l.b : l.a));
  const forSide = (side: E.Side): E.DuelCard[][] => {
    const chosen = E.ROLES.map((role) => {
      const candidates = shuffle(cards.filter((c) => E.ROLE_TYPES[role].includes(c.type)), int);
      if (role !== 'PERSO') return candidates.slice(0, E.OFFERS_PER_STEP);
      const families = shuffle([...new Set(candidates.map((c) => c.family))], int);
      const first = families.map((f) => candidates.find((c) => c.family === f)!);
      return [...first, ...candidates.filter((c) => !first.includes(c))].slice(0, E.OFFERS_PER_STEP);
    });
    const kept = new Set<string>(); // cartes placées exprès : on ne les remplace plus
    for (const perso of chosen[0]) {
      const wanted = mates(perso.id);
      const already = chosen.slice(1).flat().find((c) => wanted.includes(c.id));
      if (already) { kept.add(already.id); continue; }
      const mate = shuffle(cards.filter((c) => wanted.includes(c.id) && c.type !== 'PERSONNAGE'), int)[0];
      if (!mate) continue;
      const step = E.ROLES.findIndex((role) => E.ROLE_TYPES[role].includes(mate.type));
      const slot = chosen[step].findIndex((c) => !kept.has(c.id));
      if (slot >= 0) { chosen[step][slot] = mate; kept.add(mate.id); }
    }
    return chosen.map((list, step) => shuffle(list, int).map((c, i) => toDuelCard(`${side}${step}${i}`, c, weightedRarity(c.rarities, int))));
  };
  return { A: forSide('A'), B: forSide('B') };
}
