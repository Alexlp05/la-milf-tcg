'use client';

import React from 'react';
import { CardBackArt } from '@/components/brand/Brand';
import { RARITY_LABELS } from '@/lib/game-constants';
import styles from './CardFrame.module.css';

export type CardRarity = 'COMMUNE' | 'RARE' | 'ULTRA_RARE' | 'SHINY' | 'GOLD';
export type CardType = 'PERSONNAGE' | 'SOUVENIR' | 'LIEU' | 'OBJET' | 'REFERENCE';
/** NONE : pas encore révélée · A/B/C : étapes de la révélation (booster) · DONE : carte déjà révélée, affichée sans effet. */
export type RevealPhase = 'NONE' | 'A' | 'B' | 'C' | 'DONE';
export type CardSize = 'small' | 'normal' | 'large';

export interface CardData {
  id: string;
  name: string;
  title: string;
  type: CardType;
  overallScore: number;
  illustrationUrl?: string;
  iconUrl?: string;
  actionDescription: string;
  actionValue: number;
  loreAlbum?: string;
}

export interface CardFrameProps {
  card: CardData;
  rarity: CardRarity;
  mintNumber?: number;
  maxMint?: number;
  isFlipped?: boolean;
  revealPhase?: RevealPhase;
  size?: CardSize;
  onClick?: () => void;
}

/*
 * La carte est une fiche signalétique de commissariat (DA « Le Casier »), dessinée à 280×392 px
 * puis mise à l'échelle pour les tailles small et large.
 * Raretés : Commune mate · Rare néon bleu et reflet argenté sur le cadre · Ultra rare cadre sombre
 * et tube néon violet, l'image vit · Shiny tranche de chrome irisé et prisme à facettes · Gold feuille d'or gravée.
 * À partir de l'Ultra rare, l'illustration occupe toute la carte et la fiche se pose par-dessus.
 */

const TYPE_LABELS: Record<CardType, string> = {
  PERSONNAGE: 'Personnage', SOUVENIR: 'Souvenir', LIEU: 'Lieu', OBJET: 'Objet', REFERENCE: 'Référence',
};

const RARITY_CLASS: Record<CardRarity, string> = {
  COMMUNE: styles.rCommune, RARE: styles.rRare, ULTRA_RARE: styles.rUltra, SHINY: styles.rShiny, GOLD: styles.rGold,
};

const FULL_ART: CardRarity[] = ['ULTRA_RARE', 'SHINY', 'GOLD'];

function sizeClass(size: CardSize): string {
  switch (size) {
    case 'small': return styles.cardSmall;
    case 'large': return styles.cardLarge;
    default: return '';
  }
}

/** Taille du nom sur la plaque, pour que les noms longs tiennent sans être coupés. */
function nameClass(name: string): string {
  if (name.length <= 9) return '';
  if (name.length <= 12) return styles.nameMd;
  if (name.length <= 16) return styles.nameSm;
  return styles.nameXs;
}

/** Décalage de l'animation au repos, stable pour une carte : deux cartes voisines ne bougent pas en même temps. */
function idleDelay(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 7000;
  return `${-h / 1000}s`;
}

function CardBack({ bare = false }: { bare?: boolean }) {
  return (
    <div className={styles.cardBack}>
      <CardBackArt className={styles.cardBackArt} bare={bare} />
    </div>
  );
}

/**
 * Carte pas encore obtenue : uniquement le dos. Ne reçoit aucune donnée de carte,
 * donc rien à espionner dans la page (contrairement à CardFrame non retournée, qui garde sa face cachée en mémoire).
 */
export function LockedCardFrame({ size = 'normal', bare = false }: { size?: CardSize; bare?: boolean }) {
  return (
    <div className={[styles.cardWrapper, sizeClass(size)].filter(Boolean).join(' ')}>
      <div className={styles.scaler}>
        <div className={styles.cardInner}>
          <CardBack bare={bare} />
        </div>
      </div>
    </div>
  );
}

