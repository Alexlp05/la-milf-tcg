'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import styles from './collection.module.css';
import CardFrame, { CardData, CardRarity, CardType, MaskedCardFrame } from '@/components/card/CardFrame';
import { useFeedback } from '@/components/ui/Feedback';
import { Icon, type IconName } from '@/components/ui/Icon';
import { claimEgg } from '@/components/eggs/EggCelebration';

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

/** Carte non possédée mais visible : réservé aux admins. */
interface CardPreview {
  card: CardData & { loreAlbum: string; family?: string | null };
  variants: { rarity: CardRarity; illustrationUrl: string | null }[];
}

/** Un emplacement de l'album = une carte dans une rareté. */
type Slot = { owned: true; item: CollectionItem } | { owned: false; card: AlbumCard; rarity: CardRarity };

type ViewMode = 'all' | 'owned' | 'missing';
type CraftCosts = Partial<Record<CardRarity, number | null>>;

const RARITY_ORDER: CardRarity[] = ['COMMUNE', 'RARE', 'ULTRA_RARE', 'SHINY', 'GOLD'];
const RARITY_LABELS: Record<CardRarity, string> = { COMMUNE: 'Commune', RARE: 'Rare', ULTRA_RARE: 'Ultra Rare', SHINY: 'Shiny', GOLD: 'Gold' };

