'use client';
// Fil d'activité de la bande (ou d'un seul joueur avec `userId`).
import { useEffect, useState } from 'react';
import { RARITY_LABELS } from '@/lib/game-constants';
import type { CardView, FeedEvent } from '@/lib/social-types';
import type { CardRarity } from '@/components/card/CardFrame';
import { Icon } from '@/components/ui/Icon';
import { CardThumb, PlayerLink, RarityChip, mintLabel, timeAgo } from './SocialUI';
import styles from './social.module.css';

function CardName({ card, rarity }: { card: CardView | null; rarity: CardRarity | null }) {
  const r = rarity ? RARITY_LABELS[rarity] : '';
  if (!card || card.locked) return <>une carte <strong>{r}</strong> mystère</>;
  return <><strong>{card.name}</strong> en <strong>{r}</strong></>;
}

function EventLine({ e }: { e: FeedEvent }) {
  const mint = mintLabel(e.mintNumber, e.maxMint);
  switch (e.type) {
    case 'PULL':
      return <><PlayerLink player={e.user} /> a tiré <CardName card={e.card} rarity={e.rarity} />{mint && ` ${mint}`} !</>;
    case 'CRAFT':
      return <><PlayerLink player={e.user} /> a fabriqué <CardName card={e.card} rarity={e.rarity} />{mint && ` ${mint}`}</>;
    case 'TRADE':
      return e.otherUser ? (
        e.otherCard
          ? <><PlayerLink player={e.user} /> et <PlayerLink player={e.otherUser} /> ont conclu un échange</>
          : <><PlayerLink player={e.user} /> a offert <CardName card={e.card} rarity={e.rarity} /> à <PlayerLink player={e.otherUser} /></>
      ) : null;
    case 'FAMILY_COMPLETE':
      return <><PlayerLink player={e.user} /> a complété la famille <strong>{e.family}</strong> !</>;
    case 'DUEL':
      if (!e.otherUser) return null;
      if (e.detail === 'NUL') return <><PlayerLink player={e.user} /> et <PlayerLink player={e.otherUser} /> se quittent sur un match nul</>;
      if (e.detail === 'KO') return <><PlayerLink player={e.user} /> a mis <PlayerLink player={e.otherUser} /> K.O. en duel</>;
      if (e.detail === 'FORFAIT') return <><PlayerLink player={e.user} /> gagne par forfait contre <PlayerLink player={e.otherUser} /></>;
      return <><PlayerLink player={e.user} /> a battu <PlayerLink player={e.otherUser} /> en duel{e.detail && ` (${e.detail.replace('-', ' PV à ')} PV)`}</>;
    case 'EGG':
      return <><PlayerLink player={e.user} /> a déniché un easter egg caché… et une carte secrète</>;
  }
}

async function fetchFeed(userId?: string, before?: string): Promise<FeedEvent[]> {
  const qs = new URLSearchParams();
  if (userId) qs.set('user', userId);
  if (before) qs.set('before', before);
  const r = await fetch(`/api/feed?${qs}`);
  if (!r.ok) throw new Error('feed');
  return (await r.json()).events;
}

const PAGE = 30;

export default function ActivityFeed({ userId, emptyText }: { userId?: string; emptyText?: string }) {
  const key = userId ?? '';
  const [state, setState] = useState<{ key: string; events: FeedEvent[]; more: boolean; failed: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchFeed(userId)
      .then((events) => { if (alive) setState({ key, events, more: events.length >= PAGE, failed: false }); })
      .catch(() => { if (alive) setState({ key, events: [], more: false, failed: true }); });
    return () => { alive = false; };
  }, [key, userId]);

  const loadMore = async () => {
    if (!state) return;
    setLoadingMore(true);
    try {
      const next = await fetchFeed(userId, state.events[state.events.length - 1]?.createdAt);
      setState((s) => s && { ...s, events: [...s.events, ...next], more: next.length >= PAGE });
    } catch {
      setState((s) => s && { ...s, more: false });
    } finally {
      setLoadingMore(false);
    }
  };

  if (!state || state.key !== key) return <div className={styles.center}><div className="spinner" /></div>;
  if (state.failed) return <p className={styles.emptyFeed}>Le fil n’a pas pu être chargé.</p>;
  const { events, more } = state;
  if (!events.length) return <p className={styles.emptyFeed}><Icon name="folder" size={40} className={styles.emptyFeedIcon} />{emptyText ?? 'Rien pour l’instant. Le premier beau tirage fera la une !'}</p>;

  return (
    <div className={styles.feed}>
      {events.map((e) => (
        <div key={e.id} className={styles.event}>
          {e.type === 'FAMILY_COMPLETE' || e.type === 'DUEL' || e.type === 'EGG' ? (
            <span className={styles.eventFamily} aria-hidden><Icon name={e.type === 'DUEL' ? 'duel' : e.type === 'EGG' ? 'egg' : 'medal'} size={36} /></span>
          ) : (
            <span className={styles.thumbs}>
              <CardThumb card={e.card} rarity={e.rarity} />
              {e.type === 'TRADE' && e.otherCard && <CardThumb card={e.otherCard} rarity={e.otherRarity} />}
            </span>
          )}
          <div className={styles.eventBody}>
            <span className={styles.eventText}><EventLine e={e} /></span>
            <span className={styles.eventMeta}>
              {(e.type === 'PULL' || e.type === 'CRAFT') && e.rarity && <RarityChip rarity={e.rarity} />}
              <time dateTime={e.createdAt}>{timeAgo(e.createdAt)}</time>
            </span>
          </div>
        </div>
      ))}
      {more && (
        <button className={styles.moreBtn} onClick={loadMore} disabled={loadingMore}>
          {loadingMore ? 'Chargement…' : 'Voir plus'}
        </button>
      )}
    </div>
  );
}
