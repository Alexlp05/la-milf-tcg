'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from './collection.module.css';
import CardFrame, { CardRarity, MaskedCardFrame } from '@/components/card/CardFrame';
import { useFeedback } from '@/components/ui/Feedback';
import { Icon } from '@/components/ui/Icon';
import { claimEgg } from '@/components/eggs/EggCelebration';
import { albumOf, albumRank, cardNumber } from '@/lib/albums';
import { RARITY_LABELS, RARITY_ORDER } from '@/lib/game-constants';
import CardSheet from './CardSheet';
import { bestOf, extrasOf, type AlbumCard, type CardPreview, type CollectionItem, type CraftCosts, type DuelInfo, type Entry } from './types';

/** mine : chaque carte possédée une seule fois, dans sa plus belle version. variants : tout l'album, version par version. */
type View = 'mine' | 'variants';
const NO_FAMILY = 'Hors série';

/** Pastilles des versions d'une carte : pleine si on l'a, vide sinon. */
function VersionPips({ entry }: { entry: Entry }) {
  const label = entry.versions.map((v) => `${RARITY_LABELS[v.rarity]} ${v.item ? 'obtenue' : 'manquante'}`).join(', ');
  return (
    <span className={styles.pips} role="img" aria-label={label}>
      {entry.versions.map((v) => <i key={v.rarity} className={`rarity-dot rarity-${v.rarity} ${v.item ? '' : styles.pipOff}`} />)}
    </span>
  );
}

