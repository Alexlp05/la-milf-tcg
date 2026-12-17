'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import styles from './shop.module.css';
import { PackOdds, RARITY_LABELS, Weights, describeOdds, hitChance, toPercentages } from '@/lib/game-constants';
import { useFeedback } from '@/components/ui/Feedback';
import { EvidenceBag } from '@/components/brand/EvidenceBag';
import { Icon } from '@/components/ui/Icon';

/** « 2 × Commune » si une seule rareté possible, sinon « 2 cartes (Commune 90 % · Rare 10 %) ». */
const slotsLabel = (w: Weights, n: number) => {
  const p = toPercentages(w);
  return p.length === 1 ? `${n} × ${RARITY_LABELS[p[0][0]]}` : `${n} cartes (${describeOdds(w)})`;
};

export default function ShopPage(){
  const router = useRouter();
  const { status } = useSession();
  const [dust, setDust] = useState<number>(0);
  const [costs, setCosts] = useState({ STANDARD:100, PREMIUM:500 });
  const [odds, setOdds] = useState<PackOdds | null>(null);
  const [pityThreshold, setPityThreshold] = useState<number | null>(null);
  const [buying, setBuying] = useState<string|null>(null);
  const { toast } = useFeedback();

  useEffect(()=>{
    fetch('/api/me').then(r=>r.json()).then(d=> setDust(d.user?.dustBalance ?? 0)).catch(()=>{});
    fetch('/api/shop/buy').then(r=>r.json()).then(d=> {
      if (d.costs) setCosts(d.costs);
      if (d.odds) setOdds(d.odds);
      if (d.pityThreshold) setPityThreshold(d.pityThreshold);
    }).catch(()=>{});
  },[]);

  const buy = async (type:'STANDARD'|'PREMIUM')=>{
    setBuying(type);
    try {
      const r = await fetch('/api/shop/buy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packType:type,count:1})});
      const d = await r.json();
      if (!r.ok) toast.error(d.error || 'Achat impossible');
      else { setDust(d.dustBalance); toast.success(`Booster ${type==='PREMIUM' ? 'Premium' : 'Standard'} ajouté (−${d.cost} ✨)`); }
    } catch { toast.error('Connexion perdue, réessaie'); }
    finally { setBuying(null); }
  };

  if (status==='loading') return <div className="page-center"><div className="spinner"/></div>;
  if (status==='unauthenticated') { router.replace('/login'); return null; }

  return (
    <main className={styles.shopPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={()=>router.push('/')} aria-label="Retour à l'accueil"><Icon name="back" size={22} /></button>
        <h1 className={styles.headerTitle}>Boutique</h1>
        <div className={styles.dustBadge}><Icon name="dust" size={22} title="Poussière" />{dust}</div>
      </header>
      <div className={styles.content}>
        <p className={styles.hint}>Dépense ta poussière obtenue en recyclant des doublons. Pour viser une carte précise, fabrique-la depuis ta <Link href="/collection" className={styles.hintLink}>Collection</Link>.</p>
        <div className={styles.grid}>
          <div className={`${styles.shopCard} ${styles.standard}`}>
            <EvidenceBag tone="standard" size={92} className={styles.cardIcon} />
            <h3>Booster Standard</h3>
            <p>
              {odds ? <>3 cartes : {slotsLabel(odds.slot12, 2)} + 1 carte bonus<span className={styles.odds}>Bonus : {describeOdds(odds.slot3)}</span></> : '3 cartes'}
            </p>
            {pityThreshold && <p className={styles.pity}><Icon name="target" size={16} /> Ultra Rare ou mieux garanti au plus tard tous les {pityThreshold} boosters</p>}
            <div className={styles.price}><Icon name="dust" size={30} />{costs.STANDARD}</div>
            <button className={`btn btn-primary ${styles.buyBtn}`} onClick={()=>buy('STANDARD')} disabled={buying==='STANDARD' || dust < costs.STANDARD}>{buying==='STANDARD'?'Achat...': dust < costs.STANDARD ? 'Pas assez' : 'Acheter 1'}</button>
          </div>
          <div className={`${styles.shopCard} ${styles.premium}`}>
            <EvidenceBag tone="premium" size={92} className={styles.cardIcon} />
            <h3>Booster Premium</h3>
            <p>
              {odds ? <>{hitChance(odds.premium) >= 100 ? '2 cartes holographiques' : '2 cartes'}<span className={styles.odds}>Chacune : {describeOdds(odds.premium)}</span></> : '2 cartes'}
            </p>
            <div className={styles.price}><Icon name="dust" size={30} />{costs.PREMIUM}</div>
            <button className={`btn btn-premium ${styles.buyBtn}`} onClick={()=>buy('PREMIUM')} disabled={buying==='PREMIUM' || dust < costs.PREMIUM}>{buying==='PREMIUM'?'Achat...': dust < costs.PREMIUM ? 'Pas assez' : 'Acheter 1'}</button>
          </div>
        </div>
        {odds && <p className={styles.note}>Une version numérotée épuisée est retirée du tirage : les taux se répartissent alors sur les raretés restantes.</p>}
        <div className={styles.actions}>
          <button className={styles.linkBtn} onClick={()=>router.push('/open-pack')}>Ouvrir mes boosters →</button>
          <button className={styles.linkBtn} onClick={()=>router.push('/collection')}>Voir collection →</button>
        </div>
      </div>
    </main>
  );
}
