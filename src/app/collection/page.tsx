'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import styles from './collection.module.css';
import CardFrame, { CardData, CardRarity, CardType, LockedCardFrame } from '@/components/card/CardFrame';
import { useFeedback } from '@/components/ui/Feedback';

/** Ce que l'API dévoile d'une carte de l'album : rien d'autre tant qu'elle n'est pas possédée. */
interface AlbumCard { id: string; type: CardType; family: string | null }

interface CollectionItem {
  card: CardData & { loreAlbum: string; family?: string | null };
  rarity: CardRarity;
  mintNumber: number | null;
  maxMint: number | null;
  quantity: number;
  instances: string[];
  dustValue: number;
}

type ViewMode = 'all' | 'owned' | 'missing';
type CraftCosts = Partial<Record<CardRarity, number | null>>;

const RARITY_ORDER: CardRarity[] = ['COMMUNE', 'RARE', 'ULTRA_RARE', 'SHINY', 'GOLD'];
const RARITY_LABELS: Record<CardRarity, string> = { COMMUNE: 'Commune', RARE: 'Rare', ULTRA_RARE: 'Ultra Rare', SHINY: 'Shiny', GOLD: 'Gold' };

/** Atelier : dépense de la poussière pour fabriquer une carte précise dans la rareté voulue. */
function CraftPanel({ cardId, costs, dust, stock, ownedQty, crafting, error, onCraft }: {
  cardId: string;
  costs: CraftCosts;
  dust: number;
  stock: Record<string, number | null>;
  ownedQty: (cardId: string, rarity: CardRarity) => number;
  crafting: string | null;
  error: string | null;
  onCraft: (cardId: string, rarity: CardRarity) => void;
}) {
  return (
    <div className={styles.craftSection}>
      <div className={styles.craftHeader}>
        <span>🔨 FABRIQUER</span>
        <span className={styles.craftBalance}>Solde : {dust}✨</span>
      </div>
      {RARITY_ORDER.map(rarity => {
        const key = `${cardId}-${rarity}`;
        if (!(key in stock)) return null; // variante inexistante pour cette carte
        const cost = costs[rarity];
        const remaining = stock[key];
        const qty = ownedQty(cardId, rarity);
        const craftable = cost !== null && cost !== undefined;
        const soldOut = remaining === 0;
        const label = !craftable ? 'À tirer uniquement' : soldOut ? 'Épuisée' : dust < cost ? `${cost}✨` : `Fabriquer ${cost}✨`;
        return (
          <div key={rarity} className={styles.craftRow}>
            <div className={styles.craftRarity}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', display: 'inline-block', background: RARITY_FILTERS.find(r => r.id === rarity)?.color }} />
              {RARITY_LABELS[rarity]}
              <span className={styles.craftMeta}>
                {remaining === null ? '' : `${remaining} en stock`}{qty > 0 ? `${remaining === null ? '' : ' • '}possédée x${qty}` : ''}
              </span>
            </div>
            <button
              className={styles.craftBtn}
              disabled={!craftable || soldOut || dust < (cost ?? Infinity) || !!crafting}
              onClick={() => onCraft(cardId, rarity)}
              title={craftable && dust < cost ? `Il te manque ${cost - dust}✨` : undefined}
            >
              {crafting === key ? '...' : label}
            </button>
          </div>
        );
      })}
      {error && <div className={styles.craftError}>{error}</div>}
    </div>
  );
}

const TYPE_FILTERS: { id: CardType; label: string; icon: string }[] = [
  { id: 'PERSONNAGE', label: 'Persos', icon: '👤' },
  { id: 'LIEU', label: 'Lieux', icon: '📍' },
  { id: 'OBJET', label: 'Objets', icon: '🎒' },
  { id: 'SOUVENIR', label: 'Souvenirs', icon: '💭' },
  { id: 'REFERENCE', label: 'Refs', icon: '📖' },
];
const RARITY_FILTERS: { id: CardRarity; label: string; color: string }[] = [
  { id: 'COMMUNE', label: 'Commune', color: '#8c8c8c' },
  { id: 'RARE', label: 'Rare', color: '#4a7cc9' },
  { id: 'ULTRA_RARE', label: 'Ultra', color: '#9b59b6' },
  { id: 'SHINY', label: 'Shiny', color: '#c9a84c' },
  { id: 'GOLD', label: 'Gold', color: '#daa520' },
];

