'use client';
// Easter eggs : signaler un geste caché au serveur, et fêter la carte secrète trouvée.
import { useEffect, useState } from 'react';
import CardFrame, { type CardData, type CardRarity } from '@/components/card/CardFrame';
import { RARITY_LABELS } from '@/lib/game-constants';
import styles from './eggs.module.css';

interface FoundCard {
  trigger?: string;
  instanceId: string;
  rarity: CardRarity;
  mintNumber: number | null;
  maxMint: number | null;
  card: CardData;
}

const EVENT = 'milf:egg';

/** Signale un geste caché. La célébration s'affiche d'elle-même ; renvoie vrai si une carte vient d'être gagnée. */
export async function claimEgg(trigger: string, code?: string): Promise<boolean> {
  try {
    const r = await fetch('/api/eggs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trigger, code }) });
    if (!r.ok) return false;
    const { found } = (await r.json()) as { found: FoundCard[] };
    if (!found?.length) return false;
    window.dispatchEvent(new CustomEvent(EVENT, { detail: found.map((f) => ({ ...f, trigger })) }));
    return true;
  } catch {
    return false; // Silencieux : un easter egg raté ne doit rien afficher.
  }
}

/** Fenêtre de célébration, montée une fois pour toute l'app. */
export function EggCelebration() {
  const [queue, setQueue] = useState<FoundCard[]>([]);
  useEffect(() => {
    const onFound = (e: Event) => setQueue((q) => [...q, ...((e as CustomEvent<FoundCard[]>).detail ?? [])]);
    window.addEventListener(EVENT, onFound);
    return () => window.removeEventListener(EVENT, onFound);
  }, []);

  const current = queue[0];
  if (!current) return null;
  const album = current.trigger === 'album';
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="egg-title">
      <div className={styles.burst} aria-hidden />
      <div className={styles.box}>
        <p className={`tape ${styles.kicker}`}>{album ? 'Album complet !' : 'Easter egg trouvé !'}</p>
        <h2 id="egg-title" className={styles.title}>{album ? 'Toute la bande est là' : 'Une carte secrète rejoint ta collection'}</h2>
        <div className={styles.card}>
          <CardFrame card={current.card} rarity={current.rarity} mintNumber={current.mintNumber ?? undefined} maxMint={current.maxMint ?? undefined} isFlipped revealPhase="DONE" />
        </div>
        <p className={styles.note}>
          <strong>{current.card.name}</strong> en {RARITY_LABELS[current.rarity]}. {album ? 'Elle ne sort d’aucun booster : il fallait les avoir toutes.' : 'Introuvable en booster : garde le secret… ou pas.'}
        </p>
        <button className="btn btn-primary" onClick={() => setQueue((q) => q.slice(1))} autoFocus>Génial !</button>
      </div>
    </div>
  );
}

/** Zone qui déclenche un easter egg après `taps` appuis rapprochés (moins de 1,5 s entre deux). */
export function SecretTaps({ trigger, taps, children, className }: { trigger: string; taps: number; children: React.ReactNode; className?: string }) {
  const [count, setCount] = useState({ n: 0, at: 0 });
  const onTap = (e: React.PointerEvent) => {
    const now = e.timeStamp;
    const n = now - count.at < 1500 ? count.n + 1 : 1;
    setCount({ n: n >= taps ? 0 : n, at: now });
    if (n >= taps) void claimEgg(trigger);
  };
  return <span className={className} onPointerUp={onTap}>{children}</span>;
}
