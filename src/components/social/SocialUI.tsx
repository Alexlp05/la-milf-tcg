'use client';
// Briques du volet social : en-tête de page, avatar, pastille de rareté, tuiles et vignettes de cartes.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import CardFrame, { LockedCardFrame, type CardRarity, type CardType } from '@/components/card/CardFrame';
import { CardBackArt, Logo } from '@/components/brand/Brand';
import { Icon } from '@/components/ui/Icon';
import { RARITY_LABELS } from '@/lib/game-constants';
import type { CardView, PlayerRef } from '@/lib/social-types';
import styles from './social.module.css';

export const TYPE_LABELS: Record<CardType, string> = {
  PERSONNAGE: 'Personnage', SOUVENIR: 'Souvenir', LIEU: 'Lieu', OBJET: 'Objet', REFERENCE: 'Référence',
};

export function PageHeader({ title, right, back = '/' }: { title: ReactNode; right?: ReactNode; back?: string }) {
  const router = useRouter();
  return (
    <header className={styles.header}>
      <button className={styles.backBtn} onClick={() => router.push(back)} aria-label="Retour"><Icon name="back" size={22} /></button>
      <h1 className={styles.headerTitle}>{title}</h1>
      {right}
    </header>
  );
}

export function PlayerAvatar({ player, size = 36 }: { player: Pick<PlayerRef, 'name' | 'image'>; size?: number }) {
  return (
    <span className={styles.avatar} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {player.image ? <img src={player.image} alt="" referrerPolicy="no-referrer" /> : player.name.charAt(0).toUpperCase()}
    </span>
  );
}

export function PlayerLink({ player }: { player: PlayerRef }) {
  return <Link href={`/players/${player.id}`}>{player.name}</Link>;
}

export function RarityChip({ rarity }: { rarity: CardRarity }) {
  return <span className={`rarity-chip rarity-${rarity}`}>{RARITY_LABELS[rarity]}</span>;
}

export const mintLabel = (mintNumber?: number | null, maxMint?: number | null) =>
  mintNumber && maxMint ? `#${mintNumber}/${maxMint}` : null;

/** Carte en taille « small » : la vraie carte si on la possède, sinon le dos avec sa rareté et son type. */
export function CardTile({
  card, rarity, mintNumber, maxMint, caption, selected, dimmed, onClick, disabled,
}: {
  card: CardView; rarity: CardRarity; mintNumber?: number | null; maxMint?: number | null;
  caption?: ReactNode; selected?: boolean; dimmed?: boolean; onClick?: () => void; disabled?: boolean;
}) {
  const cls = [styles.tile, selected ? styles.tileSelected : '', dimmed ? styles.tileDimmed : ''].filter(Boolean).join(' ');
  const label = card.locked
    ? `Carte mystère ${RARITY_LABELS[rarity]}, ${TYPE_LABELS[card.type]}`
    : `${card.name}, ${RARITY_LABELS[rarity]}${mintLabel(mintNumber, maxMint) ? ` ${mintLabel(mintNumber, maxMint)}` : ''}`;
  const face = card.locked ? (
    <div className={styles.locked}>
      <LockedCardFrame size="small" bare />
      <div className={styles.lockedInfo}>
        <span className={styles.lockedType}>{TYPE_LABELS[card.type]}</span>
        <RarityChip rarity={rarity} />
      </div>
    </div>
  ) : (
    <CardFrame card={card} rarity={rarity} mintNumber={mintNumber ?? undefined} maxMint={maxMint ?? undefined} size="small" isFlipped revealPhase="DONE" />
  );
  const body = <>{face}{caption && <span className={styles.tileCaption}>{caption}</span>}</>;
  if (!onClick) return <div className={cls} aria-label={label}>{body}</div>;
  return (
    <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={selected}>
      {body}
    </button>
  );
}

/** Mini-vignette pour le fil : l'illustration, ou le dos de carte (bordé aux couleurs de la rareté) si elle n'est pas révélée. */
export function CardThumb({ card, rarity }: { card: CardView | null; rarity: CardRarity | null }) {
  const r = rarity ?? 'COMMUNE';
  const cls = [styles.thumb, styles[`thumb_${r}`], !card || card.locked ? styles.thumbLocked : ''].filter(Boolean).join(' ');
  if (!card || card.locked) return <span className={cls} title={`Carte mystère ${RARITY_LABELS[r]}`}><CardBackArt bare /></span>;
  return (
    <span className={cls} title={`${card.name} — ${RARITY_LABELS[r]}`}>
      {card.illustrationUrl ? <img src={card.illustrationUrl} alt="" loading="lazy" /> : <Logo size={30} />}
    </span>
  );
}

const rtf = typeof Intl !== 'undefined' ? new Intl.RelativeTimeFormat('fr', { numeric: 'auto' }) : null;
export function timeAgo(iso: string): string {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['second', 60], ['minute', 60], ['hour', 24], ['day', 7], ['week', 4.35], ['month', 12], ['year', Infinity]];
  let v = s;
  for (const [unit, size] of steps) {
    if (Math.abs(v) < size) return unit === 'second' ? 'à l’instant' : rtf?.format(Math.round(v), unit) ?? '';
    v /= size;
  }
  return '';
}
