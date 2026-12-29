'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { EvidenceBag, type BagTone } from '@/components/brand/EvidenceBag';
import { Icon } from '@/components/ui/Icon';
import styles from './open-pack.module.css';
import CardFrame, { CardData, CardRarity, RevealPhase } from '@/components/card/CardFrame';
import { PackOdds, RARITY_LABELS, formatPercent, hitChance } from '@/lib/game-constants';

/** Ligne d'info d'un booster, calculée sur les taux réellement en vigueur. */
function packMeta(packType: BoosterPack['packType'], odds: PackOdds | null): string {
  if (packType === 'PREMIUM') {
    if (!odds) return '2 cartes';
    const chance = hitChance(odds.premium);
    return chance >= 100 ? '2 cartes • Ultra Rare ou mieux garanti' : `2 cartes • ${formatPercent(chance)} d’Ultra Rare ou mieux chacune`;
  }
  const base = packType === 'WELCOME' ? '3 cartes • offert' : '3 cartes';
  return odds ? `${base} • ${formatPercent(hitChance(odds.slot3))} d’Ultra Rare ou mieux` : base;
}

interface PulledCard {
  instanceId: string;
  card: CardData & { loreAlbum: string };
  rarity: CardRarity;
  mintNumber?: number;
  maxMint?: number;
  dustValue: number;
}
interface BoosterPack { id: string; packType: 'STANDARD' | 'PREMIUM' | 'WELCOME'; }

type PackState = 'SELECTING' | 'TEARING' | 'PILE' | 'FINISHED';

/** Titre néon de la révélation, et couleur du tube, selon la rareté. */
const REVEAL: Record<CardRarity, { title: string; neon: string }> = {
  COMMUNE: { title: 'Suspect identifié', neon: '#c9c2d2' },
  RARE: { title: 'Suspect fiché', neon: '#4aa8ff' },
  ULTRA_RARE: { title: 'Gros poisson', neon: '#ff3d8b' },
  SHINY: { title: 'Avis de recherche', neon: '#d8f6ff' },
  GOLD: { title: 'Exemplaire en or', neon: '#ffc531' },
};
const BAG_TONE: Record<BoosterPack['packType'], BagTone> = { STANDARD: 'standard', PREMIUM: 'premium', WELCOME: 'welcome' };
const CONFETTI = Array.from({ length: 22 }, (_, i) => i);

