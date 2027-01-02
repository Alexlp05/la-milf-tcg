'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import type { CardRarity } from '@/components/card/CardFrame';
import { CardTile, PageHeader, PlayerAvatar, mintLabel } from '@/components/social/SocialUI';
import social from '@/components/social/social.module.css';
import { useApi } from '@/components/social/useApi';
import { useFeedback } from '@/components/ui/Feedback';
import { Icon } from '@/components/ui/Icon';
import { RARITY_LABELS, RARITY_ORDER } from '@/lib/game-constants';
import type { CardView, CollectionGroup, LeaderboardEntry, PlayerProfile, PlayerRef, TradeView } from '@/lib/social-types';
import styles from './trades.module.css';

type Pick = { instanceId: string; rarity: CardRarity; mintNumber: number | null; maxMint: number | null; card: CardView; quantity: number };
type Step = 'player' | 'theirs' | 'mine' | 'confirm';
const STEPS: { id: Step; label: string }[] = [
  { id: 'player', label: 'Le pote' }, { id: 'theirs', label: 'Sa carte' }, { id: 'mine', label: 'Ta carte' }, { id: 'confirm', label: 'Envoi' },
];
const STATUS_LABEL: Record<TradeView['status'], string> = { PENDING: 'En attente', ACCEPTED: 'Conclu', REJECTED: 'Refusé', CANCELLED: 'Annulé' };

/** Une tuile par exemplaire numéroté (on choisit son numéro), une seule pour les raretés illimitées. */
function toPicks(groups: CollectionGroup[]): Pick[] {
  return groups.filter((g) => g.tradable).flatMap((g) => (g.copies[0]?.mintNumber != null
    ? g.copies.map((c) => ({ ...c, rarity: g.rarity, card: g.card, quantity: 1 }))
    : [{ ...g.copies[0], rarity: g.rarity, card: g.card, quantity: g.copies.length }]));
}

function CardPicker({ picks, selected, onSelect, gift }: {
  picks: Pick[]; selected: string | null; onSelect: (p: Pick) => void; gift?: { selected: boolean; onSelect: () => void };
}) {
  const [rarity, setRarity] = useState<CardRarity | 'ALL'>('ALL');
  const present = RARITY_ORDER.filter((r) => picks.some((p) => p.rarity === r));
  const shown = rarity === 'ALL' ? picks : picks.filter((p) => p.rarity === rarity);
  return (
    <>
      {present.length > 1 && (
        <div className={styles.filters} role="group" aria-label="Filtrer par rareté">
          {(['ALL', ...present] as const).map((r) => (
            <button key={r} className={`${styles.filter} ${rarity === r ? styles.filterActive : ''}`} onClick={() => setRarity(r)}>
              {r === 'ALL' ? 'Toutes' : RARITY_LABELS[r]}
            </button>
          ))}
        </div>
      )}
      <div className={social.cardGrid}>
        {gift && rarity === 'ALL' && (
          <button type="button" className={`${styles.gift} ${styles.giftBtn} ${gift.selected ? styles.giftSelected : ''}`} onClick={gift.onSelect} aria-pressed={gift.selected}>
            <Icon name="gift" size={40} />Rien en retour : c’est un cadeau
          </button>
        )}
        {shown.map((p) => (
          <CardTile key={p.instanceId} card={p.card} rarity={p.rarity} mintNumber={p.mintNumber} maxMint={p.maxMint}
            selected={selected === p.instanceId} onClick={() => onSelect(p)}
            caption={p.quantity > 1 ? `×${p.quantity}` : mintLabel(p.mintNumber, p.maxMint)} />
        ))}
      </div>
      {!shown.length && !gift && <p className={social.muted}>Aucune carte.</p>}
    </>
  );
}

