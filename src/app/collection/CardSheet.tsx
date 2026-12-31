'use client';
// Fiche d'une carte en grand : ses versions en onglets, son histoire, ses duels, et ce qu'on peut en faire (fabriquer, recycler).
import { useEffect } from 'react';
import CardFrame, { CardRarity, MaskedCardFrame } from '@/components/card/CardFrame';
import { Icon } from '@/components/ui/Icon';
import { albumOf } from '@/lib/albums';
import { RARITY_LABELS } from '@/lib/game-constants';
import { bestOf, type CardPreview, type CollectionItem, type CraftCosts, type DuelInfo, type Entry } from './types';
import styles from './collection.module.css';

const effectLabel = (effect: DuelInfo['duos'][number]['effect'], value: number) =>
  effect === 'CRIT' ? '1er coup critique' : `+${value} ${effect === 'HEAL' ? 'PV' : effect}`;

/** « En duel » : avec qui la carte marche, et ce qu'elle craint. Une carte jamais obtenue reste « ??? ». */
function DuelBlock({ entry, duel }: { entry: Entry; duel?: DuelInfo }) {
  const clan = entry.type === 'PERSONNAGE' ? albumOf(entry.family)?.fears : undefined;
  if (!clan && !duel?.duos.length && !duel?.fears.length && !duel?.fearedBy.length) return null;
  const row = (kind: 'good' | 'bad', key: string, title: string, name: string | null, value: string) => (
    <li key={key} className={kind === 'good' ? styles.duelGood : styles.duelBad}>
      <span><strong>{title}</strong>{name && <small>{name}</small>}</span><b>{value}</b>
    </li>
  );
  return (
    <section className={styles.duelSection}>
      <h3 className={styles.duelTitle}><Icon name="duel" size={20} /> En duel</h3>
      <ul>
        {duel?.duos.map((d, i) => row('good', `d${i}`, `Avec ${d.card ?? '???'}`, d.name, effectLabel(d.effect, d.value)))}
        {duel?.fearedBy.map((d, i) => row('good', `b${i}`, `Fait peur à ${d.card ?? '???'}`, d.name, `−${d.value} ATT`))}
        {duel?.fears.map((d, i) => row('bad', `f${i}`, `Craint ${d.card ?? '???'}`, d.name, `−${d.value} ATT`))}
        {clan && row('bad', 'clan', `Craint le clan ${clan.family}`, clan.label, '')}
      </ul>
    </section>
  );
}

export default function CardSheet({ entry, rarity, preview, duel, costs, dust, stock, busy, onRarity, onClose, onCraft, onDust }: {
  entry: Entry;
  rarity: CardRarity;
  preview?: CardPreview;
  duel?: DuelInfo;
  costs: CraftCosts;
  dust: number;
  stock: Record<string, number | null>;
  busy: boolean;
  onRarity: (r: CardRarity) => void;
  onClose: () => void;
  onCraft: (cardId: string, rarity: CardRarity) => void;
  onDust: (item: CollectionItem) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const item = entry.versions.find((v) => v.rarity === rarity)?.item;
  const known = bestOf(entry)?.card ?? preview?.card; // contenu connu : carte possédée dans n'importe quelle version, ou admin
  const art = preview?.variants.find((v) => v.rarity === rarity)?.illustrationUrl;
  const cost = costs[rarity];
  const remaining = stock[`${entry.id}-${rarity}`];
  const craftable = cost !== null && cost !== undefined;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} role="dialog" aria-modal="true" aria-label={known?.name ?? 'Carte inconnue'} onClick={(e) => e.stopPropagation()}>
        <button className={styles.closeBtn} onClick={onClose} aria-label="Fermer"><Icon name="close" size={18} /></button>
        <div className={styles.modalCardSide}>
          {item ? <CardFrame key={rarity} card={item.card} rarity={rarity} mintNumber={item.mintNumber ?? undefined} maxMint={item.maxMint ?? undefined} size="large" isFlipped revealPhase="DONE" />
            : preview ? <CardFrame key={rarity} card={{ ...preview.card, illustrationUrl: art ?? undefined }} rarity={rarity} size="large" isFlipped revealPhase="DONE" />
            : <MaskedCardFrame rarity={rarity} type={entry.type} size="large" />}
        </div>
        <div className={styles.modalInfoSide}>
          <p className={styles.infoSubtitle}>N°{entry.number}{entry.family ? ` · ${entry.family}` : ''}</p>
          <h2 className={styles.infoTitle}>{known?.name ?? '???'}</h2>
          {known?.title && <p className={styles.infoSubtitle}>{known.title}</p>}

          <div className={styles.versionTabs} role="group" aria-label="Versions de la carte">
            {entry.versions.map((v) => (
              <button key={v.rarity} className={`${styles.filterBtn} rarity-${v.rarity} ${v.rarity === rarity ? styles.rarityOn : ''}`} onClick={() => onRarity(v.rarity)} aria-pressed={v.rarity === rarity}>
                <span className={`rarity-dot ${v.item ? '' : styles.pipOff}`} /> {RARITY_LABELS[v.rarity]}{v.item && v.item.quantity > 1 ? ` x${v.item.quantity}` : ''}
              </button>
            ))}
          </div>

          {!item && (
            <p className={styles.missingNote}>
              {known && !preview ? 'Tu as cette carte, mais pas dans cette version.' : 'Pas encore dans ta collection.'}
              {remaining === 0 ? ' Tous les exemplaires sont pris : il reste les échanges.' : ' Elle peut sortir d’un booster.'}
            </p>
          )}

          {known && <div className={styles.actionSection}><div className={styles.actionDesc}>{known.actionDescription}</div><div className={styles.actionScore}>{known.actionValue}</div></div>}
          {known && <div className={styles.loreSection}><div className={styles.loreLabel}><Icon name="lore" size={20} /> L’histoire</div><div className={styles.loreText}>{known.loreAlbum}</div></div>}
          {known && <DuelBlock entry={entry} duel={duel} />}

          {item && item.quantity > 1 && (
            <div className={styles.dustAction}>
              <span className={styles.dustInfo}>{item.quantity} exemplaires. Recycles-en un pour {item.dustValue} ✨.</span>
              <button className={styles.dustBtn} onClick={() => onDust(item)} disabled={busy}>Recycler</button>
            </div>
          )}
          <div className={styles.dustAction}>
            <span className={styles.dustInfo}>
              {!craftable ? 'Une Gold ne se fabrique pas : elle se tire ou s’échange.' : remaining === 0 ? 'Version épuisée.' : `Fabriquer cette version coûte ${cost} ✨, tu en as ${dust}.`}
              {remaining ? ` Il en reste ${remaining}.` : ''}
            </span>
            {craftable && remaining !== 0 && <button className={styles.craftBtn} onClick={() => onCraft(entry.id, rarity)} disabled={busy || dust < cost}>Fabriquer</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