/** Atelier : dépense de la poussière pour fabriquer une carte précise dans la rareté voulue. */
function CraftPanel({ cardId, only, costs, dust, stock, ownedQty, crafting, error, onCraft }: {
  cardId: string;
  /** Emplacement masqué : ne propose que sa rareté, sans rien dire des autres versions. */
  only?: CardRarity;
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
        <span className={styles.craftTitle}><Icon name="hammer" size={20} /> Atelier</span>
        <span className={styles.craftBalance}>Solde : {dust}✨</span>
      </div>
      {(only ? [only] : RARITY_ORDER).map(rarity => {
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
              <span className={`rarity-dot rarity-${rarity}`} />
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

const TYPE_FILTERS: { id: CardType; label: string; icon: IconName }[] = [
  { id: 'PERSONNAGE', label: 'Persos', icon: 'profile' },
  { id: 'LIEU', label: 'Lieux', icon: 'pin' },
  { id: 'OBJET', label: 'Objets', icon: 'bag' },
  { id: 'SOUVENIR', label: 'Souvenirs', icon: 'bubble' },
  { id: 'REFERENCE', label: 'Refs', icon: 'lore' },
];
const RARITY_FILTERS: { id: CardRarity; label: string }[] = [
  { id: 'COMMUNE', label: 'Commune' },
  { id: 'RARE', label: 'Rare' },
  { id: 'ULTRA_RARE', label: 'Ultra' },
  { id: 'SHINY', label: 'Shiny' },
  { id: 'GOLD', label: 'Gold' },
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
  const [stats, setStats] = useState({ totalCards: 0, uniqueCards: 0, totalInGame: 0, secretsFound: 0, secretsTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [dusting, setDusting] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // Easter egg : certains mots tapés ici offrent une carte secrète (vérifiés par le serveur, jamais écrits dans le code).
  useEffect(() => {
    const word = search.trim();
    if (word.length < 4 || word.length > 40) return;
    const t = setTimeout(() => void claimEgg('code', word), 900);
    return () => clearTimeout(t);
  }, [search]);
  const [craftCosts, setCraftCosts] = useState<CraftCosts>({});
  const [dust, setDust] = useState(0);
  const [stock, setStock] = useState<Record<string, number | null>>({});
  const [crafting, setCrafting] = useState<string | null>(null);
  const [craftError, setCraftError] = useState<string | null>(null);
  const [lockedCard, setLockedCard] = useState<AlbumCard | null>(null);
  const [previews, setPreviews] = useState<Record<string, CardPreview>>({});
  const [lockedRarity, setLockedRarity] = useState<CardRarity>('COMMUNE');
  const [isAdmin, setIsAdmin] = useState(false);
  const [asPlayer, setAsPlayer] = useState(false); // admin : voir l'album masqué, comme un joueur
  const { toast, confirm: confirmAction } = useFeedback();

  const applyCollection = (d: any) => {
    setCollection(d.collection||[]); setAllCards(d.allCards||[]); setMissing(d.missing||[]); setPreviews(d.previews||{}); setIsAdmin(!!d.isAdmin);
    setStats({ totalCards:d.stats?.totalCards||0, uniqueCards:d.stats?.uniqueCards||0, totalInGame:d.totalInGame||0, secretsFound:d.secrets?.found||0, secretsTotal:d.secrets?.total||0 });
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
      title: `Fabriquer cette carte en ${RARITY_LABELS[rarity]} ?`,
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
  const matchesFilters = (cardType: CardType, rarity: CardRarity, family: string | null | undefined) => {
    if (activeTypes.length > 0 && !activeTypes.includes(cardType)) return false;
    if (activeRarities.length > 0 && !activeRarities.includes(rarity)) return false;
    if (activeFamilies.length > 0 && (!family || !activeFamilies.includes(family))) return false;
    return true;
  };

  const progress = stats.totalInGame ? Math.round(((stats.totalInGame - missing.length) / stats.totalInGame) * 100) : 0;

  /** Aperçu d'une carte manquante dans une rareté donnée. Null pour un joueur : il ne voit que l'emplacement masqué. */
  const previewOf = (id: string, wanted: CardRarity) => {
    const p = asPlayer ? null : previews[id];
    if (!p) return null;
    const variants = [...p.variants].sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
    const variant = variants.find(v => v.rarity === wanted) ?? variants[0];
    if (!variant) return null;
    return { card: { ...p.card, illustrationUrl: variant.illustrationUrl ?? undefined }, rarity: variant.rarity, rarities: variants.map(v => v.rarity) };
  };

  // Une carte non possédée ne se cherche que par son identifiant (pas de nom à deviner), sauf par un admin.
  const ownedOf = (id: string) => collection.find(col => col.card.id === id);
  const matchesSearch = (text: string) => !search || text.toLowerCase().includes(search.toLowerCase());
  const searchText = (c: AlbumCard) => {
    const owned = ownedOf(c.id);
    const known = owned?.card ?? (asPlayer ? null : previews[c.id]?.card);
    return known ? `${known.name} ${known.title} ${c.id}` : c.id;
  };

  const lockedPreview = lockedCard ? previewOf(lockedCard.id, lockedRarity) : null;

  // Album déplié : chaque rareté de chaque carte a son emplacement, rempli ou masqué.
  const slots: Slot[] = allCards.flatMap(card => RARITY_ORDER.flatMap((rarity): Slot[] => {
    const item = collection.find(c => c.card.id === card.id && c.rarity === rarity);
    if (item) return [{ owned: true, item }];
    return `${card.id}-${rarity}` in stock ? [{ owned: false, card, rarity }] : [];
  }));
  const missingSlots = slots.filter(s => !s.owned);
  const ownedSlots = slots.filter(s => s.owned);
  const missingByRarity = RARITY_ORDER
    .map(r => ({ rarity: r, count: missingSlots.filter(s => !s.owned && s.rarity === r).length }))
    .filter(x => x.count > 0);

  const display = (viewMode === 'owned' ? ownedSlots : viewMode === 'missing' ? missingSlots : slots).filter(s => s.owned
    ? matchesSearch(`${s.item.card.name} ${s.item.card.title} ${s.item.card.id} ${s.item.rarity}`) && matchesFilters(s.item.card.type, s.item.rarity, s.item.card.family)
    : matchesSearch(searchText(s.card)) && matchesFilters(s.card.type, s.rarity, s.card.family));

  const openLocked = (card: AlbumCard, rarity: CardRarity) => { setCraftError(null); setLockedRarity(rarity); setLockedCard(card); };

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

  if(loading) return <main className={styles.collectionPage}><header className={styles.header}><button className={styles.backBtn} onClick={()=>router.push('/')} aria-label="Retour à l'accueil"><Icon name="back" size={22} /></button><div className={styles.headerTitle}>Collection</div></header><div className={styles.loading}>Chargement...</div></main>;

  return (
    <main className={styles.collectionPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={()=>router.push('/')} aria-label="Retour à l'accueil"><Icon name="back" size={22} /></button>
        <div className={styles.headerTitle}>Collection</div>
        <div className={styles.statsBadge}>{stats.totalInGame - missing.length}/{stats.totalInGame}</div>
      </header>

      <div className={styles.content}>
        <div className={styles.progressPanel}>
          <div className={styles.progressHead}>
            <strong className="tape">{stats.totalInGame - missing.length} / {stats.totalInGame} fichés</strong><span className={styles.muted}>{ownedSlots.length}/{slots.length} versions{stats.secretsTotal > 0 && ` · ${stats.secretsFound}/${stats.secretsTotal} secrète${stats.secretsTotal > 1 ? 's' : ''}`}</span>
          </div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${progress}%` }} />
          </div>
          <div className={styles.progressNote}>
            {missingSlots.length>0 ? <>Il te manque : <strong>{missingByRarity.map(m=>`${m.count} ${RARITY_LABELS[m.rarity]}`).join(' · ')}</strong></> : <>Full set : toute la bande est fichée !</>}
          </div>
        </div>

        <div className={styles.viewModes}>
          {(['all','owned','missing'] as ViewMode[]).map(m=>(
            <button key={m} onClick={()=>setViewMode(m)} className={`${styles.filterBtn} ${styles.viewModeBtn} ${viewMode===m?styles.active:''}`}>
              {m==='all' ? `Album (${slots.length})` : m==='owned' ? `Possédées (${ownedSlots.length})` : `Manquantes (${missingSlots.length})`}
            </button>
          ))}
        </div>

        {isAdmin && (
          <button className={`${styles.filterBtn} ${styles.playerView} ${asPlayer?styles.active:''}`} onClick={()=>{ closeModals(); setAsPlayer(v=>!v); }} aria-pressed={asPlayer}>
            <Icon name="lock" size={16} /> Vue joueur {asPlayer?'✓':''}
          </button>
        )}

        <input className={styles.search} placeholder="Rechercher nom, titre, card_00x..." value={search} onChange={e=>setSearch(e.target.value)} aria-label="Rechercher une carte" />

        {families.length > 0 && (
          <div className={styles.filterGroup}>
            <div className={styles.filterGroupHead}>
              <div className={styles.filterGroupLabel}>FAMILLE {activeFamilies.length>0 && `• ${activeFamilies.length}`}</div>
              {activeFamilies.length>0 && <button onClick={()=>setActiveFamilies([])} className={styles.clearLink}>Effacer</button>}
            </div>
            <div className={`${styles.filters} ${styles.filtersTight}`}>
              {families.map(f=> {
                const on = activeFamilies.includes(f);
                const total = allCards.filter(c=>c.family===f).length;
                const owned = total - missing.filter(c=>c.family===f).length;
                return <button key={f} className={`${styles.filterBtn} ${on?styles.active:''}`} onClick={()=>toggleFamily(f)} aria-pressed={on}>{f} <span className={styles.filterCount}>{owned}/{total}</span> {on?'✓':''}</button>
              })}
            </div>
          </div>
        )}

        <div className={styles.filterGroup}>
          <div className={styles.filterGroupHead}>
            <div className={styles.filterGroupLabel}>TYPE {activeTypes.length>0 && `• ${activeTypes.length}`}</div>
            {activeTypes.length>0 && <button onClick={()=>setActiveTypes([])} className={styles.clearLink}>Effacer</button>}
          </div>
          <div className={`${styles.filters} ${styles.filtersTight}`}>
            {TYPE_FILTERS.map(f=> {
              const on = activeTypes.includes(f.id);
              return <button key={f.id} className={`${styles.filterBtn} ${on?styles.activeInk:''}`} onClick={()=>toggleType(f.id)} aria-pressed={on}><Icon name={f.icon} size={18} /> {f.label} {on?'✓':''}</button>
            })}
          </div>
        </div>
        <div className={styles.filterGroup}>
          <div className={styles.filterGroupHead}>
            <div className={styles.filterGroupLabel}>RARETÉ {activeRarities.length>0 && `• ${activeRarities.length}`}</div>
            {activeRarities.length>0 && <button onClick={()=>setActiveRarities([])} className={styles.clearLink}>Effacer</button>}
          </div>
          <div className={styles.filters}>
            {RARITY_FILTERS.map(f=> {
              const on = activeRarities.includes(f.id);
              return (
                <button key={f.id} className={`${styles.filterBtn} ${styles.rarityFilter} rarity-${f.id} ${on?styles.rarityOn:''}`} onClick={()=>toggleRarity(f.id)} aria-pressed={on}>
                  <span className="rarity-dot" /> {f.label} {on?'✓':''}
                </button>
              )
            })}
          </div>
        </div>
        {(activeTypes.length>0 || activeRarities.length>0 || activeFamilies.length>0 || search) && (
          <button onClick={clearFilters} className={styles.resetBtn}>↺ Réinitialiser tous les filtres ({activeTypes.length+activeRarities.length+activeFamilies.length + (search?1:0)})</button>
        )}

        <div className={styles.grid}>
          {display.length===0 ? <div className={styles.emptyState}><p>Aucune carte.</p></div> : display.map(slot=>{
            if(!slot.owned){
              const { card: c, rarity } = slot;
              const key = `${c.id}-${rarity}`;
              const chip = <span className={`rarity-chip rarity-chip-sm rarity-${rarity}`}>{RARITY_LABELS[rarity]}</span>;
              const preview = previewOf(c.id, rarity);
              if (preview) return (
                <div key={key} className={`${styles.cardItem} ${styles.cardItemMissing}`} onClick={()=>openLocked(c, rarity)}>
                  <div className={styles.lockedWrap}>
                    <CardFrame card={preview.card} rarity={preview.rarity} size="small" isFlipped revealPhase="DONE" />
                    <div className={styles.lockedBadge}><Icon name="lock" size={14} /><span>Pas encore</span></div>
                  </div>
                  <div className={styles.caption}><div className={styles.captionName}>{preview.card.name} {chip}</div><div className={styles.captionMeta}>{[c.id, preview.card.title].filter(Boolean).join(' • ')}</div></div>
                </div>
              );
              return (
                <div key={key} className={styles.cardItem} onClick={()=>openLocked(c, rarity)}>
                  <MaskedCardFrame rarity={rarity} type={c.type} size="small" />
                  <div className={styles.caption}><div className={styles.captionName}><span className={styles.captionMissing}>???</span> {chip}</div></div>
                </div>
              );
            } else {
              const { item } = slot;
              return (
                <div key={item.instances[0]} className={styles.cardItem} onClick={()=>setSelectedCard(item)}>
                  {item.quantity>1 && <div className={styles.quantityBadge}>x{item.quantity}</div>}
                  <CardFrame card={item.card} rarity={item.rarity} mintNumber={item.mintNumber??undefined} maxMint={item.maxMint??undefined} size="small" isFlipped revealPhase="DONE" />
                  <div className={styles.caption}><div className={styles.captionName}>{item.card.name} <span className={`rarity-chip rarity-chip-sm rarity-${item.rarity}`}>{RARITY_LABELS[item.rarity]}</span></div><div className={styles.captionMeta}>{[item.card.id, item.card.title].filter(Boolean).join(' • ')}</div></div>
                </div>
              );
            }
          })}
        </div>
      </div>

      {lockedCard && lockedPreview && (
        <div className={styles.modalOverlay} onClick={closeModals}>
          <div className={styles.modalContent} onClick={e=>e.stopPropagation()}>
            <button className={styles.closeBtn} onClick={closeModals} aria-label="Fermer"><Icon name="close" size={18} /></button>
            <div className={styles.modalCardSide}><CardFrame key={lockedPreview.rarity} card={lockedPreview.card} rarity={lockedPreview.rarity} size="large" isFlipped revealPhase="DONE" /></div>
            <div className={styles.modalInfoSide}>
              <span className={styles.infoRarity}>Aperçu · tu ne l’as pas encore</span>
              <h2 className={styles.infoTitle}>{lockedPreview.card.name}</h2>
              <p className={styles.infoSubtitle}>{[lockedPreview.card.title, lockedCard.id].filter(Boolean).join(' — ')}{lockedCard.family ? ` · ${lockedCard.family}` : ''}</p>
              <div className={styles.filters} role="group" aria-label="Rareté affichée">
                {lockedPreview.rarities.map(r => (
                  <button key={r} className={`${styles.filterBtn} ${styles.rarityFilter} rarity-${r} ${r===lockedPreview.rarity?styles.rarityOn:''}`} onClick={()=>setLockedRarity(r)} aria-pressed={r===lockedPreview.rarity}>
                    <span className="rarity-dot" /> {RARITY_LABELS[r]}
                  </button>
                ))}
              </div>
              <div className={styles.actionSection}><div className={styles.actionDesc}>{lockedPreview.card.actionDescription}</div><div className={styles.actionScore}>{lockedPreview.card.actionValue}</div></div>
              <div className={styles.loreSection}><div className={styles.loreLabel}><Icon name="lore" size={20} /> Lore</div><div className={styles.loreText}>{lockedPreview.card.loreAlbum}</div></div>
              <CraftPanel cardId={lockedCard.id} costs={craftCosts} dust={dust} stock={stock} ownedQty={ownedQty} crafting={crafting} error={craftError} onCraft={handleCraft} />
            </div>
          </div>
        </div>
      )}

      {lockedCard && !lockedPreview && (
        <div className={styles.modalOverlay} onClick={closeModals}>
          <div className={styles.modalContent} onClick={e=>e.stopPropagation()}>
            <button className={styles.closeBtn} onClick={closeModals} aria-label="Fermer"><Icon name="close" size={18} /></button>
            <div className={styles.modalCardSide}>
              <MaskedCardFrame rarity={lockedRarity} type={lockedCard.type} size="large" />
            </div>
            <div className={styles.modalInfoSide}>
              <span className={styles.infoRarity}>{RARITY_LABELS[lockedRarity]} · pas encore obtenue</span>
              <h2 className={styles.infoTitle}>???</h2>
              <p className={styles.infoSubtitle}>Tire-la dans un booster… ou fabrique-la avec ta poussière. Elle ne sera révélée qu’une fois obtenue.</p>
              <CraftPanel cardId={lockedCard.id} only={lockedRarity} costs={craftCosts} dust={dust} stock={stock} ownedQty={ownedQty} crafting={crafting} error={craftError} onCraft={handleCraft} />
            </div>
          </div>
        </div>
      )}

      {selectedCard && (
        <div className={styles.modalOverlay} onClick={closeModals}>
          <div className={styles.modalContent} onClick={e=>e.stopPropagation()}>
            <button className={styles.closeBtn} onClick={closeModals} aria-label="Fermer"><Icon name="close" size={18} /></button>
            <div className={styles.modalCardSide}><CardFrame card={selectedCard.card} rarity={selectedCard.rarity} mintNumber={selectedCard.mintNumber??undefined} maxMint={selectedCard.maxMint??undefined} size="large" isFlipped revealPhase="DONE" /></div>
            <div className={styles.modalInfoSide}>
              <span className={styles.infoRarity}>{RARITY_LABELS[selectedCard.rarity]}</span>
              <h2 className={styles.infoTitle}>{selectedCard.card.name}</h2>
              <p className={styles.infoSubtitle}>{[selectedCard.card.title, selectedCard.card.id].filter(Boolean).join(' — ')}{selectedCard.card.family ? ` · ${selectedCard.card.family}` : ''}</p>
              <div className={styles.actionSection}><div className={styles.actionDesc}>{selectedCard.card.actionDescription}</div><div className={styles.actionScore}>{selectedCard.card.actionValue}</div></div>
              <div className={styles.loreSection}><div className={styles.loreLabel}><Icon name="lore" size={20} /> Lore</div><div className={styles.loreText}>{selectedCard.card.loreAlbum}</div></div>
              {selectedCard.quantity>1 && <div className={styles.dustAction}><div className={styles.dustInfo}>x{selectedCard.quantity} — recycler 1 pour {selectedCard.dustValue}✨</div><button className={styles.dustBtn} onClick={()=>handleDust(selectedCard)} disabled={!!dusting}>{dusting?'...':'Recycler 1x'}</button></div>}
              <CraftPanel cardId={selectedCard.card.id} costs={craftCosts} dust={dust} stock={stock} ownedQty={ownedQty} crafting={crafting} error={craftError} onCraft={handleCraft} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
