// Easter eggs : des gestes cachés dans l'app qui offrent des cartes secrètes (jamais en booster).
import { createHash } from 'crypto';
import { Rarity } from '@prisma/client';
import { prisma } from './db';
import { DEFAULT_DUST_VALUES, Tx, getConfig, mintCard, withTransaction } from './game';
import { CLIENT_EGG_TRIGGERS, EggTrigger } from './game-constants';
import { parisHour } from './paris-time';
import { recordFamilyCompletions } from './social';

/** « Saint-Jean ! » → « saintjean » : accents, casse et ponctuation ne comptent pas. */
export function normalizeSecret(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function hashSecret(s: string): string {
  return createHash('sha256').update(normalizeSecret(s)).digest('hex');
}

export interface GrantedEgg {
  eggId: string;
  cardId: string;
  rarity: Rarity;
  instanceId: string;
  mintNumber: number | null;
  maxMint: number | null;
}

/** Offre les cartes des easter eggs donnés, une seule fois par joueur. Un stock épuisé n'offre rien. */
export async function grantEggs(tx: Tx, userId: string, eggIds: string[]): Promise<GrantedEgg[]> {
  if (!eggIds.length) return [];
  const eggs = await tx.easterEgg.findMany({ where: { id: { in: eggIds }, active: true } });
  const dustValues = await getConfig<Record<Rarity, number>>('DUST_VALUES', DEFAULT_DUST_VALUES, tx);
  const granted: GrantedEgg[] = [];
  for (const egg of eggs) {
    const already = await tx.easterEggFind.findUnique({ where: { eggId_userId: { eggId: egg.id, userId } } });
    if (already) continue;
    const minted = await mintCard(tx, { cardId: egg.cardId, rarity: egg.rarity, ownerId: userId, dustValue: dustValues?.[egg.rarity] ?? 0 });
    if (!minted) continue;
    await tx.easterEggFind.create({ data: { eggId: egg.id, userId } });
    // Le fil annonce la trouvaille sans dire laquelle : la cachette reste secrète.
    await tx.activity.create({ data: { type: 'EGG', userId } });
    granted.push({
      eggId: egg.id, cardId: egg.cardId, rarity: egg.rarity,
      instanceId: minted.userCard.instanceId, mintNumber: minted.mintNumber, maxMint: minted.maxMint,
    });
  }
  if (granted.length) await recordFamilyCompletions(tx, userId, granted.map((g) => g.cardId));
  return granted;
}

/** Le joueur possède-t-il chaque carte de l'album, peu importe la rareté ? Les cartes secrètes ne comptent pas. */
export async function hasFullAlbum(userId: string, db: Tx = prisma): Promise<boolean> {
  const [total, missing] = await Promise.all([
    db.card.count({ where: { secret: false } }),
    db.card.count({ where: { secret: false, instances: { none: { ownerId: userId, isDusted: false } } } }),
  ]);
  return total > 0 && missing === 0;
}

/** Easter eggs actifs pour un déclencheur, pas encore trouvés par ce joueur. */
export async function eggsFor(userId: string, trigger: EggTrigger, code?: string, db: Tx = prisma): Promise<string[]> {
  const eggs = await db.easterEgg.findMany({
    where: {
      active: true, trigger,
      ...(trigger === 'code' ? { secretHash: hashSecret(code ?? '') } : {}),
      finds: { none: { userId } },
    },
    select: { id: true },
  });
  return eggs.map((e) => e.id);
}

/** Signalement d'un geste par le navigateur. Les conditions vérifiables le sont ici, pas côté client. */
export async function claimFromClient(userId: string, trigger: string, code?: string): Promise<GrantedEgg[]> {
  if (!CLIENT_EGG_TRIGGERS.includes(trigger as EggTrigger)) return [];
  if (trigger === 'code' && (!code || normalizeSecret(code).length < 3)) return [];
  if (trigger === 'night' && parisHour() !== 3) return [];
  const ids = await eggsFor(userId, trigger as EggTrigger, code);
  if (!ids.length) return [];
  if (trigger === 'album' && !(await hasFullAlbum(userId))) return [];
  return withTransaction((tx) => grantEggs(tx, userId, ids));
}