/** Silhouette de la photo d'identité, quand l'illustration n'est pas encore là. */
function MugshotPlaceholder() {
  return (
    <div className={styles.placeholder}>
      <svg viewBox="0 0 70 80" aria-hidden="true" focusable="false">
        <circle cx="35" cy="26" r="17" />
        <path d="M4 80c0-20 14-32 31-32s31 12 31 32Z" />
      </svg>
      <span>Photo en attente</span>
    </div>
  );
}

/**
 * Emplacement vide de l'album : le cadre et les effets de la rareté, mais un dossier caviardé.
 * Comme LockedCardFrame, ne reçoit ni nom, ni illustration, ni texte : rien à espionner dans la page.
 */
export function MaskedCardFrame({ rarity, type, size = 'normal' }: { rarity: CardRarity; type: CardType; size?: CardSize }) {
  const fullArt = FULL_ART.includes(rarity);
  return (
    <div
      className={[styles.cardWrapper, RARITY_CLASS[rarity] ?? styles.rCommune, sizeClass(size), styles.cardFlipped, styles.masked].filter(Boolean).join(' ')}
      role="img"
      aria-label={`Carte manquante, ${RARITY_LABELS[rarity]}`}
    >
      <div className={styles.scaler}>
        <div className={styles.cardInner}>
          <div className={styles.cardFront}>
            <div className={styles.tilt}>
              {rarity === 'SHINY' && <><i className={`${styles.ring} ${styles.ringBlur}`} /><i className={styles.ring} /></>}
              <div className={`${styles.tcg} ${fullArt ? styles.fullArt : ''}`}>
                <div className={styles.artbox}>
                  <div className={styles.maskArt}>
                    <svg viewBox="0 0 70 80" aria-hidden="true" focusable="false">
                      {type === 'PERSONNAGE' && <><circle cx="35" cy="26" r="17" /><path d="M4 80c0-20 14-32 31-32s31 12 31 32Z" /></>}
                      <text x="35" y={type === 'PERSONNAGE' ? 35 : 62} fontSize={type === 'PERSONNAGE' ? 26 : 64} textAnchor="middle">?</text>
                    </svg>
                  </div>
                  <div className={styles.artFoil} />
                  {rarity === 'SHINY' && <div className={`${styles.sticker} ${styles.stickerShiny}`}>SHINY</div>}
                  {rarity === 'GOLD' && <div className={`${styles.sticker} ${styles.stickerGold}`}>OR</div>}
                </div>
                <div className={styles.placard}><b>???</b><span>Identité inconnue</span></div>
                <div className={styles.file}>
                  <small>FAITS REPROCHÉS</small>
                  <div className={styles.redacted}><s /><s /><s /></div>
                </div>
                <div className={styles.foot}>
                  <span>{TYPE_LABELS[type] ?? type}</span>
                  <span className={styles.chip}>{RARITY_LABELS[rarity]}</span>
                </div>
              </div>
              <div className={styles.foil} />
              <div className={styles.glare} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CardFrame({
  card,
  rarity,
  mintNumber,
  maxMint,
  isFlipped = false,
  revealPhase = 'NONE',
  size = 'normal',
  onClick,
}: CardFrameProps) {
  const [spinning, setSpinning] = React.useState(false);
  // Lien d'image mort (URL signée expirée…) : on retombe sur le portrait « en attente ».
  const [brokenSrc, setBrokenSrc] = React.useState<string | null>(null);
  const artSrc = card.illustrationUrl && card.illustrationUrl !== brokenSrc ? card.illustrationUrl : null;
  const isHolo = FULL_ART.includes(rarity);
  const fullArt = isHolo;
  const interactive = size !== 'small';

  React.useEffect(() => {
    if (isFlipped && isHolo && revealPhase !== 'DONE') {
      setSpinning(true);
      const t = setTimeout(() => setSpinning(false), 1400);
      return () => clearTimeout(t);
    }
  }, [isFlipped, isHolo, revealPhase]);

  // Inclinaison au pointeur (souris, ou doigt qui glisse) : variables CSS posées directement, sans re-rendu.
  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !isFlipped) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.classList.add(styles.live);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    el.style.setProperty('--ry', `${((x - 0.5) * 26).toFixed(1)}deg`);
    el.style.setProperty('--rx', `${((0.5 - y) * 22).toFixed(1)}deg`);
  };
  const handleLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.classList.remove(styles.live);
    for (const p of ['--mx', '--my', '--rx', '--ry']) el.style.removeProperty(p);
  };

  const revealClass = { NONE: '', A: styles.revealA, B: styles.revealB, C: styles.revealC, DONE: '' }[revealPhase];

  const wrapperClasses = [
    styles.cardWrapper,
    RARITY_CLASS[rarity] ?? styles.rCommune,
    sizeClass(size),
    isFlipped ? styles.cardFlipped : '',
    spinning ? styles.spinning : '',
    interactive ? styles.interactive : '',
    revealPhase !== 'DONE' ? styles.grab : '',
  ].filter(Boolean).join(' ');

  const num = card.id.match(/(\d+)\s*$/)?.[1];
  const subtitle = [num ? `N°${num.padStart(3, '0')}` : null, card.title].filter(Boolean).join(' · ');
  const mint = isHolo && mintNumber && maxMint ? ` ${String(mintNumber).padStart(2, '0')}/${String(maxMint).padStart(2, '0')}` : '';

  return (
    <div
      className={wrapperClasses}
      onClick={onClick}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onPointerCancel={handleLeave}
      style={{ ['--d' as string]: idleDelay(card.id + rarity) }}
    >
      <div className={styles.scaler}>
        <div className={styles.cardInner}>
          <CardBack />

          <div className={[styles.cardFront, revealClass].filter(Boolean).join(' ')}>
            <div className={styles.tilt}>
              {rarity === 'SHINY' && <><i className={`${styles.ring} ${styles.ringBlur}`} /><i className={styles.ring} /></>}
              <div className={`${styles.tcg} ${fullArt ? styles.fullArt : ''}`}>
                <div className={styles.artbox}>
                  {artSrc
                    ? <img src={artSrc} alt={card.name} className={styles.artImg} draggable={false} decoding="async" onError={() => setBrokenSrc(artSrc)} />
                    : <MugshotPlaceholder />}
                  <div className={styles.ruler} aria-hidden="true">
                    <span style={{ top: 4 }}>1m90</span><span style={{ top: 58 }}>1m80</span><span style={{ top: 112 }}>1m70</span>
                  </div>
                  <div className={styles.artFoil} />
                  {rarity === 'SHINY' && <div className={`${styles.sticker} ${styles.stickerShiny}`}>SHINY</div>}
                  {rarity === 'GOLD' && <div className={`${styles.sticker} ${styles.stickerGold}`}>OR</div>}
                  <div className={styles.danger}>DANGEROSITÉ<b>{card.overallScore}</b></div>
                </div>

                <div className={styles.placard}>
                  <b className={nameClass(card.name)}>{card.name}</b>
                  <span>{subtitle}</span>
                </div>

                <div className={styles.file}>
                  <small>FAITS REPROCHÉS</small>
                  <p className={styles.fileText}>{card.actionDescription} <b>{card.actionValue}</b></p>
                  {card.loreAlbum && <i>{card.loreAlbum}</i>}
                </div>

                <div className={styles.foot}>
                  <span>{TYPE_LABELS[card.type] ?? card.type}</span>
                  <span className={styles.chip}>{RARITY_LABELS[rarity]}{mint}</span>
                </div>
              </div>
              <div className={styles.foil} />
              <div className={styles.glit} />
              <div className={styles.glare} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
