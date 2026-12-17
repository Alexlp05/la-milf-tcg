'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState, type CSSProperties } from 'react';
import { PageHeader, PlayerAvatar } from '@/components/social/SocialUI';
import social from '@/components/social/social.module.css';
import { useApi } from '@/components/social/useApi';
import { Icon } from '@/components/ui/Icon';
import type { LeaderboardEntry } from '@/lib/social-types';
import styles from '../players/players.module.css';

type Tab = 'collection' | 'prestige';
/** Couleur de la médaille des trois premiers. */
const MEDALS = ['var(--medal-gold)', 'var(--medal-silver)', 'var(--medal-bronze)'];

export default function LeaderboardPage() {
  // useSearchParams exige une frontière Suspense (Next 16).
  return <Suspense fallback={<main className={social.page}><PageHeader title="Classement" /></main>}><Leaderboard /></Suspense>;
}

function Leaderboard() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'prestige' ? 'prestige' : 'collection');
  const { data, error } = useApi<{ players: LeaderboardEntry[]; totalInGame: number; me: string }>('/api/players');

  const rows = useMemo(() => {
    if (!data) return [];
    const key = tab === 'collection' ? 'collectionRank' : 'prestigeRank';
    return [...data.players].sort((a, b) => a[key] - b[key]).map((p) => ({ p, rank: p[key] }));
  }, [data, tab]);

  return (
    <main className={social.page}>
      <PageHeader title="Classement" />
      <div className={social.content}>
        <div className={social.tabs} role="tablist">
          <button role="tab" aria-selected={tab === 'collection'} className={`${social.tab} ${tab === 'collection' ? social.tabActive : ''}`} onClick={() => setTab('collection')}><Icon name="crown" size={20} /> Collection</button>
          <button role="tab" aria-selected={tab === 'prestige'} className={`${social.tab} ${tab === 'prestige' ? social.tabActive : ''}`} onClick={() => setTab('prestige')}><Icon name="diamond" size={20} /> Prestige</button>
        </div>
        <p className={styles.podiumNote}>
          {tab === 'collection'
            ? 'Le nombre de cartes différentes. À égalité, le plus de Gold, puis de Shiny, puis d’Ultra Rare passe devant.'
            : 'Chaque exemplaire rapporte sa note, plus un bonus selon sa rareté (Gold 500, Shiny 250, Ultra Rare 100, Rare 25, Commune 5). Les doublons comptent.'}
        </p>

        {error ? <p className={`${social.center} ${social.muted}`}>{error}</p>
          : !data ? <div className={social.center}><div className="spinner" /></div>
          : (
            <div className={styles.board}>
              {rows.map(({ p, rank }) => (
                <Link key={p.player.id} href={`/players/${p.player.id}`} className={`${styles.row} ${p.player.id === data.me ? styles.rowMe : ''}`}>
                  <span className={styles.rank} aria-label={`${rank}e`}>{MEDALS[rank - 1] ? <Icon name="medal" size={34} style={{ '--if2': MEDALS[rank - 1] } as CSSProperties} /> : rank}</span>
                  <PlayerAvatar player={p.player} size={40} />
                  <span className={styles.rowName}>
                    <strong>{p.player.name}{p.player.id === data.me && ' (toi)'}</strong>
                    <small>
                      {tab === 'collection'
                        ? [p.byRarity.GOLD && `${p.byRarity.GOLD} Gold`, p.byRarity.SHINY && `${p.byRarity.SHINY} Shiny`, p.byRarity.ULTRA_RARE && `${p.byRarity.ULTRA_RARE} UR`].filter(Boolean).join(' · ') || 'Pas encore de hit'
                        : `${p.totalCopies} exemplaire${p.totalCopies > 1 ? 's' : ''}`}
                    </small>
                  </span>
                  <span className={styles.score}>
                    {tab === 'collection' ? <>{p.distinctCards}<small>/{data.totalInGame} cartes</small></> : <>{p.prestige.toLocaleString('fr-FR')}<small>points</small></>}
                  </span>
                </Link>
              ))}
            </div>
          )}
      </div>
    </main>
  );
}
