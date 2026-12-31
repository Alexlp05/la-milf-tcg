'use client';
// Arène d'un duel : invitation, draft en 4 choix secrets, puis combat en 3 assauts.
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { PageHeader, PlayerAvatar } from '@/components/social/SocialUI';
import social from '@/components/social/social.module.css';
import { useFeedback } from '@/components/ui/Feedback';
import { Icon } from '@/components/ui/Icon';
import { DuelCard, EmptySlot, ROLE_ICONS } from '@/components/duel/DuelCard';
import { useClock, useSignal } from '@/components/duel/useSignal';
import styles from '@/components/duel/duel.module.css';
import { ASSAULTS, ROLES, ROLE_HINTS, ROLE_LABELS, TIMING, type JokerMove } from '@/lib/duel-engine';
import type { AssaultView, DuelView, TeamStatsView } from '@/lib/duel-types';
import type { PlayerRef } from '@/lib/social-types';

const MODE_LABELS = { DRAFT: 'Draft', DECK: 'Deck' } as const;

type Loaded = { view: DuelView; offset: number };

export default function DuelPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clock = useClock(250);

  const accept = useCallback((v: DuelView) => {
    const offset = v.serverNow - Date.now();
    setData((prev) => (prev && prev.view.version > v.version ? prev : { view: v, offset }));
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/duels/${id}`, { cache: 'no-store' });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) setError(body.error || 'Duel introuvable');
      else accept(body);
    } catch {
      // Réseau coupé : le prochain signal ou la prochaine relecture rattrapera.
    }
  }, [id, accept]);

  useSignal(`duel:${id}`, load, 5000, true);

  // À l'échéance, on relit : c'est le serveur qui joue les coups automatiques et les assauts.
  useEffect(() => {
    const deadline = data?.view.deadline;
    if (!deadline || !data) return;
    const wait = deadline - (Date.now() + data.offset);
    const t = setTimeout(() => void load(), wait > 0 ? wait + 350 : 1200);
    return () => clearTimeout(t);
  }, [data, load]);

  const send = async (body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/duels/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast.error(res.error || 'Action impossible');
        void load();
      } else accept(res);
    } catch {
      toast.error('Connexion impossible');
    } finally {
      setBusy(false);
    }
  };

  const forfeit = async () => {
    const ok = await confirm({ title: 'Abandonner le duel ?', message: 'Ton adversaire gagne par forfait, et tu ne gagnes pas de poussière.', confirmLabel: 'Abandonner', danger: true });
    if (ok) void send({ action: 'forfeit' });
  };

  const rematch = async (v: DuelView) => {
    setBusy(true);
    try {
      const r = await fetch('/api/duels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ opponentId: v.foe.id, mode: v.mode }) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast.error(res.error || 'Revanche impossible');
        router.push('/duel');
      } else router.push(`/duel/${res.id}`);
    } finally {
      setBusy(false);
    }
  };

  const view = data?.view;
  const serverNow = clock && data ? clock + data.offset : null;
  const playing = view && (view.phase === 'DRAFTING' || view.phase === 'COMBAT');

  return (
    <main className={social.page}>
      <PageHeader
        title={view ? `Duel · ${MODE_LABELS[view.mode]}` : 'Duel'}
        back="/duel"
        right={playing ? <button className={styles.flagBtn} onClick={forfeit} disabled={busy} aria-label="Abandonner"><Icon name="ban" size={24} /></button> : undefined}
      />
      <div className={styles.arena}>
        {error ? (
          <div className={social.center}>
            <p className={social.muted}>{error}</p>
            <Link href="/duel" className="btn btn-primary">Salon des duels</Link>
          </div>
        ) : !view || !data ? (
          <div className={social.center}><div className="spinner" /></div>
        ) : (
          <>
            <Versus me={view.me} foe={view.foe} />
            {view.phase === 'PENDING' && <Pending view={view} serverNow={serverNow} busy={busy} send={send} />}
            {view.phase === 'DRAFTING' && <Draft view={view} serverNow={serverNow} busy={busy} send={send} />}
            {(view.phase === 'COMBAT' || view.phase === 'FINISHED') && (
              <Combat view={view} serverNow={serverNow} busy={busy} send={send} onRematch={() => rematch(view)} />
            )}
            {view.phase === 'CANCELLED' && <Cancelled view={view} />}
          </>
        )}
      </div>
    </main>
  );
}

function Versus({ me, foe }: { me: PlayerRef; foe: PlayerRef }) {
  return (
    <div className={styles.versus}>
      <span className={styles.versusSide}><PlayerAvatar player={me} size={40} /><strong>{me.name}</strong></span>
      <span className={`neon ${styles.versusVs}`} aria-label="contre">VS</span>
      <span className={`${styles.versusSide} ${styles.versusFoe}`}><strong>{foe.name}</strong><PlayerAvatar player={foe} size={40} /></span>
    </div>
  );
}

function remaining(deadline: number | null, serverNow: number | null) {
  if (!deadline || !serverNow) return null;
  return Math.max(0, deadline - serverNow);
}

function Timer({ deadline, serverNow, total }: { deadline: number | null; serverNow: number | null; total: number }) {
  const left = remaining(deadline, serverNow);
  if (left === null) return null;
  const ratio = Math.min(1, left / total);
  const secs = Math.ceil(left / 1000);
  return (
    <div className={`${styles.timer} ${secs <= 5 ? styles.timerHurry : ''}`} role="timer" aria-label={`${secs} secondes`}>
      <span className={styles.timerBar} style={{ transform: `scaleX(${ratio})` }} />
      <span className={styles.timerText}>{secs > 90 ? `${Math.ceil(secs / 60)} min` : `${secs} s`}</span>
    </div>
  );
}

type Send = (body: Record<string, unknown>) => void;

function Pending({ view, serverNow, busy, send }: { view: DuelView; serverNow: number | null; busy: boolean; send: Send }) {
  return (
    <section className={`${styles.stage} ${styles.pop}`}>
      <div className={styles.bigIcon} aria-hidden><Icon name="duel" size={64} /></div>
      {view.iAmChallenger ? (
        <>
          <h2 className={styles.stageTitle}>Défi envoyé à {view.foe.name}</h2>
          <p className={social.muted}>Le duel démarre dès qu’il accepte. Reste sur cette page, ou reviens plus tard.</p>
          <Timer deadline={view.deadline} serverNow={serverNow} total={TIMING.inviteMs} />
          <button className="btn btn-secondary" onClick={() => send({ action: 'cancel' })} disabled={busy}>Annuler le défi</button>
        </>
      ) : (
        <>
          <h2 className={styles.stageTitle}>{view.foe.name} te défie en {MODE_LABELS[view.mode].toLowerCase()} !</h2>
          <p className={social.muted}>
            {view.mode === 'DRAFT' ? 'Vous piochez vos cartes dans toute la série.' : 'Chacun joue avec les cartes de sa collection.'} 4 choix de 20 secondes, puis 3 assauts.
          </p>
          <Timer deadline={view.deadline} serverNow={serverNow} total={TIMING.inviteMs} />
          <div className={styles.actions}>
            <button className="btn btn-secondary" onClick={() => send({ action: 'decline' })} disabled={busy}>Refuser</button>
            <button className="btn btn-primary" onClick={() => send({ action: 'accept' })} disabled={busy}>C’est parti !</button>
          </div>
        </>
      )}
    </section>
  );
}

function TeamRow({ title, team, size = 'xs' }: { title: string; team: DuelView['team']; size?: 'sm' | 'xs' }) {
  return (
    <div className={styles.teamRow}>
      <span className={styles.teamTitle}>{title}</span>
      <div className={styles.teamSlots}>
        {ROLES.map((role) => team[role]
          ? <DuelCard key={role} card={team[role]!} size={size} />
          : <EmptySlot key={role} role={role} size={size} />)}
      </div>
    </div>
  );
}

function Draft({ view, serverNow, busy, send }: { view: DuelView; serverNow: number | null; busy: boolean; send: Send }) {
  const role = view.role ?? 'JOKER';
  const revealedRole = view.step > 0 ? ROLES[view.step - 1] : null;
  const showReveal = revealedRole && view.lastRevealAt && serverNow !== null && serverNow < view.lastRevealAt + TIMING.revealMs;
  return (
    <section className={styles.stage}>
      <ol className={styles.stepper}>
        {ROLES.map((r, i) => (
          <li key={r} className={i < view.step ? styles.stepDone : i === view.step ? styles.stepNow : ''}>
            <Icon name={i < view.step ? 'check' : ROLE_ICONS[r]} size={22} /> {ROLE_LABELS[r]}
          </li>
        ))}
      </ol>

      {showReveal && revealedRole && view.team[revealedRole] && view.foeTeam[revealedRole] && (
        <div className={`kraft ${styles.reveal}`} key={view.step}>
          <span className={`tape ${styles.revealLabel}`}>{ROLE_LABELS[revealedRole]} révélés</span>
          <div className={styles.revealCards}>
            <DuelCard card={view.team[revealedRole]!} size="sm" flip />
            <span className={`neon ${styles.versusVs}`}>VS</span>
            <DuelCard card={view.foeTeam[revealedRole]!} size="sm" flip />
          </div>
        </div>
      )}

      <div className={styles.pickHead}>
        <h2 className={styles.stageTitle}><Icon name={ROLE_ICONS[role]} size={30} /> Choisis ton {ROLE_LABELS[role].toLowerCase()}</h2>
        <p className={social.muted}>{ROLE_HINTS[role]}</p>
        <Timer deadline={view.deadline} serverNow={serverNow} total={TIMING.pickMs} />
      </div>

      <div className={`${styles.offers} ${view.offers.length > 3 ? styles.offersMany : ''}`}>
        {view.offers.map((card) => (
          <DuelCard
            key={card.key} card={card} role={role}
            selected={view.myPick === card.key}
            dimmed={!!view.myPick && view.myPick !== card.key}
            disabled={busy || !!view.myPick}
            onClick={() => send({ action: 'pick', key: card.key })}
          />
        ))}
      </div>
      <p className={styles.status} aria-live="polite">
        {view.myPick
          ? view.foeHasPicked ? 'Les deux choix sont faits… révélation !' : `Choix verrouillé. ${view.foe.name} réfléchit…`
          : view.foeHasPicked ? `${view.foe.name} a déjà choisi. À toi !` : 'Ton adversaire ne voit pas ton choix avant la révélation.'}
      </p>

      <TeamRow title="Ton équipe" team={view.team} />
      <TeamRow title={`Équipe de ${view.foe.name}`} team={view.foeTeam} />
    </section>
  );
}

function StatPills({ stats }: { stats: TeamStatsView }) {
  return (
    <span className={styles.pills}>
      <span className={styles.pillAtt}><Icon name="duel" size={16} /> ATT {stats.att}</span>
      <span className={styles.pillDef}><Icon name="badge" size={16} /> DEF {stats.def}</span>
      <span className={styles.pillCrit}><Icon name="burst" size={16} /> {Math.round(stats.crit * 100)} %{stats.critFirst && ' · 1er garanti'}</span>
    </span>
  );
}

function Fighter({ player, hp, maxHp, stats, team, jokerUsed, foe }: {
  player: PlayerRef; hp: number; maxHp: number; stats: TeamStatsView | null; team: DuelView['team']; jokerUsed: boolean; foe?: boolean;
}) {
  const ratio = Math.max(0, hp) / maxHp;
  return (
    <div className={`${styles.fighter} ${foe ? styles.fighterFoe : ''}`}>
      <div className={styles.fighterHead}>
        <PlayerAvatar player={player} size={34} />
        <strong>{player.name}</strong>
        <span className={styles.hpText}>{Math.max(0, hp)} / {maxHp} PV</span>
      </div>
      <div className={styles.hpBar} role="meter" aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={Math.max(0, hp)} aria-label={`Points de vie de ${player.name}`}>
        <span className={`${styles.hpFill} ${ratio < 0.3 ? styles.hpLow : ratio < 0.6 ? styles.hpMid : ''}`} style={{ transform: `scaleX(${ratio})` }} />
      </div>
      {stats && <StatPills stats={stats} />}
      <div className={styles.teamSlots}>
        {ROLES.map((role) => team[role] && (
          <span key={role} className={role === 'JOKER' && jokerUsed ? styles.jokerSpent : ''}>
            <DuelCard card={team[role]!} size="xs" />
          </span>
        ))}
      </div>
    </div>
  );
}

const MOVE_LABELS: Record<JokerMove, string> = { KEEP: 'Garder', ATTACK: 'Attaque', PARRY: 'Parade' };

function HitLine({ who, hit, move, mine }: { who: string; hit: AssaultView['me']['hit']; move: JokerMove; mine: boolean }) {
  return (
    <div className={`${styles.hit} ${mine ? styles.hitMine : styles.hitFoe}`}>
      <span className={styles.hitWho}>{who}</span>
      <span className={styles.hitDetail}>
        dé ×{hit.dice.toFixed(2)}{hit.crit && <> · <b className={styles.crit}>CRITIQUE</b></>}
        {hit.blocked > 0 && <> · défense −{hit.blocked}</>}
        {move === 'ATTACK' && <> · joker +{hit.joker}</>}
        {hit.parried && <> · <b className={styles.parried}>PARÉ</b></>}
      </span>
      <span className={`${styles.dmg} ${hit.crit ? styles.dmgCrit : ''}`}>−{hit.damage}</span>
    </div>
  );
}

function AssaultCard({ a, foeName }: { a: AssaultView; foeName: string }) {
  return (
    <div className={`paper-log ${styles.assault}`} key={a.n}>
      <span className={styles.assaultTitle}>Assaut {a.n} / {ASSAULTS}</span>
      <HitLine who="Tu frappes" hit={a.me.hit} move={a.me.move} mine />
      <HitLine who={`${foeName} frappe`} hit={a.foe.hit} move={a.foe.move} mine={false} />
    </div>
  );
}

function StatDetails({ stats, title }: { stats: TeamStatsView; title: string }) {
  const kinds = { BASE: '', FAMILY: 'Famille · ', COMBO: 'Duo · ', ACTION: 'Action · ', WEAKNESS: 'Bête noire · ', CLAN: 'Clan · ', OUTSIDER: '' };
  return (
    <div className={styles.statDetail}>
      <strong>{title}</strong>
      <ul>
        {stats.lines.map((l, i) => (
          <li key={i} className={l.value < 0 || l.kind === 'WEAKNESS' ? styles.lineBad : l.kind !== 'BASE' ? styles.lineGood : ''}>
            <span>{kinds[l.kind]}{l.label}</span>
            <span>{l.stat === 'CRIT' ? '1er coup critique' : `${l.value > 0 ? '+' : ''}${l.value} ${l.stat === 'HP' ? 'PV' : l.stat}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Combat({ view, serverNow, busy, send, onRematch }: {
  view: DuelView; serverNow: number | null; busy: boolean; send: Send; onRematch: () => void;
}) {
  const last = view.assaults[view.assaults.length - 1];
  const finished = view.phase === 'FINISHED';
  // On laisse l'animation du dernier assaut se jouer avant d'annoncer le résultat.
  const showResult = finished && (!last || (serverNow !== null && serverNow >= last.at + 2600));
  const nextIsLast = view.assaults.length === ASSAULTS - 1;
  const introLeft = view.combatAt && serverNow !== null ? view.combatAt + TIMING.introMs - serverNow : 0;
  const total = view.assaults.length ? TIMING.decisionMs + TIMING.revealMs : TIMING.decisionMs + TIMING.introMs;

  return (
    <section className={styles.stage}>
      <Fighter player={view.foe} hp={view.hp.foe} maxHp={view.maxHp.foe} stats={view.stats?.foe ?? null} team={view.foeTeam} jokerUsed={view.joker.foeUsed} foe />

      <div className={styles.ring}>
        {last ? <AssaultCard key={last.n} a={last} foeName={view.foe.name} />
          : <div className={`${styles.intro} ${styles.pop}`}><span className={styles.bigIcon}><Icon name="duel" size={52} /></span><strong>{introLeft > 0 ? 'Les équipes se jaugent…' : 'Premier assaut !'}</strong></div>}
      </div>

      <Fighter player={view.me} hp={view.hp.me} maxHp={view.maxHp.me} stats={view.stats?.me ?? null} team={view.team} jokerUsed={view.joker.used} />

      {!finished && (
        <div className={`kraft ${styles.jokerPanel}`} data-tab="Joker">
          {view.joker.canDecide ? (
            <>
              <p className={styles.jokerTitle}>
                Ton Joker pour l’assaut {view.assaults.length + 1} ?
                <small>Attaque : +{view.stats?.me.joker ?? 0} dégâts qui ignorent la défense. Parade : tu ne prends rien sur cet assaut.</small>
              </p>
              <Timer deadline={view.deadline} serverNow={serverNow} total={total} />
              <div className={styles.jokerBtns}>
                {!nextIsLast && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => send({ action: 'joker', move: 'KEEP' })}>Garder</button>}
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => send({ action: 'joker', move: 'ATTACK' })}><Icon name="duel" size={18} /> Attaque</button>
                <button className={`btn btn-sm ${styles.btnParry}`} disabled={busy} onClick={() => send({ action: 'joker', move: 'PARRY' })}><Icon name="badge" size={18} /> Parade</button>
              </div>
              {nextIsLast && <p className={styles.jokerNote}>Dernier assaut : sans réponse, ton Joker part en attaque.</p>}
            </>
          ) : (
            <p className={styles.status} aria-live="polite">
              {view.joker.used ? 'Joker joué. ' : view.joker.call ? `Choix : ${MOVE_LABELS[view.joker.call]}. ` : ''}
              {view.joker.foeUsed ? `${view.foe.name} a joué son Joker.` : view.joker.foeHasCalled ? `${view.foe.name} a décidé.` : `${view.foe.name} réfléchit…`}
            </p>
          )}
        </div>
      )}

      {view.stats && (
        <details className={styles.details}>
          <summary>Duos, bêtes noires et détail des stats</summary>
          <StatDetails stats={view.stats.me} title="Ton équipe" />
          <StatDetails stats={view.stats.foe} title={`Équipe de ${view.foe.name}`} />
        </details>
      )}

      {view.assaults.length > 1 && (
        <details className={styles.details}>
          <summary>Assauts précédents</summary>
          {view.assaults.slice(0, -1).map((a) => <AssaultCard key={a.n} a={a} foeName={view.foe.name} />)}
        </details>
      )}

      {showResult && view.result && <Result view={view} busy={busy} onRematch={onRematch} />}
    </section>
  );
}

