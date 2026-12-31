'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import DuelAdmin from './DuelAdmin';
import styles from './admin.module.css';
import { DEFAULT_CRAFT_COSTS, DEFAULT_DUST_VALUES, DEFAULT_PITY_THRESHOLD, RARITY_LABELS, RARITY_ORDER, type RarityKey } from '@/lib/game-constants';
import { DEFAULT_PACKS, PACK_KEYS, mergePacks, packHitChance, type PackKey } from '@/lib/packs';
import { ALBUMS, nextCardId } from '@/lib/albums';
import { useFeedback } from '@/components/ui/Feedback';

interface User {
  id: string;
  name: string;
  email: string;
  status: 'PENDING' | 'APPROVED' | 'BANNED';
  role: 'PLAYER' | 'ADMIN';
  dustBalance: number;
  _count: { cards: number; boosters: number };
  createdAt: string;
  approvedAt: string | null;
}

interface CardRow {
  card: {
    id: string; name: string; title: string; type: string; overallScore: number;
    illustrationUrl: string | null; iconUrl: string | null;
    actionDescription: string; actionValue: number; loreAlbum: string;
    series: number; family: string | null; secret: boolean;
  };
  scarcity: { rarity: string; maxSupply: number | null; currentSupply: number; remaining: number | null }[];
}

