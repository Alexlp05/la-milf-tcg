'use client';
// Salon des duels : défier un pote, répondre aux invitations, classement de la semaine et historique.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type CSSProperties } from 'react';
import { PageHeader, PlayerAvatar, timeAgo } from '@/components/social/SocialUI';
import social from '@/components/social/social.module.css';
import { useApi } from '@/components/social/useApi';
import { useFeedback } from '@/components/ui/Feedback';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useSignal } from '@/components/duel/useSignal';
import styles from '@/components/duel/duel.module.css';
import { CLAN_MALUS, ROLE_LABELS } from '@/lib/duel-engine';
import { ALBUMS } from '@/lib/albums';
import type { DuelLobby, DuelModeKey, DuelSummary } from '@/lib/duel-types';

/** « La Milf craint La Ménagerie, … » : la ronde des clans, lue dans la même table que le moteur. */
const CLAN_RULES = ALBUMS.filter((a) => a.fears).map((a) => `${a.family} craint ${a.fears!.family}`).join(', ');

/** Couleur de la médaille des trois premiers (comme le classement général). */
const MEDALS = ['var(--medal-gold)', 'var(--medal-silver)', 'var(--medal-bronze)'];
const OUTCOME: Record<'WIN' | 'LOSS' | 'DRAW' | 'CANCELLED', { icon: IconName; text: string; acc: string }> = {
  WIN: { icon: 'crown', text: 'Victoire', acc: 'var(--neon-yellow)' },
  LOSS: { icon: 'close', text: 'Défaite', acc: 'var(--stamp)' },
  DRAW: { icon: 'trade', text: 'Nul', acc: 'var(--neon-cyan)' },
  CANCELLED: { icon: 'folder', text: 'Annulé', acc: 'var(--night-line)' },
};

function Medal({ rank, size = 26 }: { rank: number; size?: number }) {
  return <Icon name="medal" size={size} style={{ '--if2': MEDALS[rank - 1] } as CSSProperties} />;
}

/** Poussière d'étoile, en ligne dans le texte. */
function Dust() {
  return <span className={styles.dustInline}><Icon name="dust" size={16} style={{ '--acc': 'var(--neon-yellow)' } as CSSProperties} /></span>;
}