const REASON_TEXT = { KO: 'par K.O.', POINTS: 'aux points', FORFEIT: 'par forfait', TIMEOUT: 'par absence', EXPIRED: '', DECLINED: '' } as const;

function Result({ view, busy, onRematch }: { view: DuelView; busy: boolean; onRematch: () => void }) {
  const r = view.result!;
  const title = r.outcome === 'WIN' ? 'Victoire' : r.outcome === 'LOSS' ? 'Défaite' : 'Match nul';
  return (
    <div className={styles.resultOverlay} role="dialog" aria-modal="true" aria-labelledby="duel-result">
      <div className={`${styles.result} ${styles[`result_${r.outcome}`]}`}>
        <span className={styles.resultKicker}>Procès-verbal · {view.me.name} contre {view.foe.name}</span>
        <h2 id="duel-result" className={styles.resultStamp}>{title}</h2>
        <p className={styles.resultReason}>
          {r.reason && REASON_TEXT[r.reason]}
          {r.reason === 'POINTS' && ` · ${Math.max(0, view.hp.me)} PV contre ${Math.max(0, view.hp.foe)}`}
        </p>
        <p className={styles.resultReward}>
          {r.reward > 0 ? <><Icon name="dust" size={22} style={{ '--acc': 'var(--neon-yellow)' } as CSSProperties} /> +{r.reward} poussière</>
            : r.outcome === 'LOSS' && r.reason === 'FORFEIT' ? 'Pas de poussière pour un abandon'
            : 'Pas de poussière : 4 duels récompensés par jour'}
        </p>
        {r.eggs.length > 0 && (
          <div className={`kraft ${styles.resultEgg}`} data-tab="Pièce à conviction">
            <strong><Icon name="egg" size={22} /> Easter egg ! Une carte secrète rejoint ta collection</strong>
            {r.eggs.map((c) => <DuelCard key={c.key} card={c} size="sm" flip />)}
          </div>
        )}
        <div className={styles.actions}>
          <Link href="/duel" className="btn btn-secondary">Salon</Link>
          <button className="btn btn-primary" onClick={onRematch} disabled={busy}>Revanche !</button>
        </div>
      </div>
    </div>
  );
}

function Cancelled({ view }: { view: DuelView }) {
  const reason = view.result?.reason;
  const text = reason === 'EXPIRED' ? 'L’invitation a expiré sans réponse.'
    : reason === 'DECLINED' ? 'Le défi a été annulé ou refusé.'
    : reason === 'TIMEOUT' ? 'Duel annulé : un joueur s’est absenté pendant le draft.'
    : 'Duel annulé avant le combat.';
  return (
    <section className={`${styles.stage} ${styles.pop}`}>
      <div className={styles.bigIcon} aria-hidden><Icon name="folder" size={64} /></div>
      <h2 className={styles.stageTitle}>Pas de duel cette fois</h2>
      <p className={social.muted}>{text}</p>
      <Link href="/duel" className="btn btn-primary">Salon des duels</Link>
    </section>
  );
}