export default function AdminPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [activeTab, setActiveTab] = useState<'users' | 'cards' | 'duels'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [totals, setTotals] = useState<any[]>([]);
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [sendPack, setSendPack] = useState<{ userId: string | 'all'; type: PackKey; count: number } | null>(null);
  const [editingCard, setEditingCard] = useState<CardRow | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<any>({ id:'', name:'', title:'', type:'PERSONNAGE', overallScore:50, illustrationUrl:'', iconUrl:'', actionDescription:'', actionValue:0, loreAlbum:'', family:'', secret:false, scarcity:{ COMMUNE:'', RARE:'', ULTRA_RARE:20, SHINY:3, GOLD:1 }, illustrations:{ COMMUNE:'', RARE:'', ULTRA_RARE:'', SHINY:'', GOLD:'' } });
  const [uploading, setUploading] = useState(false);
  const [uploadingRarity, setUploadingRarity] = useState<string | null>(null);
  const [viewColl, setViewColl] = useState<{ user: any, collection: any[] } | null>(null);
  const { toast, confirm: confirmAction } = useFeedback();

  const fetchUsers = async () => {
    setLoading(true);
    try { const r = await fetch('/api/admin/users'); const d = await r.json(); if (r.ok) setUsers(d.users||[]); } catch{} finally{ setLoading(false); }
  };
  const fetchCards = async () => {
    const r = await fetch('/api/admin/cards'); const d = await r.json(); if (r.ok){ setCards(d.cards||[]); setTotals(d.totals||[]); }
  };
  const fetchConfig = async () => {
    const r = await fetch('/api/admin/config'); const d = await r.json(); if (r.ok) setConfig(d);
  };

  useEffect(() => {
    if (status === 'authenticated' && (session as any)?.user?.role === 'ADMIN') {
      fetchUsers(); fetchCards(); fetchConfig();
    }
  }, [status, session]);

  /** Modifie un booster dans les réglages, sans toucher aux autres (enregistré par « Sauvegarder drops »). */
  const setPack = (key: PackKey, change: { cost?: number; slots?: Partial<Record<RarityKey, number>>[] }) =>
    setConfig((c: any) => ({ ...c, PACKS: { ...c.PACKS, [key]: { ...c.PACKS?.[key], ...change } } }));
  const numberInput = { width: 60, padding: 6, border: '1px solid var(--color-line-strong)', borderRadius: 6 };

  if (status === 'loading') return <div className={styles.loading}>Chargement...</div>;
  if (!session || (session.user as any).role !== 'ADMIN') {
    return (
      <div style={{textAlign: 'center', padding: '100px 20px'}}>
        <h2>Accès Refusé</h2>
        <p>Tu n'es pas administrateur.</p>
        <button className="btn btn-primary" onClick={() => router.push('/')} style={{marginTop: '20px'}}>Retour à l'accueil</button>
      </div>
    );
  }

  const handleUserAction = async (userId: string, action: 'approve'|'ban'|'unban') => {
    setActionLoading(userId);
    const updates: any = {};
    if (action==='approve') updates.status='APPROVED';
    if (action==='ban') updates.status='BANNED';
    if (action==='unban') updates.status='APPROVED';
    const r = await fetch('/api/admin/users',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,...updates})});
    if (r.ok) await fetchUsers();
    setActionLoading(null);
  };

  const handleSendPack = async (userId: string|'all') => {
    if (!sendPack) return;
    setActionLoading('sendpack');
    const r = await fetch('/api/admin/boosters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:userId==='all'?undefined:userId, allUsers:userId==='all', packType:sendPack.type, count:sendPack.count})});
    if (r.ok){ await fetchUsers(); setSendPack(null); toast.success(`${sendPack.count} booster${sendPack.count>1?'s':''} envoyé${sendPack.count>1?'s':''} !`);} else { const e=await r.json(); toast.error(e.error || 'Envoi impossible'); }
    setActionLoading(null);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, rarity?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (rarity) setUploadingRarity(rarity); else setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('cardId', form.id || `card_${Date.now()}`);
    const r = await fetch('/api/admin/upload', { method: 'POST', body: fd });
    const d = await r.json();
    if (!r.ok) toast.error(d.error || 'Upload échoué.');
    else {
      toast.success('Illustration envoyée');
      if (rarity) setForm((f:any)=>({ ...f, illustrations: { ...f.illustrations, [rarity]: d.url } }));
      else setForm((f:any)=>({ ...f, illustrationUrl: d.url }));
    }
    setUploading(false); setUploadingRarity(null);
  };
  const openCreate = () => {
    setForm({ id:'', name:'', title:'', type:'PERSONNAGE', overallScore:50, illustrationUrl:'', iconUrl:'', actionDescription:'', actionValue:0, loreAlbum:'', family:'', secret:false, scarcity:{ COMMUNE:'', RARE:'', ULTRA_RARE:20, SHINY:3, GOLD:1 }, illustrations:{ COMMUNE:'', RARE:'', ULTRA_RARE:'', SHINY:'', GOLD:'' }});
    setEditingCard(null); setShowCreate(true);
  };
  const openEdit = (row: CardRow) => {
    const sc: any = {}; const ill: any = {};
    for (const k of ['COMMUNE','RARE','ULTRA_RARE','SHINY','GOLD']) {
      const found = row.scarcity.find(s=> s.rarity===k);
      sc[k] = found ? (found.maxSupply===null? '' : found.maxSupply) : 'NONE';
      ill[k] = (found as any)?.illustrationUrl || '';
    }
    setForm({ id:row.card.id, name:row.card.name, title:row.card.title, type:row.card.type, overallScore:row.card.overallScore, illustrationUrl:row.card.illustrationUrl||'', iconUrl:row.card.iconUrl||'', actionDescription:row.card.actionDescription, actionValue:row.card.actionValue, loreAlbum:row.card.loreAlbum, family:row.card.family||'', secret:!!row.card.secret, scarcity:sc, illustrations: ill });
    setEditingCard(row); setShowCreate(true);
  };
  const submitCard = async () => {
    const payload: any = {
      id: form.id, name:form.name, title:form.title, type:form.type, overallScore:Number(form.overallScore),
      illustrationUrl: form.illustrationUrl||null, iconUrl: form.iconUrl||null,
      actionDescription: form.actionDescription, actionValue: Number(form.actionValue), loreAlbum: form.loreAlbum, family: form.family, secret: !!form.secret,
      scarcity: {},
      illustrations: {}
    };
    for (const k of ['COMMUNE','RARE','ULTRA_RARE','SHINY','GOLD']){
      const v = form.scarcity[k];
      if (v==='NONE') payload.scarcity[k]='NONE';
      else payload.scarcity[k] = v===''||v===null ? null : Number(v);
      const ill = form.illustrations?.[k];
      if (ill !== undefined) payload.illustrations[k] = ill || null;
    }
    const method = editingCard ? 'PATCH' : 'POST';
    const body = editingCard ? { id: form.id, fields: { name:form.name, title:form.title, type:form.type, overallScore:Number(form.overallScore), illustrationUrl:form.illustrationUrl||null, iconUrl:form.iconUrl||null, actionDescription:form.actionDescription, actionValue:Number(form.actionValue), loreAlbum:form.loreAlbum, family:form.family, secret:!!form.secret }, scarcity: payload.scarcity } : payload;
    const r = await fetch('/api/admin/cards',{method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
    const d = await r.json();
    if (!r.ok) toast.error(d.error||'Erreur'); else { setShowCreate(false); fetchCards(); toast.success(`Carte ${form.id} enregistrée`); }
  };
  const deleteCard = async (id: string) => {
    const ok = await confirmAction({
      title: `Supprimer ${id} ?`,
      message: 'La carte et ses stocks sont supprimés définitivement.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    const r = await fetch(`/api/admin/cards?id=${id}`,{method:'DELETE'});
    const d = await r.json();
    if (!r.ok) toast.error(d.error || 'Suppression impossible'); else { fetchCards(); toast.success(`${id} supprimée`); }
  };
  const saveConfig = async () => {
    if (!config) return;
    const r = await fetch('/api/admin/config',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(config)});
    if (r.ok) toast.success('Config sauvegardée'); else toast.error('Erreur lors de la sauvegarde');
  };
  const stockMsg = (done: string, released?: number) => released ? `${done} · ${released} carte${released>1?'s':''} remise${released>1?'s':''} en stock` : done;
  const handleDeleteUser = async (userId: string) => {
    const ok = await confirmAction({
      title: 'Supprimer ce compte ?',
      message: 'Le compte et ses boosters sont supprimés définitivement. Ses cartes retournent dans le stock et peuvent de nouveau être tirées.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    const r = await fetch(`/api/admin/users?userId=${userId}`,{method:'DELETE'});
    const d = await r.json();
    if(!r.ok) toast.error(d.error || 'Suppression impossible'); else { toast.success(stockMsg('Compte supprimé', d.released)); fetchUsers(); }
  };
  const handleResetUser = async (userId: string) => {
    const ok = await confirmAction({
      title: 'Remettre ce compte à zéro ?',
      message: 'Ses cartes retournent dans le stock, ses boosters sont supprimés, sa poussière revient à 0 et ses échanges en attente sont annulés.',
      confirmLabel: 'Remettre à 0',
      danger: true,
    });
    if (!ok) return;
    const r = await fetch('/api/admin/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId, action:'reset'})});
    const d = await r.json();
    if(!r.ok) toast.error(d.error || 'Remise à zéro impossible'); else { toast.success(stockMsg('Compte remis à 0', d.released)); fetchUsers(); }
  };
  const openCollection = async (user: any) => {
    const r = await fetch(`/api/admin/collections?userId=${user.id}`);
    const d = await r.json();
    if (r.ok) setViewColl({ user, collection: d.collection || [] });
    else toast.error(d.error || 'Erreur');
  };

  return (
    <main className={styles.adminPage}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={() => router.push('/')} aria-label="Retour à l'accueil">← Retour</button>
        <h1 className={styles.headerTitle}>Administration</h1>
        <span className={styles.adminBadge}>Admin</span>
      </header>

      <div className={styles.content}>
        <div className={styles.tabs}>
          <button className={`${styles.tab} ${activeTab==='users'?styles.active:''}`} onClick={()=>setActiveTab('users')}>👥 Joueurs</button>
          <button className={`${styles.tab} ${activeTab==='cards'?styles.active:''}`} onClick={()=>setActiveTab('cards')}>🎴 Cartes & Stocks</button>
          <button className={`${styles.tab} ${activeTab==='duels'?styles.active:''}`} onClick={()=>setActiveTab('duels')}>⚔️ Duos & secrets</button>
        </div>

        {activeTab==='users' && (
          <>
            {sendPack && (
              <div className={styles.modalOverlay} onClick={()=>setSendPack(null)}>
                <div className={styles.modalContent} onClick={e=>e.stopPropagation()}>
                  <h3>{sendPack.userId==='all'?'Envoyer à tous':'Envoyer un booster'}</h3>
                  <div className={styles.modalField}><label>Type</label><select value={sendPack.type} onChange={e=>setSendPack({...sendPack, type:e.target.value as any})}>{PACK_KEYS.map(k=><option key={k} value={k}>{DEFAULT_PACKS[k].name} ({DEFAULT_PACKS[k].slots.length} cartes)</option>)}</select></div>
                  <div className={styles.modalField}><label>Quantité</label><input type="number" min={1} max={50} value={sendPack.count} onChange={e=>setSendPack({...sendPack,count:parseInt(e.target.value)||1})}/></div>
                  <div className={styles.modalActions}><button className={styles.cancelBtn} onClick={()=>setSendPack(null)}>Annuler</button><button className={styles.confirmBtn} onClick={()=>handleSendPack(sendPack.userId)} disabled={actionLoading==='sendpack'}>{actionLoading==='sendpack'?'Envoi...':`Envoyer`}</button></div>
                </div>
              </div>
            )}
            {viewColl && (
              <div className={styles.modalOverlay} onClick={()=>setViewColl(null)}>
                <div className={styles.modalContent} onClick={e=>e.stopPropagation()} style={{maxWidth:700, maxHeight:'85vh', overflowY:'auto'}}>
                  <h3>Collection de {viewColl.user.name} — {viewColl.collection.length} variantes</h3>
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(120px,1fr))',gap:10,marginTop:12}}>
                    {viewColl.collection.map((c:any)=>(
                      <div key={c.instances[0]} style={{border:'1px solid var(--color-line)',borderRadius:8,padding:8,textAlign:'center'}}>
                        <div className={`rarity-chip rarity-${c.rarity}`} style={{marginBottom:4}}>{RARITY_LABELS[c.rarity as keyof typeof RARITY_LABELS] ?? c.rarity}</div>
                        <div style={{fontWeight:700,fontSize:'0.85rem'}}>{c.card.name}</div>
                        <div style={{fontSize:'0.7rem',color:'var(--color-text-muted)'}}>{c.card.id} x{c.quantity}</div>
                        <div style={{fontSize:'0.7rem'}}>{c.card.title}</div>
                      </div>
                    ))}
                    {viewColl.collection.length===0 && <div style={{gridColumn:'1/-1',textAlign:'center',padding:20,color:'var(--color-text-muted)'}}>Aucune carte</div>}
                  </div>
                  <div className={styles.modalActions}><button className={styles.cancelBtn} onClick={()=>setViewColl(null)}>Fermer</button></div>
                </div>
              </div>
            )}
            {/* Leaderboard */}
            <div className="surface" style={{padding:14,marginBottom:14,display:'flex',gap:8,overflowX:'auto'}}>
              <strong style={{whiteSpace:'nowrap'}}>🏆 Ranking :</strong>
              {users.slice(0,5).map((u:any,idx)=>(
                <span key={u.id} style={{whiteSpace:'nowrap',background: idx===0?'var(--medal-gold)':idx===1?'var(--medal-silver)':idx===2?'var(--medal-bronze)':'var(--color-bg-secondary)',padding:'4px 8px',borderRadius:999,fontSize:'0.75rem',fontWeight:700}}>
                  {idx===0?'🥇':idx===1?'🥈':idx===2?'🥉':'#' + (idx+1)} {u.name} — {u.stats?.score ?? 0}pts ({u.stats?.byRarity?.ULTRA_RARE||0}U {u.stats?.byRarity?.SHINY||0}S {u.stats?.byRarity?.GOLD||0}G)
                </span>
              ))}
            </div>
            <div className={styles.globalActions}><div className={styles.globalActionsText}><h3>Cadeau Global</h3><p>Offrir des boosters à tous les joueurs approuvés</p></div><button className={`${styles.actionBtn} ${styles.sendPackBtn}`} onClick={()=>setSendPack({userId:'all',type:'STANDARD',count:1})}>🎁 Envoyer à tous</button></div>
            {loading ? <div className={styles.loading}>Chargement...</div> : (
              <div className={styles.tableContainer}><table className={styles.table}><thead><tr><th>#</th><th>Joueur</th><th>Statut</th><th>Score / Ultra / Shiny / Gold</th><th>Ressources</th><th>Actions</th></tr></thead>
                <tbody>{users.map((u:any, idx)=>(
                  <tr key={u.id}><td style={{fontWeight:700, color: idx<3?'var(--color-accent-gold)':'var(--color-text-muted)'}}>#{idx+1}</td>
                    <td><div className={styles.userCell}><div className={styles.userAvatar}>{(u.name || u.username || u.email || '?').charAt(0).toUpperCase()}</div><div><span className={styles.userName}>{u.name || u.username || u.email} {u.role==='ADMIN'&&'👑'}</span><span className={styles.userEmail}>{u.email}</span><div style={{fontSize:'0.7rem',color:'var(--color-text-muted)'}}>{u.stats?.unique||0} variantes • score {u.stats?.score||0}</div></div></div></td>
                    <td><span className={`${styles.statusBadge} ${u.status==='PENDING'?styles.statusPending:u.status==='APPROVED'?styles.statusApproved:styles.statusBanned}`}>{u.status}</span></td>
                    <td style={{fontSize:'0.8rem'}}>
                      <div>⭐ {u.stats?.score||0} pts</div>
                      <div style={{color:'var(--rarity-ultra-rare)'}}>◆ {u.stats?.byRarity?.ULTRA_RARE||0} U • ✨ {u.stats?.byRarity?.SHINY||0} S • 👑 {u.stats?.byRarity?.GOLD||0} G</div>
                      <div style={{fontSize:'0.7rem',color:'var(--color-text-muted)'}}>C {u.stats?.byRarity?.COMMUNE||0} • R {u.stats?.byRarity?.RARE||0}</div>
                    </td>
                    <td><div style={{fontSize:'0.85rem'}}>📦 {u._count.boosters} | ✨ {u.dustBalance}</div></td>
                    <td><div className={styles.actionGroup} style={{flexWrap:'wrap'}}>
                      <button className={`${styles.actionBtn} ${styles.approveBtn}`} onClick={()=>openCollection(u)} style={{background:'color-mix(in srgb, var(--color-accent-purple) 10%, var(--color-white))',borderColor:'color-mix(in srgb, var(--color-accent-purple) 30%, transparent)'}}>👁 Voir</button>
                      {u.status==='PENDING' && <button className={`${styles.actionBtn} ${styles.approveBtn}`} onClick={()=>handleUserAction(u.id,'approve')}>✓ Approuver</button>}
                      {u.status==='APPROVED' && u.role!=='ADMIN' && <><button className={`${styles.actionBtn} ${styles.sendPackBtn}`} onClick={()=>setSendPack({userId:u.id,type:'STANDARD',count:1})}>+1 Pack</button><button className={`${styles.actionBtn} ${styles.banBtn}`} onClick={()=>handleUserAction(u.id,'ban')}>Bannir</button></>}
                      {u.status==='BANNED' && <button className={`${styles.actionBtn} ${styles.approveBtn}`} onClick={()=>handleUserAction(u.id,'unban')}>Débannir</button>}
                      <button className={`${styles.actionBtn}`} onClick={()=>handleResetUser(u.id)} style={{background:'var(--color-warning-tint)',borderColor:'color-mix(in srgb, var(--color-warning) 35%, transparent)',color:'var(--color-warning)'}}>↺ Reset</button>
                      <button className={`${styles.actionBtn}`} onClick={()=>handleDeleteUser(u.id)} style={{background:'var(--color-danger-tint)',borderColor:'var(--color-danger-soft)',color:'var(--color-danger-deep)'}}>🗑 Suppr</button>
                    </div></td></tr>
                ))}</tbody></table></div>
            )}
          </>
        )}

        {activeTab==='cards' && (
          <>
            <div className={styles.globalActions} style={{flexDirection:'column', alignItems:'stretch', gap:12}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h3>📊 Stocks globaux</h3><button className={`${styles.actionBtn} ${styles.sendPackBtn}`} onClick={openCreate}>+ Nouvelle carte</button></div>
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                {totals.map((t:any)=>(
                  <div key={t.rarity} style={{background:'var(--color-bg-card)',padding:'10px 14px',borderRadius:8,border:'1px solid var(--color-line)',flex:1,minWidth:120}}>
                    <div style={{fontSize:'0.75rem',color:'var(--color-text-muted)'}}>{t.rarity}</div>
                    <div style={{fontWeight:700}}>{t._sum.currentSupply} / {t._sum.maxSupply ?? '∞'}</div>
                    <div style={{fontSize:'0.7rem',color: t._sum.maxSupply && t._sum.currentSupply>=t._sum.maxSupply ? 'var(--color-danger)' : 'var(--color-success)'}}>
                      {t._sum.maxSupply===null?'illimité':`${(t._sum.maxSupply - t._sum.currentSupply)} restants`}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="surface" style={{padding:16, marginBottom:16}}>
              <h3 style={{marginBottom:8}}>🎲 Boosters et taux (modifiables)</h3>
              {!config ? <div>Chargement...</div> : (
                <>
                  {Object.values(mergePacks(config.PACKS)).map(p=>(
                    <details key={p.key} style={{marginBottom:8,padding:'8px 10px',border:'1px solid var(--color-line)',borderRadius:8}}>
                      <summary style={{cursor:'pointer',fontWeight:700}}>{p.name} · {p.slots.length} cartes{p.cost!==null && ` · ${p.cost} ✨`} · {Math.round(packHitChance(p))} % d’Ultra Rare ou mieux</summary>
                      {p.cost!==null && <label style={{display:'block',fontSize:'0.75rem',marginTop:8}}>Prix <input type="number" min={1} value={p.cost} onChange={e=>setPack(p.key,{cost:Math.max(1,Number(e.target.value)||1)})} style={numberInput}/></label>}
                      {p.slots.map((w,i)=>(
                        <div key={i} style={{display:'flex',gap:6,marginTop:8,flexWrap:'wrap',alignItems:'center',fontSize:'0.75rem'}}>
                          <strong style={{width:56}}>Carte {i+1}</strong>
                          {RARITY_ORDER.map(r=><label key={r}>{RARITY_LABELS[r]} <input type="number" min={0} value={w[r] ?? 0} onChange={e=>setPack(p.key,{slots:p.slots.map((x,n)=>n===i?{...x,[r]:Math.max(0,Number(e.target.value)||0)}:x)})} style={numberInput}/></label>)}
                        </div>
                      ))}
                    </details>
                  ))}
                  <div style={{marginTop:12}}><label style={{fontSize:'0.8rem'}}>Dust values</label>
                    <div style={{display:'flex',gap:6,marginTop:4,flexWrap:'wrap'}}>
                      {RARITY_ORDER.map(k=>(
                        <label key={k} style={{fontSize:'0.75rem'}}>{k}<input type="number" value={config.DUST_VALUES?.[k] ?? DEFAULT_DUST_VALUES[k]} onChange={e=>setConfig({...config, DUST_VALUES:{...DEFAULT_DUST_VALUES,...config.DUST_VALUES,[k]:Number(e.target.value)}})} style={{width:60,padding:6,border:'1px solid var(--color-line-strong)',borderRadius:6,marginLeft:4}}/></label>
                      ))}
                    </div>
                  </div>
                  <div style={{marginTop:12}}><label style={{fontSize:'0.8rem'}}>🎯 Anti-malchance : Ultra Rare+ garantie au plus tard tous les N boosters (hors Premium)</label>
                    <div style={{marginTop:4}}><input type="number" min={1} value={config.PITY_THRESHOLD ?? DEFAULT_PITY_THRESHOLD} onChange={e=>setConfig({...config, PITY_THRESHOLD:Math.max(1, Number(e.target.value)||1)})} style={{width:80,padding:6,border:'1px solid var(--color-line-strong)',borderRadius:6}}/> boosters</div>
                  </div>
                  <div style={{marginTop:12}}><label style={{fontSize:'0.8rem'}}>🔨 Coûts de fabrication (vide = non fabricable)</label>
                    <div style={{display:'flex',gap:6,marginTop:4,flexWrap:'wrap'}}>
                      {(['COMMUNE','RARE','ULTRA_RARE','SHINY','GOLD'] as const).map(k=>{
                        const defaults = DEFAULT_CRAFT_COSTS;
                        const current = config.CRAFT_COSTS && k in config.CRAFT_COSTS ? config.CRAFT_COSTS[k] : defaults[k];
                        return (
                          <label key={k} style={{fontSize:'0.75rem'}}>{k}<input type="number" min={0} placeholder="—" value={current ?? ''} onChange={e=>setConfig({...config, CRAFT_COSTS:{...defaults, ...config.CRAFT_COSTS, [k]: e.target.value==='' ? null : Number(e.target.value)}})} style={{width:70,padding:6,border:'1px solid var(--color-line-strong)',borderRadius:6,marginLeft:4}}/></label>
                        );
                      })}
                    </div>
                  </div>
                  <button className="btn btn-primary" style={{marginTop:12,padding:'8px 16px'}} onClick={saveConfig}>Sauvegarder drops</button>
                </>
              )}
            </div>

            <div className={styles.tableContainer}><table className={styles.table}><thead><tr><th>Carte</th><th>Type / Score / Famille</th><th>Lore</th><th>Stocks (restants)</th><th>Actions</th></tr></thead>
              <tbody>{cards.map(row=>(
                <tr key={row.card.id}>
                  <td><div style={{fontWeight:600}}>{row.card.name}</div><div style={{fontSize:'0.75rem',color:'var(--color-text-muted)'}}>{[row.card.id, row.card.title].filter(Boolean).join(' — ')}</div>{row.card.illustrationUrl && <img src={row.card.illustrationUrl} alt="" style={{width:40,height:40,objectFit:'cover',borderRadius:4,marginTop:4}}/>}</td>
                  <td><span className="badge" style={{fontSize:'0.7rem'}}>{row.card.type}</span><div style={{marginTop:4}}>Score {row.card.overallScore}</div>{row.card.family && <div style={{marginTop:4,fontSize:'0.75rem',color:'var(--color-accent-gold-dark)'}}>{row.card.family}</div>}{row.card.secret && <div style={{marginTop:4,fontSize:'0.75rem',fontWeight:700}}>🥚 Secrète</div>}</td>
                  <td style={{maxWidth:220,fontSize:'0.8rem'}}><div style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{row.card.loreAlbum}</div><div style={{color:'var(--color-text-muted)'}}>{row.card.actionDescription} ({row.card.actionValue})</div></td>
                  <td style={{fontSize:'0.75rem'}}>{row.scarcity.map(s=>(
                    <div key={s.rarity} style={{display:'flex',gap:6,justifyContent:'space-between',color: s.maxSupply!==null && s.remaining===0 ? 'var(--color-danger)' : 'var(--color-text-primary)'}}>
                      <span>{s.rarity}</span><span>{s.currentSupply}/{s.maxSupply??'∞'} {s.remaining!==null && `(${s.remaining})`}</span>
                    </div>
                  ))}</td>
                  <td><div className={styles.actionGroup}><button className={`${styles.actionBtn} ${styles.approveBtn}`} onClick={()=>openEdit(row)}>Éditer</button><button className={`${styles.actionBtn} ${styles.banBtn}`} onClick={()=>deleteCard(row.card.id)}>Suppr</button></div></td>
                </tr>
              ))}</tbody></table></div>

            {showCreate && (
              <div className={styles.modalOverlay} onClick={()=>setShowCreate(false)}>
                <div className={styles.modalContent} onClick={e=>e.stopPropagation()} style={{maxWidth:600, maxHeight:'90vh', overflowY:'auto'}}>
                  <h3>{editingCard?'Éditer':'Nouvelle'} carte</h3>
                  <div style={{display:'grid',gap:8,marginTop:12}}>
                    <input placeholder="ID : choisis la catégorie" value={form.id} onChange={e=>setForm({...form,id:e.target.value})} disabled={!!editingCard} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <input placeholder="Nom" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <input placeholder="Titre" value={form.title} onChange={e=>setForm({...form,title:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <select value={form.type} onChange={e=>setForm({...form,type:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}><option>PERSONNAGE</option><option>OBJET</option><option>LIEU</option><option>SOUVENIR</option><option>REFERENCE</option></select>
                    <input list="card-families" placeholder="Catégorie de l’album" value={form.family} onChange={e=>setForm({...form,family:e.target.value,id:editingCard?form.id:(nextCardId(e.target.value,cards.map(c=>c.card.id))??form.id)})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <label style={{display:'flex',gap:8,alignItems:'center',fontSize:'0.85rem'}}>
                      <input type="checkbox" checked={!!form.secret} onChange={e=>setForm({...form,secret:e.target.checked})}/>
                      🥚 Carte secrète : jamais en booster ni en fabrication, seulement via un easter egg
                    </label>
                    <datalist id="card-families">{ALBUMS.map(a=><option key={a.family} value={a.family}/>)}</datalist>
                    <input type="number" placeholder="Score 0-100" value={form.overallScore} onChange={e=>setForm({...form,overallScore:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <input placeholder="Illustration URL" value={form.illustrationUrl} onChange={e=>setForm({...form,illustrationUrl:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <div style={{display:'flex',gap:8,alignItems:'center'}}>
                      <label className="btn" style={{padding:'6px 12px',border:'1px solid var(--color-line-strong)',borderRadius:6,cursor:'pointer',background: uploading?'var(--color-bg-secondary)':'var(--color-bg-card)'}}>
                        {uploading ? 'Upload...' : '📤 Choisir fichier'}
                        <input type="file" accept="image/*" onChange={handleFileUpload} style={{display:'none'}} disabled={uploading}/>
                      </label>
                      {form.illustrationUrl && <img src={form.illustrationUrl} alt={`Aperçu ${form.name || form.id}`} style={{width:48,height:64,objectFit:'cover',borderRadius:6,border:'1px solid var(--color-line-strong)'}}/>}
                      <span style={{fontSize:'0.7rem',color:'var(--color-text-muted)'}}>Recommandé 840×1176 WebP &lt;500KB</span>
                    </div>
                    {/* iconUrl caché */}
                    <input placeholder="Action description" value={form.actionDescription} onChange={e=>setForm({...form,actionDescription:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <input type="number" placeholder="Action value" value={form.actionValue} onChange={e=>setForm({...form,actionValue:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6}}/>
                    <textarea placeholder="Lore album" value={form.loreAlbum} onChange={e=>setForm({...form,loreAlbum:e.target.value})} style={{padding:8,border:'1px solid var(--color-line-strong)',borderRadius:6,minHeight:60}}/>
                    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                      {['COMMUNE','RARE','ULTRA_RARE','SHINY','GOLD'].map(k=>{
                        const exists = form.scarcity[k]!=='NONE';
                        return (
                          <div key={k} style={{border:'1px solid var(--color-line-strong)',borderRadius:6,padding:6, background: exists?'var(--color-bg-card)':'var(--color-bg-secondary)'}}>
                            <label style={{fontSize:'0.8rem',display:'flex',gap:6,alignItems:'center',fontWeight:700}}>
                              <input type="checkbox" checked={exists} onChange={e=> setForm({...form, scarcity:{...form.scarcity,[k]: e.target.checked ? '' : 'NONE'}})} />
                              {k} {exists?'':'— n\'existe pas'}
                            </label>
                            {exists && <>
                              <input placeholder="vide=∞ (ex: 3)" value={form.scarcity[k]} onChange={e=>setForm({...form, scarcity:{...form.scarcity,[k]:e.target.value}})} style={{width:'100%',padding:6,border:'1px solid var(--color-line-strong)',borderRadius:6,marginTop:4}} />
                              <input placeholder="Illustration variante URL (optionnel)" value={form.illustrations?.[k]||''} onChange={e=>setForm({...form, illustrations:{...form.illustrations,[k]:e.target.value}})} style={{width:'100%',padding:4,border:'1px dashed var(--color-accent-gold)',borderRadius:6,marginTop:4,fontSize:'0.7rem'}} />
                              <label style={{fontSize:'0.7rem',display:'flex',gap:4,alignItems:'center',marginTop:4,cursor:'pointer',color:'var(--color-text-secondary)'}}>
                                {uploadingRarity===k ? 'Upload...' : '📤 Image variante'}
                                <input type="file" accept="image/*" onChange={e=>handleFileUpload(e,k)} style={{display:'none'}} disabled={uploadingRarity===k}/>
                              </label>
                              {form.illustrations?.[k] && <img src={form.illustrations[k]} alt={`Variante ${k} ${form.name}`} style={{width:40,height:40,objectFit:'cover',borderRadius:4,marginTop:4}}/>}
                            </>}
                            {!exists && <div style={{fontSize:'0.7rem',color:'var(--color-text-muted)',marginTop:4}}>Variante non créée</div>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className={styles.modalActions} style={{marginTop:12}}><button className={styles.cancelBtn} onClick={()=>setShowCreate(false)}>Annuler</button><button className={styles.confirmBtn} onClick={submitCard}>{editingCard?'Sauvegarder':'Créer'}</button></div>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab==='duels' && <DuelAdmin cards={cards.map(c=>({ id:c.card.id, name:c.card.name, type:c.card.type, secret:!!c.card.secret }))} />}
      </div>
    </main>
  );
}