export default function CollectionPage() {
  const router = useRouter();
  const [activeTypes, setActiveTypes] = useState<CardType[]>([]);
  const [activeRarities, setActiveRarities] = useState<CardRarity[]>([]);
  const [activeFamilies, setActiveFamilies] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('all');
  const [selectedCard, setSelectedCard] = useState<CollectionItem | null>(null);
  const [collection, setCollection] = useState<CollectionItem[]>([]);
  const [allCards, setAllCards] = useState<AlbumCard[]>([]);
  const [missing, setMissing] = useState<AlbumCard[]>([]);
  const [stats, setStats] = useState({ totalCards: 0, uniqueCards: 0, totalInGame: 0 });
  const [loading, setLoading] = useState(true);
  const [dusting, setDusting] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [craftCosts, setCraftCosts] = useState<CraftCosts>({});
  const [dust, setDust] = useState(0);
  const [stock, setStock] = useState<Record<string, number | null>>({});
  const [crafting, setCrafting] = useState<string | null>(null);
  const [craftError, setCraftError] = useState<string | null>(null);
  const [lockedCard, setLockedCard] = useState<AlbumCard | null>(null);
  const { toast, confirm: confirmAction } = useFeedback();

  const applyCollection = (d: any) => {
    setCollection(d.collection||[]); setAllCards(d.allCards||[]); setMissing(d.missing||[]);
    setStats({ totalCards:d.stats?.totalCards||0, uniqueCards:d.stats?.uniqueCards||0, totalInGame:d.totalInGame||0 });
    setStock(Object.fromEntries((d.allVariants||[]).map((v:any)=> [`${v.cardId}-${v.rarity}`, v.remaining ?? null])));
    return (d.collection||[]) as CollectionItem[];
  };
  const reload = async () => {
    const [col, craft] = await Promise.all([
      fetch('/api/collection').then(r=>r.json()),
      fetch('/api/craft').then(r=>r.json()).catch(()=>null),
    ]);
    if (craft?.costs) { setCraftCosts(craft.costs); setDust(craft.dustBalance ?? 0); }
    return applyCollection(col);
  };

  useEffect(() => {
    reload().catch(()=>{}).finally(()=>setLoading(false));
  }, []);

  const ownedQty = (cardId: string, rarity: CardRarity) => collection.find(c => c.card.id === cardId && c.rarity === rarity)?.quantity ?? 0;

  const handleCraft = async (cardId: string, rarity: CardRarity) => {
    const cost = craftCosts[rarity];
    const ok = await confirmAction({
      title: `Fabriquer ${cardId} en ${RARITY_LABELS[rarity]} ?`,
      message: `Cela coûte ${cost} ✨ de poussière.`,
      confirmLabel: `Fabriquer (${cost} ✨)`,
    });
    if (!ok) return;
    setCrafting(`${cardId}-${rarity}`); setCraftError(null);
    try {
      const r = await fetch('/api/craft', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ cardId, rarity }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error);
      const fresh = await reload();
      setLockedCard(null);
      setSelectedCard(fresh.find(c => c.card.id === cardId && c.rarity === rarity) ?? null);
      toast.success(`${d.card?.name ?? cardId} fabriquée !`);
    } catch (e: any) { setCraftError(e.message || 'Erreur'); } finally { setCrafting(null); }
  };
  const closeModals = () => { setSelectedCard(null); setLockedCard(null); setCraftError(null); };

  const toggleType = (t: CardType) => setActiveTypes(prev => prev.includes(t) ? prev.filter(x=>x!==t) : [...prev, t]);
  const toggleRarity = (r: CardRarity) => setActiveRarities(prev => prev.includes(r) ? prev.filter(x=>x!==r) : [...prev, r]);
  const toggleFamily = (f: string) => setActiveFamilies(prev => prev.includes(f) ? prev.filter(x=>x!==f) : [...prev, f]);
  const clearFilters = () => { setActiveTypes([]); setActiveRarities([]); setActiveFamilies([]); setSearch(''); };
  const families = [...new Set(allCards.map(c => c.family).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b, 'fr'));
  const matchesFilters = (cardType: CardType, rarity: CardRarity | null, family: string | null | undefined) => {
    if (activeTypes.length > 0 && !activeTypes.includes(cardType)) return false;
    if (activeRarities.length > 0 && rarity && !activeRarities.includes(rarity)) return false;
    if (activeFamilies.length > 0 && (!family || !activeFamilies.includes(family))) return false;
    return true;
  };

  const progress = stats.totalInGame ? Math.round(((stats.totalInGame - missing.length) / stats.totalInGame) * 100) : 0;

  // Une carte non possédée ne se cherche que par son identifiant (pas de nom à deviner).
  const ownedOf = (id: string) => collection.find(col => col.card.id === id);
  const matchesSearch = (text: string) => !search || text.toLowerCase().includes(search.toLowerCase());
  const searchText = (c: AlbumCard) => {
    const owned = ownedOf(c.id);
    return owned ? `${owned.card.name} ${owned.card.title} ${c.id}` : c.id;
  };

  let display: any[] = [];
  if (viewMode==='owned') display = collection.filter(item=>{
    if(!matchesSearch(`${item.card.name} ${item.card.title} ${item.card.id} ${item.rarity}`)) return false;
    return matchesFilters(item.card.type, item.rarity, item.card.family);
  }).map(item=>({type:'owned', item}));
  else if (viewMode==='missing') {
    display = missing.filter(c=> matchesSearch(c.id) && matchesFilters(c.type, null, c.family))
      .map(c=>({type:'missingCard', card: c}));
  } else {
    display = allCards.filter(c=> matchesSearch(searchText(c)) && matchesFilters(c.type, null, c.family)).map(c=>{
      const owned = ownedOf(c.id);
      return owned ? {type:'owned', item:owned} : {type:'missingCard', card: c};
    });
  }

  const handleDust = async (item: CollectionItem) => {
    const ok = await confirmAction({
      title: `Recycler 1 ${item.card.name} ?`,
      message: `Le doublon est détruit et te rapporte ${item.dustValue} ✨. Tu gardes les autres exemplaires.`,
      confirmLabel: 'Recycler',
      danger: true,
    });
    if (!ok) return;
    const instanceId = item.instances[0];
    setDusting(instanceId);
    try{
      const r=await fetch('/api/collection/dust',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({instanceId})});
      const d=await r.json(); if(!r.ok) throw new Error(d.error);
      await reload();
      setSelectedCard(null);
      toast.success(`+${d.dustGained} ✨ de poussière`);
    }catch(e:any){ toast.error(e.message || 'Recyclage impossible'); } finally{ setDusting(null); }
  };

  if(loading) return <main className={styles.collectionPage}><header className={styles.header}><button className={styles.backBtn} onClick={()=>router.push('/')}>←</button><div className={styles.headerTitle}>Ma Collection</div></header><div className={styles.loading}>Chargement...</div></main>;

  return (
    <main className={styles.collectionPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={()=>router.push('/')} aria-label="Retour à l'accueil">←</button>
        <div className={styles.headerTitle}>Collection</div>
        <div className={styles.statsBadge}>{stats.totalInGame - missing.length}/{stats.totalInGame}</div>
      </header>

      <div className={styles.content}>
        <div style={{background:'white',borderRadius:16,padding:14,border:'1px solid rgba(26,22,18,0.08)',boxShadow:'0 2px 12px rgba(0,0,0,0.04)',marginBottom:12}}>
          <div style={{display:'flex',justifyContent:'space-between',fontSize:'0.85rem',marginBottom:6}}>
            <strong>{stats.totalInGame - missing.length} / {stats.totalInGame} cartes</strong><span style={{color:'var(--color-text-muted)'}}>{stats.totalCards} exemplaires</span>
          </div>
          <div style={{height:10,background:'rgba(26,22,18,0.08)',borderRadius:999,overflow:'hidden'}}>
            <div style={{height:'100%',width:`${progress}%`,background:'linear-gradient(90deg, #c9a84c, #e8d48b)',borderRadius:999}}/>
          </div>
          <div style={{fontSize:'0.72rem',color:'var(--color-text-muted)',marginTop:6}}>
            {missing.length>0 ? <>Manquent : <strong>{missing.map(m=>m.id).join(', ')}</strong></> : <>🎉 Full set !</>}
          </div>
        </div>

        <div style={{display:'flex',gap:8,marginBottom:12}}>
          {(['all','owned','missing'] as ViewMode[]).map(m=>(
            <button key={m} onClick={()=>setViewMode(m)} className={`${styles.filterBtn} ${viewMode===m?styles.active:''}`} style={{flex:1,justifyContent:'center',display:'flex',gap:6,padding:'10px 8px',fontWeight:700}}>
              {m==='all' ? `📚 Album (${stats.totalInGame})` : m==='owned' ? `✅ Possédées (${stats.totalInGame - missing.length})` : `❓ Manquantes (${missing.length})`}
            </button>
          ))}
        </div>

        <input placeholder="Rechercher nom, titre, card_00x..." value={search} onChange={e=>setSearch(e.target.value)} style={{width:'100%',padding:'10px 14px',borderRadius:999,border:'1px solid rgba(26,22,18,0.12)',marginBottom:12,fontSize:'0.9rem'}}/>

        {families.length > 0 && (
          <div style={{marginBottom:8}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:6}}>
              <div style={{fontSize:'0.75rem',fontWeight:700,color:'var(--color-text-muted)',letterSpacing:'0.04em'}}>FAMILLE {activeFamilies.length>0 && `• ${activeFamilies.length}`}</div>
              {activeFamilies.length>0 && <button onClick={()=>setActiveFamilies([])} style={{fontSize:'0.7rem',color:'var(--color-accent-gold-dark)',textDecoration:'underline',background:'none',border:'none',cursor:'pointer'}}>Effacer</button>}
            </div>
            <div className={styles.filters} style={{marginBottom:0}}>
              {families.map(f=> {
                const on = activeFamilies.includes(f);
                const total = allCards.filter(c=>c.family===f).length;
                const owned = total - missing.filter(c=>c.family===f).length;
                return <button key={f} className={`${styles.filterBtn} ${on?styles.active:''}`} onClick={()=>toggleFamily(f)} style={on?{background:'var(--color-accent-gold-dark)',color:'white',borderColor:'var(--color-accent-gold-dark)'}:{}}>{f} <span style={{opacity:0.7}}>{owned}/{total}</span> {on?'✓':''}</button>
              })}
            </div>
          </div>
        )}

        <div style={{marginBottom:8}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:6}}>
            <div style={{fontSize:'0.75rem',fontWeight:700,color:'var(--color-text-muted)',letterSpacing:'0.04em'}}>TYPE {activeTypes.length>0 && `• ${activeTypes.length}`}</div>
            {activeTypes.length>0 && <button onClick={()=>setActiveTypes([])} style={{fontSize:'0.7rem',color:'var(--color-accent-gold-dark)',textDecoration:'underline',background:'none',border:'none',cursor:'pointer'}}>Effacer</button>}
          </div>
          <div className={styles.filters} style={{marginBottom:0}}>
            {TYPE_FILTERS.map(f=> {
              const on = activeTypes.includes(f.id);
              return <button key={f.id} className={`${styles.filterBtn} ${on?styles.active:''}`} onClick={()=>toggleType(f.id)} style={on?{background:'var(--color-text-primary)',color:'white',borderColor:'var(--color-text-primary)'}:{}}>{f.icon} {f.label} {on?'✓':''}</button>
            })}
          </div>
        </div>
        <div style={{marginBottom:8}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:6}}>
            <div style={{fontSize:'0.75rem',fontWeight:700,color:'var(--color-text-muted)',letterSpacing:'0.04em'}}>RARETÉ {activeRarities.length>0 && `• ${activeRarities.length}`}</div>
            {activeRarities.length>0 && <button onClick={()=>setActiveRarities([])} style={{fontSize:'0.7rem',color:'var(--color-accent-gold-dark)',textDecoration:'underline',background:'none',border:'none',cursor:'pointer'}}>Effacer</button>}
          </div>
          <div className={styles.filters}>
            {RARITY_FILTERS.map(f=> {
              const on = activeRarities.includes(f.id);
              return (
                <button key={f.id} className={`${styles.filterBtn} ${on?styles.active:''}`} onClick={()=>toggleRarity(f.id)} style={on?{background:f.color,borderColor:f.color,color:'white'}:{borderColor:`${f.color}40`}}>
                  <span style={{width:8,height:8,borderRadius:'50%',background:on?'white':f.color,display:'inline-block',marginRight:6}}/> {f.label} {on?'✓':''}
                </button>
              )
            })}
          </div>
        </div>
        {(activeTypes.length>0 || activeRarities.length>0 || activeFamilies.length>0 || search) && (
          <button onClick={clearFilters} style={{width:'100%',padding:'8px',borderRadius:999,border:'1px solid rgba(26,22,18,0.12)',background:'white',fontSize:'0.8rem',marginBottom:12}}>↺ Réinitialiser tous les filtres ({activeTypes.length+activeRarities.length+activeFamilies.length + (search?1:0)})</button>
        )}

        <div className={styles.grid}>
          {display.length===0 ? <div className={styles.emptyState}><p>Aucune carte.</p></div> : display.map((entry:any)=>{
            if(entry.type==='missingCard'){
              const c=entry.card as AlbumCard;
              return (
                <div key={`missCard-${c.id}`} className={styles.cardItem} style={{opacity:0.9,cursor:'pointer'}} onClick={()=>{ setCraftError(null); setLockedCard(c); }}>
                  <div style={{position:'relative'}}>
                    <LockedCardFrame size="small" />
                    <div style={{position:'absolute',inset:0,background:'rgba(17,14,12,0.55)',borderRadius:14,display:'flex',alignItems:'center',justifyContent:'center',flexDirection:'column',gap:4,border:'2px solid rgba(255,255,255,0.12)'}}>
                      <span style={{fontSize:'1.6rem'}}>🔒</span><span style={{fontSize:'0.7rem',fontWeight:800,color:'white'}}>{c.id}</span>
                    </div>
                  </div>
                  <div style={{textAlign:'center',marginTop:6}}><div style={{fontSize:'0.75rem',fontWeight:700,color:'var(--color-text-muted)'}}>???</div><div style={{fontSize:'0.6rem',color:'var(--color-text-muted)'}}>{c.id}</div></div>
                </div>
              );
            } else {
              const item=entry.item as any;
              return (
                <div key={item.instances[0]} className={styles.cardItem} onClick={()=>setSelectedCard(item)} style={{cursor:'pointer'}}>
                  {item.quantity>1 && <div className={styles.quantityBadge}>x{item.quantity}</div>}
                  <CardFrame card={item.card} rarity={item.rarity} mintNumber={item.mintNumber??undefined} maxMint={item.maxMint??undefined} size="small" isFlipped revealPhase="C" />
                  <div style={{textAlign:'center',marginTop:6,lineHeight:1.1}}><div style={{fontSize:'0.75rem',fontWeight:700,display:'flex',alignItems:'center',justifyContent:'center',gap:4}}>{item.card.name} <span style={{fontSize:'0.55rem',background: item.rarity==='SHINY'?'#fff7d4':item.rarity==='GOLD'?'#fff4b0':RARITY_FILTERS.find(r=>r.id===item.rarity)?.color || '#888',color: item.rarity==='SHINY'||item.rarity==='GOLD'?'#8b7634':'white',padding:'2px 5px',borderRadius:4,border: item.rarity==='SHINY'?'1px solid #c9a84c':item.rarity==='GOLD'?'1px solid #daa520':'none'}}>{item.rarity}</span></div><div style={{fontSize:'0.6rem',color:'var(--color-text-muted)'}}>{item.card.id} • {item.card.title}</div></div>
                </div>
              );
            }
          })}
        </div>
      </div>

      {lockedCard && (
        <div className={styles.modalOverlay} onClick={closeModals}>
          <div className={styles.modalContent} onClick={e=>e.stopPropagation()}>
            <button className={styles.closeBtn} onClick={closeModals}>✕</button>
            <div className={styles.modalCardSide}>
              <div className={styles.lockedPreview}>
                <LockedCardFrame size="large" />
                <div className={styles.lockedVeil}><span style={{fontSize:'2.4rem'}}>🔒</span><span>{lockedCard.id}</span></div>
              </div>
            </div>
            <div className={styles.modalInfoSide}>
              <span className={styles.infoRarity}>Carte verrouillée{lockedCard.family ? ` · ${lockedCard.family}` : ''}</span>
              <h2 className={styles.infoTitle}>???</h2>
              <p className={styles.infoSubtitle}>Tire-la dans un booster… ou fabrique-la avec ta poussière. Elle ne sera révélée qu’une fois obtenue.</p>
              <CraftPanel cardId={lockedCard.id} costs={craftCosts} dust={dust} stock={stock} ownedQty={ownedQty} crafting={crafting} error={craftError} onCraft={handleCraft} />
            </div>
          </div>
        </div>
      )}

      {selectedCard && (
        <div className={styles.modalOverlay} onClick={closeModals}>
          <div className={styles.modalContent} onClick={e=>e.stopPropagation()}>
            <button className={styles.closeBtn} onClick={closeModals}>✕</button>
            <div className={styles.modalCardSide}><CardFrame card={selectedCard.card} rarity={selectedCard.rarity} mintNumber={selectedCard.mintNumber??undefined} maxMint={selectedCard.maxMint??undefined} size="large" isFlipped revealPhase="C" /></div>
            <div className={styles.modalInfoSide}>
              <span className={styles.infoRarity}>{selectedCard.rarity.replace('_',' ')}</span>
              <h2 className={styles.infoTitle}>{selectedCard.card.name}</h2>
              <p className={styles.infoSubtitle}>{selectedCard.card.title} — {selectedCard.card.id}{selectedCard.card.family ? ` · ${selectedCard.card.family}` : ''}</p>
              <div className={styles.actionSection}><div className={styles.actionDesc}>{selectedCard.card.actionDescription}</div><div className={styles.actionScore}>{selectedCard.card.actionValue}</div></div>
              <div className={styles.loreSection}><div className={styles.loreLabel}>📜 Lore</div><div className={styles.loreText}>{selectedCard.card.loreAlbum}</div></div>
              {selectedCard.quantity>1 && <div className={styles.dustAction}><div className={styles.dustInfo}>x{selectedCard.quantity} — recycler 1 pour {selectedCard.dustValue}✨</div><button className={styles.dustBtn} onClick={()=>handleDust(selectedCard)} disabled={!!dusting}>{dusting?'...':'Recycler 1x'}</button></div>}
              <CraftPanel cardId={selectedCard.card.id} costs={craftCosts} dust={dust} stock={stock} ownedQty={ownedQty} crafting={crafting} error={craftError} onCraft={handleCraft} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