export default function CollectionPage() {
  const router = useRouter();
  const { toast, confirm: confirmAction } = useFeedback();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [collection, setCollection] = useState<CollectionItem[]>([]);
  const [allCards, setAllCards] = useState<AlbumCard[]>([]);
  const [stock, setStock] = useState<Record<string, number | null>>({});
  const [previews, setPreviews] = useState<Record<string, CardPreview>>({});
  const [duel, setDuel] = useState<Record<string, DuelInfo>>({});
  const [secrets, setSecrets] = useState({ found: 0, total: 0 });
  const [reward, setReward] = useState<{ unlocked: boolean } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [asPlayer, setAsPlayer] = useState(false); // admin : voir l'album masqué, comme un joueur
  const [craftCosts, setCraftCosts] = useState<CraftCosts>({});
  const [dust, setDust] = useState(0);

  const [view, setView] = useState<View>('mine');
  const [family, setFamily] = useState<string | null>(null);
  const [rarity, setRarity] = useState<CardRarity | null>(null);
  const [only, setOnly] = useState(false); // « Mes cartes » : les doublons ; « Toutes les variantes » : les manquantes
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<{ id: string; rarity: CardRarity } | null>(null);
  const [busy, setBusy] = useState(false);

  // Easter egg : certains mots tapés ici offrent une carte secrète (vérifiés par le serveur, jamais écrits dans le code).
  useEffect(() => {
    const word = search.trim();
    if (word.length < 4 || word.length > 40) return;
    const t = setTimeout(() => void claimEgg('code', word), 900);
    return () => clearTimeout(t);
  }, [search]);

  const reload = async () => {
    const [col, craft] = await Promise.all([
      fetch('/api/collection').then((r) => { if (!r.ok) throw new Error(); return r.json(); }),
      fetch('/api/craft').then((r) => r.json()).catch(() => null),
    ]);
    if (craft?.costs) { setCraftCosts(craft.costs); setDust(craft.dustBalance ?? 0); }
    setCollection(col.collection ?? []);
    setAllCards(col.allCards ?? []);
    setPreviews(col.previews ?? {});
    setDuel(col.duel ?? {});
    setIsAdmin(!!col.isAdmin);
    setSecrets(col.secrets ?? { found: 0, total: 0 });
    setReward(col.albumReward ?? null);
    setStock(Object.fromEntries((col.allVariants ?? []).map((v: { cardId: string; rarity: CardRarity; remaining: number | null }) => [`${v.cardId}-${v.rarity}`, v.remaining])));
    // Album complet : le serveur vérifie et offre la récompense, une seule fois.
    if (col.albumReward && !col.albumReward.unlocked && col.missing?.length === 0 && (await claimEgg('album'))) await reload();
  };
  useEffect(() => { reload().catch(() => setFailed(true)).finally(() => setLoading(false)); }, []);

  /** Une entrée par carte de l'album, avec toutes ses versions : celles que j'ai et celles qui manquent. */
  const entries = useMemo<Entry[]>(() => {
    const mine = new Map(collection.map((c) => [`${c.card.id}-${c.rarity}`, c]));
    return allCards
      .map((c) => ({
        ...c,
        number: cardNumber(c.id),
        versions: RARITY_ORDER.filter((r) => `${c.id}-${r}` in stock || mine.has(`${c.id}-${r}`)).map((r) => ({ rarity: r, item: mine.get(`${c.id}-${r}`) })),
      }))
      .sort((a, b) => albumRank(a.family) - albumRank(b.family) || a.id.localeCompare(b.id));
  }, [allCards, collection, stock]);

  const previewOf = (id: string) => (asPlayer ? undefined : previews[id]);
  const ownedCount = entries.filter(bestOf).length;
  const versions = entries.flatMap((e) => e.versions);
  const ownedVersions = versions.filter((v) => v.item).length;
  const progress = entries.length ? Math.round((ownedCount / entries.length) * 100) : 0;

  // Une carte jamais obtenue ne se cherche que par son numéro (rien à deviner), sauf par un admin.
  const query = search.trim().toLowerCase();
  const matches = (e: Entry) => {
    if (family && (e.family ?? NO_FAMILY) !== family) return false;
    if (rarity && !e.versions.some((v) => v.rarity === rarity && (view === 'variants' || v.item))) return false;
    if (view === 'mine' ? !bestOf(e) || (only && !extrasOf(e)) : only && e.versions.every((v) => v.item)) return false;
    if (!query) return true;
    const known = bestOf(e)?.card ?? previewOf(e.id)?.card;
    return `${known ? `${known.name} ${known.title}` : ''} ${e.number} n°${e.number}`.toLowerCase().includes(query);
  };
  const filtering = !!(family || rarity || only || query);
  const families = [...new Set(entries.map((e) => e.family ?? NO_FAMILY))];
  const sections = families
    .map((f) => {
      const all = entries.filter((e) => (e.family ?? NO_FAMILY) === f);
      return { family: f, hint: albumOf(f)?.hint, total: all.length, owned: all.filter(bestOf).length, shown: all.filter(matches) };
    })
    .filter((s) => s.shown.length > 0 || (view === 'mine' && !filtering));

  const openEntry = open ? entries.find((e) => e.id === open.id) : undefined;
  const switchView = (v: View) => { setView(v); setOnly(false); };
  const clearFilters = () => { setFamily(null); setRarity(null); setOnly(false); setSearch(''); };

  const handleCraft = async (cardId: string, r: CardRarity) => {
    const cost = craftCosts[r];
    if (!(await confirmAction({ title: `Fabriquer cette carte en ${RARITY_LABELS[r]} ?`, message: `Cela coûte ${cost} ✨ de poussière.`, confirmLabel: `Fabriquer (${cost} ✨)` }))) return;
    setBusy(true);
    try {
      const res = await fetch('/api/craft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardId, rarity: r }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      await reload();
      toast.success(`${d.card?.name ?? 'Carte'} fabriquée !`);
    } catch (e) { toast.error((e as Error).message || 'Fabrication impossible'); } finally { setBusy(false); }
  };

  const handleDust = async (item: CollectionItem) => {
    const ok = await confirmAction({
      title: `Recycler 1 ${item.card.name} ?`,
      message: `Le doublon est détruit et te rapporte ${item.dustValue} ✨. Tu gardes les autres exemplaires.`,
      confirmLabel: 'Recycler', danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch('/api/collection/dust', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ instanceId: item.instances[0] }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      await reload();
      toast.success(`+${d.dustGained} ✨ de poussière`);
    } catch (e) { toast.error((e as Error).message || 'Recyclage impossible'); } finally { setBusy(false); }
  };

  /** « Mes cartes » : une seule vignette par carte, dans sa plus belle version (ou celle de la rareté filtrée). */
  const mineTile = (e: Entry) => {
    const item = (rarity && e.versions.find((v) => v.rarity === rarity)?.item) || bestOf(e)!;
    const extras = extrasOf(e);
    return (
      <button type="button" key={e.id} className={styles.cardItem} onClick={() => setOpen({ id: e.id, rarity: item.rarity })}>
        {extras > 0 && <span className={styles.quantityBadge} title={`${extras} en double`}>+{extras}</span>}
        <CardFrame card={item.card} rarity={item.rarity} mintNumber={item.mintNumber ?? undefined} maxMint={item.maxMint ?? undefined} size="small" isFlipped revealPhase="DONE" />
        <span className={styles.caption}>
          <span className={styles.captionName}>{item.card.name}</span>
          <span className={styles.captionMeta}>N°{e.number}<VersionPips entry={e} /></span>
        </span>
      </button>
    );
  };

  /** « Toutes les variantes » : le dossier de la carte, ses versions côte à côte, les manquantes masquées. */
  const folder = (e: Entry) => {
    const preview = previewOf(e.id);
    const known = bestOf(e)?.card ?? preview?.card;
    const have = e.versions.filter((v) => v.item).length;
    const shown = e.versions.filter((v) => (!rarity || v.rarity === rarity) && (!only || !v.item));
    return (
      <article key={e.id} className={`${styles.folder} ${have === e.versions.length ? styles.folderDone : ''}`}>
        <header className={styles.folderHead}>
          <span className={styles.folderNumber}>{e.number}</span>
          <strong>{known?.name ?? '???'}</strong>
          <span className={styles.folderCount}>{have}/{e.versions.length}</span>
        </header>
        <div className={styles.versions}>
          {shown.map(({ rarity: r, item }) => {
            const art = preview?.variants.find((v) => v.rarity === r)?.illustrationUrl;
            return (
              <button type="button" key={r} className={styles.cardItem} onClick={() => setOpen({ id: e.id, rarity: r })}>
                {item && item.quantity > 1 && <span className={styles.quantityBadge}>x{item.quantity}</span>}
                {item ? <CardFrame card={item.card} rarity={r} mintNumber={item.mintNumber ?? undefined} maxMint={item.maxMint ?? undefined} size="small" isFlipped revealPhase="DONE" />
                  : preview ? <CardFrame card={{ ...preview.card, illustrationUrl: art ?? undefined }} rarity={r} size="small" isFlipped revealPhase="DONE" />
                  : <MaskedCardFrame rarity={r} type={e.type} size="small" />}
                {!item && preview && <span className={styles.lockedBadge}><Icon name="lock" size={14} />Pas encore</span>}
                <span className={styles.caption}><span className={`rarity-chip rarity-chip-sm rarity-${r}`}>{RARITY_LABELS[r]}</span></span>
              </button>
            );
          })}
        </div>
      </article>
    );
  };

  return (
    <main className={styles.collectionPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={() => router.push('/')} aria-label="Retour à l'accueil"><Icon name="back" size={22} /></button>
        <h1 className={styles.headerTitle}>Collection</h1>
        {!loading && !failed && <div className={styles.statsBadge}>{ownedCount}/{entries.length}</div>}
      </header>

      {loading || failed ? <div className={styles.loading}>{loading ? 'Chargement...' : 'Collection injoignable, réessaie dans un instant.'}</div> : (
        <div className={styles.content}>
          <div className={styles.progressPanel}>
            <div className={styles.progressHead}>
              <strong className="tape">{ownedCount} cartes sur {entries.length}</strong>
              <span className={styles.muted}>{ownedVersions}/{versions.length} variantes{secrets.total > 0 && ` · ${secrets.found}/${secrets.total} secrète${secrets.total > 1 ? 's' : ''}`}</span>
            </div>
            <div className={styles.progressTrack}><div className={styles.progressFill} style={{ width: `${progress}%` }} /></div>
            {reward && (
              <p className={`${styles.reward} ${reward.unlocked ? styles.rewardOn : ''}`}>
                <Icon name={reward.unlocked ? 'medal' : 'lock'} size={18} />
                {reward.unlocked ? 'Album complet : la carte Gold secrète est à toi.' : 'Réunis toutes les cartes pour débloquer une carte Gold secrète.'}
              </p>
            )}
          </div>

          <input className={styles.search} placeholder="Un nom, un titre, un numéro…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rechercher une carte" />

          <div className={styles.filters} role="group" aria-label="Catégories">
            <button className={`${styles.filterBtn} ${!family ? styles.active : ''}`} onClick={() => setFamily(null)} aria-pressed={!family}>Tout</button>
            {families.map((f) => (
              <button key={f} className={`${styles.filterBtn} ${family === f ? styles.active : ''}`} onClick={() => setFamily(family === f ? null : f)} aria-pressed={family === f}>{f}</button>
            ))}
          </div>
          <div className={styles.filters} role="group" aria-label="Raretés et tri">
            <button className={`${styles.filterBtn} ${only ? styles.active : ''}`} onClick={() => setOnly((v) => !v)} aria-pressed={only}>{view === 'mine' ? 'Mes doublons' : 'Ce qui me manque'}</button>
            {RARITY_ORDER.map((r) => (
              <button key={r} className={`${styles.filterBtn} rarity-${r} ${rarity === r ? styles.rarityOn : ''}`} onClick={() => setRarity(rarity === r ? null : r)} aria-pressed={rarity === r}>
                <span className="rarity-dot" /> {RARITY_LABELS[r]}
              </button>
            ))}
            {isAdmin && (
              <button className={`${styles.filterBtn} ${asPlayer ? styles.active : ''}`} onClick={() => setAsPlayer((v) => !v)} aria-pressed={asPlayer}><Icon name="lock" size={16} /> Vue joueur</button>
            )}
          </div>

          <div className={styles.viewModes} role="tablist" aria-label="Affichage">
            <button role="tab" aria-selected={view === 'mine'} className={`${styles.viewModeBtn} ${view === 'mine' ? styles.active : ''}`} onClick={() => switchView('mine')}>Mes cartes</button>
            <button role="tab" aria-selected={view === 'variants'} className={`${styles.viewModeBtn} ${view === 'variants' ? styles.active : ''}`} onClick={() => switchView('variants')}>Toutes les variantes</button>
          </div>

          <div className={styles.shelf}>
            {ownedCount === 0 && view === 'mine' && !filtering && <p className={styles.emptyState}>Aucune carte pour l’instant. <Link href="/open-pack">Ouvre ton premier booster</Link></p>}
            {sections.length === 0 && <div className={styles.emptyState}><p>Aucune carte ne correspond.</p><button className={styles.resetBtn} onClick={clearFilters}>Effacer les filtres</button></div>}
            {sections.map((s) => (
              <section key={s.family} className={styles.section}>
                <h2 className={styles.sectionHead}>
                  <span>{s.family}{s.hint && <small>{s.hint}</small>}</span>
                  <b className={s.owned === s.total ? styles.sectionDone : ''}>{s.owned === s.total && <Icon name="medal" size={18} />}{s.owned}/{s.total}</b>
                </h2>
                {s.shown.length > 0 && <div className={view === 'mine' ? styles.grid : styles.folders}>{s.shown.map(view === 'mine' ? mineTile : folder)}</div>}
                {view === 'mine' && !filtering && s.owned < s.total && (
                  <button className={styles.moreLink} onClick={() => { setFamily(s.family); setView('variants'); setOnly(true); }}>
                    {s.owned === 0 ? `Rien pour l’instant, ${s.total} à trouver` : `Encore ${s.total - s.owned} à trouver`}
                  </button>
                )}
              </section>
            ))}
          </div>
        </div>
      )}

      {open && openEntry && (
        <CardSheet
          entry={openEntry} rarity={open.rarity} preview={previewOf(open.id)} duel={duel[open.id]}
          costs={craftCosts} dust={dust} stock={stock} busy={busy}
          onRarity={(r) => setOpen({ id: open.id, rarity: r })} onClose={() => setOpen(null)} onCraft={handleCraft} onDust={handleDust}
        />
      )}
    </main>
  );
}