function Side({ label, item }: { label: string; item: TradeView['offered'] | 'gift' }) {
  return (
    <div className={styles.side}>
      <span className={styles.sideLabel}>{label}</span>
      {item === 'gift' ? <div className={styles.gift}><Icon name="gift" size={40} />Rien</div>
        : item ? <CardTile card={item.card} rarity={item.rarity} mintNumber={item.mintNumber} maxMint={item.maxMint} />
        : <div className={styles.gift}><Icon name="trash" size={40} />Carte disparue</div>}
    </div>
  );
}

export default function TradesPage() {
  // useSearchParams exige une frontière Suspense (Next 16).
  return <Suspense fallback={<main className={social.page}><PageHeader title="Échanges" /></main>}><Trades /></Suspense>;
}

function Trades() {
  const { toast, confirm } = useFeedback();
  // Lien « Proposer un échange » depuis un profil : /trades?with=<id> ouvre directement sa collection.
  const withId = useSearchParams().get('with');
  const [tab, setTab] = useState<'incoming' | 'outgoing' | 'history'>('incoming');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step | null>(withId ? 'theirs' : null);
  const [partnerId, setPartnerId] = useState<string | null>(withId);
  const [wanted, setWanted] = useState<Pick | 'gift' | null>(null);
  const [offered, setOffered] = useState<Pick | null>(null);

  const composing = step !== null;
  const tradesApi = useApi<{ trades: TradeView[]; fee: number }>('/api/trades');
  const playersApi = useApi<{ players: LeaderboardEntry[]; me: string }>(composing ? '/api/players' : null);
  const mineApi = useApi<PlayerProfile>(composing ? '/api/players/me' : null);
  const meApi = useApi<{ user: { dustBalance: number } }>(composing ? '/api/me' : null);
  const partnerApi = useApi<PlayerProfile>(composing && partnerId ? `/api/players/${partnerId}` : null);

  const trades = useMemo(() => tradesApi.data?.trades ?? [], [tradesApi.data]);
  const fee = tradesApi.data?.fee ?? 500;
  const players = playersApi.data ? playersApi.data.players.filter((p) => p.player.id !== playersApi.data!.me) : null;
  const partner: PlayerRef | null = partnerApi.data?.player ?? players?.find((p) => p.player.id === partnerId)?.player ?? null;
  const theirs = useMemo(() => (partnerApi.data ? toPicks(partnerApi.data.collection) : null), [partnerApi.data]);
  const mine = useMemo(() => (mineApi.data ? toPicks(mineApi.data.collection) : null), [mineApi.data]);
  const dust = meApi.data?.user?.dustBalance ?? null;

  const openComposer = () => { setPartnerId(null); setWanted(null); setOffered(null); setStep('player'); };
  const choosePartner = (p: PlayerRef) => { setPartnerId(p.id); setWanted(null); setStep('theirs'); };
  const closeComposer = () => { setStep(null); setPartnerId(null); if (withId) window.history.replaceState(null, '', '/trades'); };

  const send = async () => {
    if (!partner || !offered || !wanted) return;
    setBusy(true);
    const r = await fetch('/api/trades', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toUserId: partner.id, offeredInstanceId: offered.instanceId, requestedInstanceId: wanted === 'gift' ? null : wanted.instanceId }),
    });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { toast.error(d.error || 'Offre impossible'); return; }
    toast.success(`Offre envoyée à ${partner.name} !`);
    closeComposer(); setTab('outgoing'); tradesApi.reload();
  };

  const act = async (t: TradeView, action: 'accept' | 'reject' | 'cancel') => {
    if (action === 'accept') {
      const ok = await confirm({
        title: `Accepter l’échange avec ${t.from.name} ?`,
        message: t.requested ? 'Ta carte part chez lui et la sienne arrive dans ta collection.' : 'Il t’offre sa carte sans rien demander en retour.',
        confirmLabel: 'Accepter',
      });
      if (!ok) return;
    }
    setBusy(true);
    const r = await fetch(`/api/trades/${t.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) toast.error(d.error || 'Action impossible');
    else toast.success({ accept: 'Échange conclu !', reject: 'Offre refusée', cancel: 'Offre annulée' }[action]);
    tradesApi.reload();
  };

  const lists = useMemo(() => ({
    incoming: trades.filter((t) => t.status === 'PENDING' && t.direction === 'incoming'),
    outgoing: trades.filter((t) => t.status === 'PENDING' && t.direction === 'outgoing'),
    history: trades.filter((t) => t.status !== 'PENDING'),
  }), [trades]);
  const loading = tradesApi.loading;

  const stepIndex = step ? STEPS.findIndex((s) => s.id === step) : -1;

  return (
    <main className={social.page}>
      <PageHeader title={step ? 'Nouvel échange' : 'Échanges'} right={<span className={social.headerBadge}>Frais {fee} ✨</span>} />
      <div className={social.content}>
        {step ? (
          <>
            <div className={styles.steps}>
              {STEPS.map((s, i) => (
                <span key={s.id} className={`${styles.step} ${i < stepIndex ? styles.stepDone : ''} ${i === stepIndex ? styles.stepCurrent : ''}`}>{s.label}</span>
              ))}
            </div>

            {step === 'player' && (
              <section className={social.panel}>
                <h2 className={social.sectionTitle}>Avec qui ?</h2>
                {!players ? <div className={social.center}><div className="spinner" /></div> : !players.length ? <p className={social.muted}>Personne d’autre dans la bande pour l’instant.</p> : (
                  <div className={styles.players}>
                    {players.map((p) => (
                      <button key={p.player.id} className={styles.playerBtn} onClick={() => choosePartner(p.player)}>
                        <PlayerAvatar player={p.player} size={40} />
                        <strong>{p.player.name}</strong>
                        <small>{p.totalCopies} carte{p.totalCopies > 1 ? 's' : ''}</small>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {step === 'theirs' && (
              <section>
                <h2 className={social.sectionTitle}>Quelle carte de {partner?.name ?? 'ton pote'} veux-tu ?</h2>
                <p className={styles.hint}>Les cartes que tu n’as jamais eues restent mystère : tu ne vois que leur rareté.</p>
                {partnerApi.error ? <p className={social.muted}>{partnerApi.error}</p> : !theirs ? <div className={social.center}><div className="spinner" /></div> : (
                  <CardPicker picks={theirs} selected={wanted && wanted !== 'gift' ? wanted.instanceId : null}
                    onSelect={(p) => setWanted(p)} gift={{ selected: wanted === 'gift', onSelect: () => setWanted('gift') }} />
                )}
              </section>
            )}

            {step === 'mine' && (
              <section>
                <h2 className={social.sectionTitle}>Et toi, que donnes-tu ?</h2>
                {!mine ? <div className={social.center}><div className="spinner" /></div>
                  : !mine.length ? <p className={social.muted}>Ta collection est vide : ouvre un booster d’abord.</p>
                  : <CardPicker picks={mine} selected={offered?.instanceId ?? null} onSelect={setOffered} />}
              </section>
            )}

            {step === 'confirm' && partner && offered && wanted && (
              <section className={`${social.panel} ${styles.trade}`}>
                <h2 className={social.sectionTitle}>Récapitulatif</h2>
                <div className={styles.swap}>
                  <Side label="Tu donnes" item={{ ...offered, cardId: offered.card.id }} />
                  <span className={styles.arrow} aria-hidden>⇄</span>
                  <Side label="Tu reçois" item={wanted === 'gift' ? 'gift' : { ...wanted, cardId: wanted.card.id }} />
                </div>
                <p className={styles.fee}>
                  Si {partner.name} accepte, {fee} ✨ de frais te seront retirés
                  {dust !== null && <> (tu en as {dust})</>}. Tant qu’il n’a pas répondu, tu peux annuler.
                </p>
              </section>
            )}

            <div className={styles.composerFoot}>
              <button className="btn btn-secondary" onClick={() => (stepIndex <= 0 ? closeComposer() : setStep(STEPS[stepIndex - 1].id))} disabled={busy}>
                {stepIndex <= 0 ? 'Annuler' : 'Retour'}
              </button>
              {step === 'theirs' && <button className="btn btn-primary" disabled={!wanted} onClick={() => setStep('mine')}>Continuer</button>}
              {step === 'mine' && <button className="btn btn-primary" disabled={!offered} onClick={() => setStep('confirm')}>Continuer</button>}
              {step === 'confirm' && <button className="btn btn-primary" disabled={busy || (dust !== null && dust < fee)} onClick={send}>
                {dust !== null && dust < fee ? `Il te faut ${fee} ✨` : 'Envoyer l’offre'}
              </button>}
            </div>
          </>
        ) : (
          <>
            <button className={`btn btn-primary btn-lg ${styles.newBtn}`} onClick={openComposer}><Icon name="trade" size={26} /> Proposer un échange</button>

            <div className={social.tabs} role="tablist">
              {([['incoming', 'Reçues'], ['outgoing', 'Envoyées'], ['history', 'Historique']] as const).map(([id, label]) => (
                <button key={id} role="tab" aria-selected={tab === id} className={`${social.tab} ${tab === id ? social.tabActive : ''}`} onClick={() => setTab(id)}>
                  {label}{id === 'incoming' && lists.incoming.length > 0 && <span className={social.count}>{lists.incoming.length}</span>}
                </button>
              ))}
            </div>

            {loading ? <div className={social.center}><div className="spinner" /></div>
              : !lists[tab].length ? (
                <p className={`${social.center} ${styles.empty}`}>
                  {tab === 'incoming' ? 'Aucune offre reçue pour l’instant.' : tab === 'outgoing' ? 'Aucune offre en attente.' : 'Aucun échange terminé.'}
                </p>
              ) : (
                <div className={styles.list}>
                  {lists[tab].map((t) => {
                    const other = t.direction === 'incoming' ? t.from : t.to;
                    const give = t.direction === 'incoming' ? t.requested : t.offered;
                    const get = t.direction === 'incoming' ? t.offered : t.requested;
                    const isGift = !t.requested;
                    return (
                      <article key={t.id} className={`${social.panel} ${styles.trade}`}>
                        <div className={styles.tradeHead}>
                          <PlayerAvatar player={other} size={40} />
                          <div className={styles.tradeWho}>
                            {t.direction === 'incoming'
                              ? <><Link href={`/players/${other.id}`}>{other.name}</Link> {isGift ? 't’offre une carte' : 'te propose un échange'}</>
                              : <>Tu proposes à <Link href={`/players/${other.id}`}>{other.name}</Link></>}
                            <small>{new Date(t.decidedAt ?? t.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</small>
                          </div>
                          <span className={`${styles.status} ${styles[`s_${t.status}`]}`}>{STATUS_LABEL[t.status]}</span>
                        </div>
                        <div className={styles.swap}>
                          <Side label="Tu donnes" item={t.direction === 'incoming' && isGift ? 'gift' : give} />
                          <span className={styles.arrow} aria-hidden>⇄</span>
                          <Side label="Tu reçois" item={t.direction === 'outgoing' && isGift ? 'gift' : get} />
                        </div>
                        {t.status === 'PENDING' && (
                          <>
                            <div className={styles.actions}>
                              {t.direction === 'incoming' ? (
                                <>
                                  <button className="btn btn-secondary" disabled={busy} onClick={() => act(t, 'reject')}>Refuser</button>
                                  <button className="btn btn-primary" disabled={busy} onClick={() => act(t, 'accept')}>Accepter</button>
                                </>
                              ) : <button className="btn btn-secondary" disabled={busy} onClick={() => act(t, 'cancel')}>Annuler l’offre</button>}
                            </div>
                            <p className={styles.fee}>
                              {t.direction === 'incoming' ? `${t.from.name} paiera ${t.dustFee} ✨ de frais si tu acceptes.` : `${t.dustFee} ✨ de frais à l’acceptation.`}
                            </p>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
          </>
        )}
      </div>
    </main>
  );
}