export default function OpenPackPage() {
  const router = useRouter();
  const [packState, setPackState] = useState<PackState>('SELECTING');
  const [packs, setPacks] = useState<BoosterPack[]>([]);
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pulledCards, setPulledCards] = useState<PulledCard[]>([]);
  const [flipped, setFlipped] = useState<boolean[]>([false,false,false]);
  const [phases, setPhases] = useState<RevealPhase[]>(['NONE','NONE','NONE']);
  const [active, setActive] = useState<number>(0);
  const [selectedFinished, setSelectedFinished] = useState<PulledCard | null>(null);
  const [pity, setPity] = useState<{ remaining: number; threshold: number; triggered?: boolean } | null>(null);
  const [odds, setOdds] = useState<PackOdds | null>(null);

  useEffect(() => {
    fetch('/api/boosters/open').then(r=>r.json()).then(d=> { setPacks(d.packs||[]); if (d.pity) setPity(d.pity); if (d.odds) setOdds(d.odds); }).catch(()=>{});
  }, []);

  const handleOpenPack = async () => {
    if (!selectedPackId || packState!=='SELECTING') return;
    setLoading(true); setError(null); setPackState('TEARING');
    try {
      const r = await fetch('/api/boosters/open',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packId:selectedPackId})});
      const d = await r.json();
      if (!r.ok) throw new Error(d.error||'Erreur');
      setPulledCards(d.cards);
      if (d.pity) setPity(d.pity);
      setFlipped(Array(d.cards.length).fill(false)); setPhases(Array(d.cards.length).fill('NONE')); setActive(0); setSelectedFinished(null);
      setTimeout(()=> setPackState('PILE'), 1100);
    } catch(e:any){ setError(e.message); setPackState('SELECTING'); }
    finally{ setLoading(false); }
  };

  // 1-tap : flip -> C, reste affiché jusqu'au tap suivant (contemplation ultra)
  const handlePileTap = () => {
    if (packState!=='PILE') return;
    const idx = active;
    if (phases[idx]==='C') {
      if (idx < pulledCards.length-1) setActive(idx+1);
      else setPackState('FINISHED');
      return;
    }
    if (!flipped[idx]) {
      const nf=[...flipped]; nf[idx]=true; setFlipped(nf);
      const np=[...phases]; np[idx]='C'; setPhases(np);
      // reste sur la carte jusqu'au prochain tap (pas d'auto)
    }
  };

  const packLabels: Record<string,string> = { STANDARD:'Standard', PREMIUM:'Premium', WELCOME:'Bienvenue' };
  const remainingPacks = packs.filter(p => p.id !== selectedPackId);

  return (
    <main className={styles.openPackPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={()=>router.push('/')} aria-label="Retour à l'accueil"><Icon name="back" size={22} /></button>
        <div className={styles.headerTitle}>Ouvrir un booster</div>
      </header>

      <div className={styles.stage} onClick={packState==='PILE' ? handlePileTap : undefined}>
        {/* Background immersif par rareté - ne s'affiche qu'une fois révélé, ne spoil pas avant */}
        {packState==='PILE' && flipped[active] && phases[active]==='C' && (
          <div className={`${styles.rarityBg} ${styles['bg'+pulledCards[active].rarity]}`} key={active}>
            {pulledCards[active].rarity==='GOLD' && <div className={styles.confetti} aria-hidden="true">{CONFETTI.map(i => <i key={i} style={{ left: `${(i*41)%100}%`, animationDuration: `${3+(i*.7)%3}s`, animationDelay: `${-((i*.53)%4)}s`, ['--dx' as string]: `${((i*23)%50)-25}px` }} />)}</div>}
          </div>
        )}
        <div className={styles.spotlight} />

        {packState==='SELECTING' && (
          <div className={styles.packSelection}>
            <h2 className={`${styles.selectionTitle} neon neon-buzz`}>Pièces à conviction</h2>
            {pity && (
              <div className={styles.pityNote}>
                <Icon name="target" size={18} /> Ultra Rare ou mieux garantie {pity.remaining <= 1 ? 'au prochain booster' : `d’ici ${pity.remaining} boosters`}
              </div>
            )}
            {error && <div className={styles.error}>{error}</div>}
            {packs.length===0 ? <div className={styles.emptyState}><p>Aucun booster disponible.</p><p className={styles.emptySub}>Demande à un admin via /admin</p></div> : (
              <div className={styles.packList}>
                {packs.map(p=>{
                  const typeClass = p.packType==='PREMIUM' ? styles.packPremium : p.packType==='WELCOME' ? styles.packWelcome : '';
                  const meta = packMeta(p.packType, odds);
                  return (
                    <button key={p.id} className={`${styles.packOption} ${typeClass} ${selectedPackId===p.id?styles.selected:''}`} onClick={()=>setSelectedPackId(p.id)} disabled={loading}>
                      <EvidenceBag tone={BAG_TONE[p.packType]} size={44} className={styles.optionIcon} />
                      <div className={styles.optionInfo}><div className={styles.optionTitle}>{packLabels[p.packType]}</div><div className={styles.optionId}>#{p.id.slice(0,8)}</div><div className={styles.optionMeta}>{meta}</div></div>
                      {selectedPackId===p.id ? <div className={styles.checkmark}>✓</div> : <div className={styles.chooseTag}>Choisir</div>}
                    </button>
                  );
                })}
              </div>
            )}
            {selectedPackId && <button className={styles.openBtn} onClick={handleOpenPack} disabled={loading}>{loading?'Ouverture…':'Ouvrir le scellé'}</button>}
          </div>
        )}

        {packState==='TEARING' && (
          <div className={`${styles.packContainer} ${styles.packTearing}`}>
            <div className={styles.boosterPack}><EvidenceBag tone={BAG_TONE[packs.find(p=>p.id===selectedPackId)?.packType || 'STANDARD']} size={190} className={styles.packBag} /><div className={styles.packTitle}>{selectedPackId ? packLabels[packs.find(p=>p.id===selectedPackId)?.packType || 'STANDARD'] : 'Standard'}</div><div className={styles.packInstruction}>Ouverture du scellé…</div></div>
          </div>
        )}

        {packState==='PILE' && (
          <>
            <div className={styles.revealTop} aria-live="polite">
              {flipped[active] && phases[active]==='C'
                ? <b className="neon" style={{ ['--c' as string]: REVEAL[pulledCards[active].rarity].neon }}>{REVEAL[pulledCards[active].rarity].title}</b>
                : <b className="neon neon-cyan">Pièce n°{active+1}</b>}
              <small>Fiche {active+1} sur {pulledCards.length}{flipped[active] ? ` · ${RARITY_LABELS[pulledCards[active].rarity]}${pulledCards[active].mintNumber ? ` ${String(pulledCards[active].mintNumber).padStart(2,'0')}/${String(pulledCards[active].maxMint).padStart(2,'0')}` : ''}` : ''}</small>
            </div>
            <div className={styles.pileContainer}>
              {pulledCards.map((pull,i)=>{
                const isActive = i===active;
                const isDone = phases[i]==='C';
                const isBehind = i < active;
                const offset = isBehind ? (active - i)*14 : 0;
                return (
                  <div
                    key={pull.instanceId}
                    className={`${styles.pileCard} ${isActive?styles.pileActive:''} ${isDone?styles.pileDone:''} ${isBehind?styles.pileBehind:''}`}
                    style={{
                      zIndex: isActive ? 20 : 10 - i,
                      // Cartes déjà vues : elles restent derrière, en éventail vers la gauche.
                      transform: isBehind
                        ? `translate(-50%,-50%) translateX(${-offset*1.6}px) translateY(${offset*0.3}px) rotate(${-5-(active-i)*4}deg) scale(0.9)`
                        : isActive
                          ? `translate(-50%,-50%) scale(1.06)`
                          : `translate(-50%,-50%) translateX(${ (i-active)*18}px) rotate(${(i-active)*4}deg)`,
                      opacity: isBehind ? 0.85 : 1,
                    }}
                    onClick={e=>{ e.stopPropagation(); if(isActive) handlePileTap(); }}
                  >
                    {(pull as any).isNewVariant && isActive && flipped[i] && (
                      <div className={styles.newBanner}>Nouveau !</div>
                    )}
                    <CardFrame
                      card={pull.card}
                      rarity={pull.rarity}
                      mintNumber={pull.mintNumber}
                      maxMint={pull.maxMint}
                      isFlipped={flipped[i]}
                      revealPhase={phases[i]}
                      onClick={isActive ? handlePileTap : undefined}
                    />
                  </div>
                );
              })}
            </div>
            {/* hint déplacé dans controls pour ne plus masquer l'illustration */}
          </>
        )}

        {packState==='FINISHED' && (
          <>
            <div className={styles.finishedGrid}>
              {pulledCards.map(p=>(
                <div key={p.instanceId} className={styles.finishedCard} onClick={()=>setSelectedFinished(p)}>
                  <CardFrame card={p.card} rarity={p.rarity} mintNumber={p.mintNumber} maxMint={p.maxMint} isFlipped revealPhase="DONE" size="small" />
                  {(p as any).isNewVariant && <span className={styles.newTag}>NOUVEAU</span>}
                </div>
              ))}
            </div>
            {selectedFinished && (
              <div className={styles.detailOverlay} onClick={()=>setSelectedFinished(null)}>
                <div className={styles.detailPanel} onClick={e=>e.stopPropagation()}>
                  <div className={styles.detailCard}><CardFrame card={selectedFinished.card} rarity={selectedFinished.rarity} mintNumber={selectedFinished.mintNumber} maxMint={selectedFinished.maxMint} size="large" isFlipped revealPhase="DONE" /></div>
                  <div className={styles.detailInfo}>
                    <span className={`rarity-chip rarity-${selectedFinished.rarity}`}>{RARITY_LABELS[selectedFinished.rarity]}</span>
                    <h2 className={styles.detailName}>{selectedFinished.card.name}</h2>
                    <p className={styles.detailTitle}>{[selectedFinished.card.title, selectedFinished.card.id].filter(Boolean).join(' — ')}</p>
                    <p className={styles.detailAction}>{selectedFinished.card.actionDescription} <strong>({selectedFinished.card.actionValue})</strong></p>
                    <div className={styles.detailLore}><div className={styles.detailLoreLabel}><Icon name="lore" size={18} /> Lore</div><div className={styles.detailLoreText}>{selectedFinished.card.loreAlbum}</div></div>
                    <button onClick={()=>setSelectedFinished(null)} className={styles.detailClose}>Fermer</button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className={styles.controls}>
        {packState==='PILE' && (
          <div className={styles.controlStack}>
            <div className={styles.tapHint}>
              { !flipped[active] ? 'Tape la carte pour révéler' : phases[active]==='C' && active < pulledCards.length-1 ? 'Carte suivante →' : phases[active]==='C' ? 'Dernière ! Tape pour terminer' : '...'}
            </div>
            <span className={styles.pips} aria-label={`Carte ${active+1} sur ${pulledCards.length}`}>{pulledCards.map((p,i)=><i key={p.instanceId} className={i===active ? styles.pipOn : i<active ? styles.pipDone : ''} />)}</span>
          </div>
        )}
        {packState==='FINISHED' && (
          <div className={`${styles.controlStack} ${styles.controlStackWide}`}>
            {pity?.triggered && <div className={styles.pityTriggered}><Icon name="target" size={18} /> Garantie anti-malchance déclenchée !</div>}
            <div className={styles.controlRow}>
              {remainingPacks.length>0 && <button className={styles.finishBtn} onClick={()=>{ setPacks(remainingPacks); setPackState('SELECTING'); setSelectedPackId(null); setPulledCards([]); }}>Booster suivant ({remainingPacks.length})</button>}
              <button className={`${styles.finishBtn} ${remainingPacks.length>0 ? styles.finishBtnAlt : ''}`} onClick={()=>router.push('/collection')}>Voir la collection</button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
