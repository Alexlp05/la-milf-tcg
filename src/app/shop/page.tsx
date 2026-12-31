'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import styles from './shop.module.css';
import { RARITY_LABELS, describeOdds, formatPercent } from '@/lib/game-constants';
import { packAverage, packHitChance, type PackDef, type PackKey } from '@/lib/packs';
import { useFeedback } from '@/components/ui/Feedback';
import { EvidenceBag } from '@/components/brand/EvidenceBag';
import { Icon } from '@/components/ui/Icon';

/** « 2 Commune · 1,6 Rare · 0,4 Ultra Rare » : ce qu'un booster donne en moyenne. */
const averageLabel = (p: PackDef) => packAverage(p).filter(([, n]) => n >= 0.1)
  .map(([r, n]) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${RARITY_LABELS[r]}`).join(' · ');

export default function ShopPage() {
  const router = useRouter();
  const { status } = useSession();
  const [dust, setDust] = useState(0);
  const [packs, setPacks] = useState<PackDef[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pityThreshold, setPityThreshold] = useState<number | null>(null);
  const [buying, setBuying] = useState<PackKey | null>(null);
  const { toast } = useFeedback();

  useEffect(() => {
    fetch('/api/me').then((r) => r.json()).then((d) => setDust(d.user?.dustBalance ?? 0)).catch(() => {});
    fetch('/api/shop/buy').then((r) => r.json()).then((d) => {
      if (!d.packs) return setFailed(true);
      setPacks(d.packs);
      setPityThreshold(d.pityThreshold ?? null);
    }).catch(() => setFailed(true));
  }, []);

  const buy = async (pack: PackDef) => {
    setBuying(pack.key);
    try {
      const r = await fetch('/api/shop/buy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packType: pack.key, count: 1 }) });
      const d = await r.json();
      if (!r.ok) toast.error(d.error || 'Achat impossible');
      else { setDust(d.dustBalance); toast.success(`Booster ${pack.name} ajouté (−${d.cost} ✨)`); }
    } catch { toast.error('Connexion perdue, réessaie'); }
    finally { setBuying(null); }
  };

  if (status === 'loading') return <div className="page-center"><div className="spinner" /></div>;
  if (status === 'unauthenticated') { router.replace('/login'); return null; }

  return (
    <main className={styles.shopPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={() => router.push('/')} aria-label="Retour à l'accueil"><Icon name="back" size={22} /></button>
        <h1 className={styles.headerTitle}>Boutique</h1>
        <div className={styles.dustBadge}><Icon name="dust" size={22} title="Poussière" />{dust}</div>
      </header>
      <div className={styles.content}>
        <p className={styles.hint}>La poussière vient de tes doublons recyclés et de tes duels. Pour viser une carte précise, fabrique-la depuis ta <Link href="/collection" className={styles.hintLink}>Collection</Link>.</p>
        {pityThreshold && <p className={styles.pity}><Icon name="target" size={16} /> Une Ultra Rare ou mieux au plus tard tous les {pityThreshold} boosters</p>}
        {!packs ? <p className={styles.note}>{failed ? 'Boutique injoignable, réessaie dans un instant.' : 'Ouverture du guichet…'}</p> : (
          <div className={styles.grid}>
            {packs.map((p) => {
              const chance = packHitChance(p);
              const short = dust < (p.cost ?? Infinity);
              return (
                <div key={p.key} className={`${styles.shopCard} ${styles[p.tone] ?? ''}`}>
                  <EvidenceBag tone={p.tone} size={84} className={styles.cardIcon} />
                  <div className={styles.shopInfo}>
                    <h3>{p.name}</h3>
                    <p>{p.tagline}</p>
                    <p className={styles.promise}>{p.slots.length} cartes · {chance >= 99.5 ? 'Ultra Rare ou mieux garantie' : `${formatPercent(chance)} de chance d’Ultra Rare ou mieux`}</p>
                    <details className={styles.odds}>
                      <summary>Le détail des taux</summary>
                      <p>En moyenne : {averageLabel(p)}</p>
                      <ol>{p.slots.map((w, i) => <li key={i}>{describeOdds(w)}</li>)}</ol>
                    </details>
                  </div>
                  <button className={`btn ${p.tone === 'premium' ? 'btn-premium' : 'btn-primary'} ${styles.buyBtn}`} onClick={() => buy(p)} disabled={!!buying || short}>
                    {buying === p.key ? 'Achat…' : <><Icon name="dust" size={22} /> {p.cost}{short ? ` · il te manque ${(p.cost ?? 0) - dust}` : ''}</>}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {packs && <p className={styles.note}>Les cartes que tu n’as pas encore sortent plus souvent que celles que tu as déjà. Une version numérotée épuisée quitte le tirage.</p>}
        <div className={styles.actions}>
          <button className={styles.linkBtn} onClick={() => router.push('/open-pack')}>Ouvrir mes boosters →</button>
          <button className={styles.linkBtn} onClick={() => router.push('/collection')}>Voir ma collection →</button>
        </div>
      </div>
    </main>
  );
}