export default function DuelLobbyPage() {
  const router = useRouter();
  const { toast } = useFeedback();
  const { data, error, reload } = useApi<DuelLobby>('/api/duels');
  const [mode, setMode] = useState<DuelModeKey>('DRAFT');
  const [busy, setBusy] = useState<string | null>(null);
  useSignal(data ? `player:${data.me.id}` : null, reload, 15000);

  const post = async (url: string, body: Record<string, unknown>, key: string) => {
    setBusy(key);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast.error(res.error || 'Action impossible');
        reload();
        return null;
      }
      return res;
    } catch {
      toast.error('Connexion impossible');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const challenge = async (opponentId: string) => {
    const res = await post('/api/duels', { opponentId, mode }, opponentId);
    if (res?.id) router.push(`/duel/${res.id}`);
  };
  const answer = async (d: DuelSummary, action: 'accept' | 'decline' | 'cancel') => {
    const res = await post(`/api/duels/${d.id}`, { action }, d.id);
    if (res && action === 'accept') router.push(`/duel/${d.id}`);
    else reload();
  };

  return (
    <main className={social.page}>
      <PageHeader title="Duels" right={data && <span className={social.headerBadge}>{data.rewardedToday}/{data.rewards.dailyCap} récompensés</span>} />
      <div className={social.content}>
        {error ? <p className={`${social.center} ${social.muted}`}>{error}</p>
          : !data ? <div className={social.center}><div className="spinner" /></div>
          : (
            <>
              <section className={`${styles.hero} ${styles.pop}`}>
                <span className={styles.heroIcon} aria-hidden><Icon name="duel" size={48} /></span>
                <div>
                  <h2 className={`neon ${styles.heroTitle}`}>Duel en direct</h2>
                  <p className={styles.heroText}>
                    Un perso, un objet, un lieu et un joker, choisis en secret. Des duos, des bêtes noires, un peu de chance, 3 assauts.
                    Victoire : +{data.rewards.win} <Dust /> (+{data.rewards.ko} par K.O.).
                  </p>
                </div>
              </section>

              {data.podiumWon && (
                <p className={`tape ${styles.podiumWon}`}>
                  Podium de la semaine {data.podiumWon.week.split('-W')[1]} : {data.podiumWon.rank}e place, +{data.podiumWon.amount} poussière versée !
                </p>
              )}

              {data.incoming.length > 0 && (
                <section className={social.panel}>
                  <h2 className={social.sectionTitle}>On te défie !</h2>
                  {data.incoming.map((d) => (
                    <div key={d.id} className={`${styles.inviteRow} ${styles.inviteHot}`}>
                      <PlayerAvatar player={d.foe} size={40} />
                      <span className={styles.rowMain}><strong>{d.foe.name}</strong><small>{d.mode === 'DRAFT' ? 'Draft' : 'Deck'} · {timeAgo(d.createdAt)}</small></span>
                      <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => answer(d, 'decline')}>Non</button>
                      <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => answer(d, 'accept')}>Go !</button>
                    </div>
                  ))}
                </section>
              )}

              {data.active.length > 0 && (
                <section className={social.panel}>
                  <h2 className={social.sectionTitle}>Duel en cours</h2>
                  {data.active.map((d) => (
                    <Link key={d.id} href={`/duel/${d.id}`} className={`${styles.inviteRow} ${styles.inviteHot}`}>
                      <PlayerAvatar player={d.foe} size={40} />
                      <span className={styles.rowMain}><strong>Contre {d.foe.name}</strong><small>{d.phase === 'DRAFTING' ? 'Draft en cours' : 'Combat en cours'}</small></span>
                      <span className="btn btn-primary btn-sm">Reprendre</span>
                    </Link>
                  ))}
                </section>
              )}

              {data.outgoing.length > 0 && (
                <section className={social.panel}>
                  <h2 className={social.sectionTitle}>Défis envoyés</h2>
                  {data.outgoing.map((d) => (
                    <div key={d.id} className={styles.inviteRow}>
                      <PlayerAvatar player={d.foe} size={36} />
                      <Link href={`/duel/${d.id}`} className={styles.rowMain}><strong>{d.foe.name}</strong><small>En attente · {d.mode === 'DRAFT' ? 'Draft' : 'Deck'}</small></Link>
                      <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => answer(d, 'cancel')}>Annuler</button>
                    </div>
                  ))}
                </section>
              )}

              <section className={social.panel}>
                <h2 className={social.sectionTitle}>Défier un pote</h2>
                <div className={social.tabs} role="tablist" aria-label="Mode de jeu">
                  <button role="tab" aria-selected={mode === 'DRAFT'} className={`${social.tab} ${mode === 'DRAFT' ? social.tabActive : ''}`} onClick={() => setMode('DRAFT')}><Icon name="booster" size={20} /> Draft</button>
                  <button role="tab" aria-selected={mode === 'DECK'} className={`${social.tab} ${mode === 'DECK' ? social.tabActive : ''}`} onClick={() => setMode('DECK')}><Icon name="collection" size={20} /> Ma collection</button>
                </div>
                <p className={styles.modeNote}>
                  {mode === 'DRAFT'
                    ? 'Chacun choisit parmi 3 cartes tirées dans toute la série, même celles qu’il n’a pas (en mystère).'
                    : data.canDeck
                      ? 'Chacun choisit parmi les cartes de sa propre collection.'
                      : `Il te manque une carte pour : ${data.deckMissing.map((r) => ROLE_LABELS[r].toLowerCase()).join(', ')}.`}
                </p>
                <div className={styles.playerList}>
                  {data.players.length === 0 && <p className={social.muted}>Personne d’autre dans la bande pour l’instant.</p>}
                  {data.players.map((p) => {
                    const blocked = p.busy || p.pendingWithMe || (mode === 'DECK' && (!data.canDeck || !p.canDeck));
                    const why = p.busy ? 'En duel' : p.pendingWithMe ? 'Défi en attente' : mode === 'DECK' && !p.canDeck ? 'Deck incomplet' : null;
                    return (
                      <div key={p.id} className={styles.inviteRow}>
                        <PlayerAvatar player={p} size={36} />
                        <span className={styles.rowMain}><strong>{p.name}</strong>{why && <small>{why}</small>}</span>
                        <button className="btn btn-primary btn-sm" disabled={blocked || !!busy} onClick={() => challenge(p.id)}>
                          {busy === p.id ? '…' : 'Défier'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className={social.panel}>
                <h2 className={social.sectionTitle}>Classement de la semaine</h2>
                <p className={styles.podiumPrize}>{data.rewards.podium.map((a, i) => <span key={i}><Medal rank={i + 1} size={24} />{a} <Dust /></span>)}</p>
                {data.week.ranking.length === 0 ? <p className={social.muted}>Aucun duel cette semaine. Le premier à gagner prend la tête !</p> : (
                  <ol className={styles.ranking}>
                    {data.week.ranking.map((e) => (
                      <li key={e.player.id} className={e.player.id === data.me.id ? styles.rankMe : ''}>
                        <span className={styles.rankPos}>{e.rank <= 3 ? <Medal rank={e.rank} /> : e.rank}</span>
                        <PlayerAvatar player={e.player} size={30} />
                        <span className={styles.rowMain}><strong>{e.player.name}</strong></span>
                        <span className={styles.rankScore}>{e.wins} V · {e.losses} D{e.draws ? ` · ${e.draws} N` : ''}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className={styles.modeNote}>Le podium est versé le lundi pour la semaine écoulée (victoires d’abord, puis le moins de défaites).</p>
              </section>

              {data.history.length > 0 && (
                <section className={social.panel}>
                  <h2 className={social.sectionTitle}>Derniers duels</h2>
                  <ul className={styles.history}>
                    {data.history.map((d) => (
                      <li key={d.id}>
                        <Link href={`/duel/${d.id}`} className={styles.inviteRow}>
                          <span className={styles.historyIcon} aria-hidden>{d.outcome ? <Icon name={OUTCOME[d.outcome].icon} size={28} style={{ '--acc': OUTCOME[d.outcome].acc, '--if2': OUTCOME[d.outcome].acc } as CSSProperties} /> : <Icon name="duel" size={28} />}</span>
                          <span className={styles.rowMain}>
                            <strong>{d.outcome ? OUTCOME[d.outcome].text : 'Duel'} contre {d.foe.name}</strong>
                            <small>
                              {d.reason === 'KO' ? 'K.O.' : d.reason === 'FORFEIT' ? 'Forfait' : d.hp ? `${d.hp.me} PV contre ${d.hp.foe}` : ''}
                              {d.finishedAt && ` · ${timeAgo(d.finishedAt)}`}
                            </small>
                          </span>
                          {d.reward > 0 && <span className={styles.rewardChip}>+{d.reward} <Dust /></span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <details className={`${social.panel} ${styles.rules}`}>
                <summary>Les règles du duel</summary>
                <ol>
                  <li><strong>Draft</strong> : 4 choix secrets de 20 s (perso, objet, lieu, joker), révélés à chaque étape. Sans choix, le jeu choisit pour toi.</li>
                  <li><strong>Attaque</strong> : la note du perso, plus la moitié de celle de l’objet. <strong>Défense</strong> : un cinquième de la note du lieu. La rareté ajoute un bonus.</li>
                  <li><strong>Duos</strong> : certaines paires de cartes ont une histoire ensemble. Réunies dans ton équipe, elles donnent de l’attaque, de la défense, des PV ou un premier coup critique. Si ton perso est dans un duo, son action se déclenche.</li>
                  <li><strong>Clans</strong> : {CLAN_RULES}. Face au clan qu’il craint, un perso perd {CLAN_MALUS} ATT.</li>
                  <li><strong>Bêtes noires</strong> : chaque perso craint une carte précise. Si elle est en face, il perd de l’attaque et son action est bloquée.</li>
                  <li><strong>Outsider</strong> : le perso le moins bien noté récupère en attaque la moitié de l’écart de note, et une Commune fait plus souvent des coups critiques.</li>
                  <li><strong>Combat</strong> : 100 PV chacun, 3 assauts simultanés. Les dégâts valent l’attaque divisée par 3, multipliée par un dé, moins la défense adverse. Il y a des coups critiques.</li>
                  <li><strong>Joker</strong> : une seule fois, en Attaque (dégâts qui ignorent la défense) ou en Parade (tu ne prends rien sur cet assaut). S’il n’est pas joué avant, il part en attaque au dernier assaut.</li>
                  <li><strong>Fin</strong> : K.O. ou, après 3 assauts, le plus de PV restants. Victoire +{data.rewards.win} poussière (+{data.rewards.ko} par K.O.), nul +{data.rewards.draw}, défaite +{data.rewards.loss}, {data.rewards.dailyCap} duels récompensés par jour.</li>
                </ol>
              </details>
            </>
          )}
      </div>
    </main>
  );
}
