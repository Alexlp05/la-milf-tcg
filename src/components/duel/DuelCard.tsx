'use client';
// Carte vue en duel : ce qui compte pour jouer (note, rareté, rôle, famille), et le reste seulement si on la connaît.
import { CardBackArt } from '@/components/brand/Brand';
import { RarityChip, TYPE_LABELS } from '@/components/social/SocialUI';
import { Icon, type IconName } from '@/components/ui/Icon';
import { RARITY_LABELS } from '@/lib/game-constants';
import { RARITY_POWER, jokerDamage, type Role } from '@/lib/duel-engine';
import type { DuelCardView, DraftHint } from '@/lib/duel-types';
import styles from './duel.module.css';

/** Ce que la carte apporte dans son rôle (mêmes formules que le moteur). */
export function roleGain(card: DuelCardView, role: Role): string {
  switch (role) {
    case 'PERSO': return `${card.score + RARITY_POWER[card.rarity]} ATT`;
    case 'OBJET': return `+${Math.floor(card.score / 2)} ATT`;
    case 'LIEU': return `+${Math.round(card.score / 5) + Math.round(RARITY_POWER[card.rarity] / 2)} DEF`;
    case 'JOKER': return `${jokerDamage(card)} dégâts`;
  }
}

/** Icône dessinée de chaque rôle du draft. */
export const ROLE_ICONS: Record<Role, IconName> = { PERSO: 'profile', OBJET: 'bag', LIEU: 'pin', JOKER: 'burst' };

const HINT_ICONS: Record<DraftHint['kind'], IconName> = { FAMILY: 'folder', COMBO: 'plus', WEAKNESS: 'ban', COUNTER: 'target' };

export function DuelCard({
  card, role, size = 'md', selected, dimmed, onClick, disabled, flip,
}: {
  card: DuelCardView; role?: Role; size?: 'md' | 'sm' | 'xs';
  selected?: boolean; dimmed?: boolean; onClick?: () => void; disabled?: boolean; flip?: boolean;
}) {
  const cls = [
    styles.dcard, styles[`dcard_${size}`], styles[`rar_${card.rarity}`],
    selected ? styles.dcardSelected : '', dimmed ? styles.dcardDimmed : '', flip ? styles.dcardFlip : '',
  ].filter(Boolean).join(' ');
  const label = `${card.locked ? 'Carte mystère' : card.name}, ${TYPE_LABELS[card.type]} ${RARITY_LABELS[card.rarity]}, note ${card.score}`;
  const body = (
    <>
      <span className={styles.dcardArt}>
        {!card.locked && card.illustrationUrl ? <img src={card.illustrationUrl} alt="" loading="lazy" /> : <CardBackArt bare />}
        <span className={styles.dcardScore}>{card.score}</span>
        {card.locked && <span className={styles.dcardMystery}>?</span>}
      </span>
      <span className={styles.dcardBody}>
        <span className={styles.dcardName}>{card.locked ? 'Carte mystère' : card.name}</span>
        {size !== 'xs' && (
          <span className={styles.dcardMeta}>
            <RarityChip rarity={card.rarity} />
            {card.family && <span className={styles.dcardFamily}>{card.family}</span>}
          </span>
        )}
        {role && size === 'md' && <span className={styles.dcardGain}>{roleGain(card, role)}{role === 'PERSO' && card.action > 0 && <small> · action +{card.action}</small>}</span>}
        {size === 'md' && card.hints?.map((h, i) => (
          <span key={i} className={`${styles.hint} ${styles[`hint_${h.kind}`]}`}><Icon name={HINT_ICONS[h.kind]} size={14} />{h.label}</span>
        ))}
      </span>
    </>
  );
  if (!onClick) return <div className={cls} aria-label={label}>{body}</div>;
  return (
    <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-pressed={selected} aria-label={label}>
      {body}
    </button>
  );
}

/** Emplacement vide d'une équipe (rôle pas encore choisi). */
export function EmptySlot({ role, size = 'sm' }: { role: Role; size?: 'sm' | 'xs' }) {
  return (
    <div className={`${styles.dcard} ${styles[`dcard_${size}`]} ${styles.slotEmpty}`}>
      <Icon name={ROLE_ICONS[role]} size={size === 'xs' ? 26 : 40} />
    </div>
  );
}
