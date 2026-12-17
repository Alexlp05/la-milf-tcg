'use client';
// Admin : combos et faiblesses nommés (règles des duels), et easter eggs qui offrent les cartes secrètes.
import { useCallback, useEffect, useState } from 'react';
import { useFeedback } from '@/components/ui/Feedback';
import { RARITY_LABELS } from '@/lib/game-constants';
import styles from './admin.module.css';

type AdminCard = { id: string; name: string; type: string; secret: boolean };
type Link = {
  id: string; kind: 'COMBO' | 'WEAKNESS'; name: string; effect: 'ATT' | 'DEF' | 'CRIT' | 'HEAL'; value: number;
  cardA: { id: string; name: string }; cardB: { id: string; name: string };
};
type Egg = {
  id: string; trigger: string; cardId: string; rarity: keyof typeof RARITY_LABELS; hint: string | null; active: boolean;
  hasSecret: boolean; finds: number; card: { id: string; name: string; secret: boolean };
};

const EFFECT_LABELS = { ATT: '+ATT', DEF: '+DEF', CRIT: '1er coup critique', HEAL: '+PV' } as const;
const input = { padding: 8, border: '1px solid var(--color-line-strong)', borderRadius: 6, minWidth: 0 } as const;
const row = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } as const;

async function call(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Erreur');
  return d;
}

export default function DuelAdmin({ cards }: { cards: AdminCard[] }) {
  const { toast, confirm } = useFeedback();
  const [links, setLinks] = useState<Link[]>([]);
  const [eggs, setEggs] = useState<Egg[]>([]);
  const [triggers, setTriggers] = useState<Record<string, string>>({});
  const [link, setLink] = useState({ kind: 'COMBO', cardAId: '', cardBId: '', name: '', effect: 'ATT', value: 20 });
  const [egg, setEgg] = useState({ id: '', trigger: 'logo', cardId: '', rarity: 'ULTRA_RARE', hint: '', secret: '', active: true });

  const load = useCallback(async () => {
    try {
      const [l, e] = await Promise.all([call('/api/admin/links', 'GET'), call('/api/admin/eggs', 'GET')]);
      setLinks(l.links); setEggs(e.eggs); setTriggers(e.triggers);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chargement impossible');
    }
  }, [toast]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const saveLink = async () => {
    try {
      await call('/api/admin/links', 'POST', link);
      toast.success(link.kind === 'COMBO' ? 'Combo enregistré' : 'Faiblesse enregistrée');
      setLink({ ...link, name: '' });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Erreur'); }
  };
  const removeLink = async (l: Link) => {
    if (!(await confirm({ title: `Supprimer « ${l.name} » ?`, danger: true, confirmLabel: 'Supprimer' }))) return;
    try { await call(`/api/admin/links?id=${l.id}`, 'DELETE'); void load(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erreur'); }
  };
  const saveEgg = async () => {
    try {
      await call('/api/admin/eggs', 'POST', egg);
      toast.success('Easter egg enregistré');
      setEgg({ ...egg, secret: '' });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Erreur'); }
  };
  const removeEgg = async (e: Egg) => {
    if (!(await confirm({ title: `Supprimer l’easter egg ${e.id} ?`, message: 'Les cartes déjà offertes restent chez leurs propriétaires.', danger: true, confirmLabel: 'Supprimer' }))) return;
    try { await call(`/api/admin/eggs?id=${e.id}`, 'DELETE'); void load(); } catch (err) { toast.error(err instanceof Error ? err.message : 'Erreur'); }
  };

  const cardOptions = cards.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name} ({c.type}){c.secret ? ' 🥚' : ''}</option>);

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="surface" style={{ padding: 16, borderRadius: 12 }}>
        <h3 style={{ marginBottom: 8 }}>🔗 Combos et faiblesses</h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: 12 }}>
          Combo : les deux cartes dans la même équipe donnent un bonus. Faiblesse : la carte A perd de l’attaque (et son action) si l’adversaire a la carte B.
        </p>
        <div style={{ ...row, marginBottom: 12 }}>
          <select value={link.kind} onChange={(e) => setLink({ ...link, kind: e.target.value })} style={input}>
            <option value="COMBO">Combo</option><option value="WEAKNESS">Faiblesse</option>
          </select>
          <select value={link.cardAId} onChange={(e) => setLink({ ...link, cardAId: e.target.value })} style={input}><option value="">Carte A…</option>{cardOptions}</select>
          <span>{link.kind === 'COMBO' ? '+' : 'craint'}</span>
          <select value={link.cardBId} onChange={(e) => setLink({ ...link, cardBId: e.target.value })} style={input}><option value="">Carte B…</option>{cardOptions}</select>
          <input placeholder="Nom (ex. Le duo infernal)" value={link.name} onChange={(e) => setLink({ ...link, name: e.target.value })} style={{ ...input, flex: 1 }} />
          {link.kind === 'COMBO' && (
            <select value={link.effect} onChange={(e) => setLink({ ...link, effect: e.target.value })} style={input}>
              {Object.entries(EFFECT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
          {!(link.kind === 'COMBO' && link.effect === 'CRIT') && (
            <input type="number" min={0} max={50} value={link.value} onChange={(e) => setLink({ ...link, value: Number(e.target.value) })} style={{ ...input, width: 70 }} aria-label="Valeur" />
          )}
          <button className="btn btn-primary btn-sm" onClick={saveLink}>Ajouter</button>
        </div>
        <div className={styles.tableContainer}>
          <table className={styles.table}>
            <thead><tr><th>Type</th><th>Cartes</th><th>Nom</th><th>Effet</th><th></th></tr></thead>
            <tbody>
              {links.length === 0 && <tr><td colSpan={5} style={{ color: 'var(--color-text-muted)' }}>Aucun combo pour l’instant.</td></tr>}
              {links.map((l) => (
                <tr key={l.id}>
                  <td>{l.kind === 'COMBO' ? '🔗 Combo' : '😱 Faiblesse'}</td>
                  <td>{l.cardA.name} {l.kind === 'COMBO' ? '+' : 'craint'} {l.cardB.name}</td>
                  <td>{l.name}</td>
                  <td>{l.kind === 'WEAKNESS' ? `−${l.value} ATT, action bloquée` : l.effect === 'CRIT' ? EFFECT_LABELS.CRIT : `${EFFECT_LABELS[l.effect]} ${l.value}`}</td>
                  <td><button className={`${styles.actionBtn} ${styles.banBtn}`} onClick={() => removeLink(l)}>Suppr</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="surface" style={{ padding: 16, borderRadius: 12 }}>
        <h3 style={{ marginBottom: 8 }}>🥚 Easter eggs</h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: 12 }}>
          Chaque easter egg offre une fois par joueur une carte (idéalement cochée « secrète »). Le mot secret n’est jamais stocké en clair : seule son empreinte l’est.
          Ne l’écris pas dans le code ni dans le repo (il est public).
        </p>
        <div style={{ ...row, marginBottom: 12 }}>
          <input placeholder="Identifiant (egg_logo)" value={egg.id} onChange={(e) => setEgg({ ...egg, id: e.target.value })} style={{ ...input, width: 140 }} />
          <select value={egg.trigger} onChange={(e) => setEgg({ ...egg, trigger: e.target.value })} style={input}>
            {Object.entries(triggers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {egg.trigger === 'code' && (
            <input type="password" autoComplete="off" placeholder="Mot secret (laisser vide pour garder l’actuel)" value={egg.secret} onChange={(e) => setEgg({ ...egg, secret: e.target.value })} style={{ ...input, flex: 1 }} />
          )}
          <select value={egg.cardId} onChange={(e) => setEgg({ ...egg, cardId: e.target.value })} style={input}><option value="">Carte offerte…</option>{cardOptions}</select>
          <select value={egg.rarity} onChange={(e) => setEgg({ ...egg, rarity: e.target.value })} style={input}>
            {Object.entries(RARITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input placeholder="Indice affiché aux joueurs (optionnel)" value={egg.hint} onChange={(e) => setEgg({ ...egg, hint: e.target.value })} style={{ ...input, flex: 1 }} />
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={egg.active} onChange={(e) => setEgg({ ...egg, active: e.target.checked })} /> Actif</label>
          <button className="btn btn-primary btn-sm" onClick={saveEgg}>Enregistrer</button>
        </div>
        <div className={styles.tableContainer}>
          <table className={styles.table}>
            <thead><tr><th>Id</th><th>Déclencheur</th><th>Carte</th><th>Trouvé</th><th></th></tr></thead>
            <tbody>
              {eggs.length === 0 && <tr><td colSpan={5} style={{ color: 'var(--color-text-muted)' }}>Aucun easter egg pour l’instant.</td></tr>}
              {eggs.map((e) => (
                <tr key={e.id} style={{ opacity: e.active ? 1 : 0.5 }}>
                  <td>{e.id}</td>
                  <td>{triggers[e.trigger] ?? e.trigger}{e.trigger === 'code' && (e.hasSecret ? ' 🔒' : ' ⚠️ sans mot')}{e.hint && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Indice : {e.hint}</div>}</td>
                  <td>{e.card.name} · {RARITY_LABELS[e.rarity]}{!e.card.secret && <div style={{ fontSize: '0.75rem', color: 'var(--color-warning)' }}>Carte non secrète (aussi en booster)</div>}</td>
                  <td>{e.finds} joueur{e.finds > 1 ? 's' : ''}</td>
                  <td>
                    <div className={styles.actionGroup}>
                      <button className={`${styles.actionBtn} ${styles.approveBtn}`} onClick={() => setEgg({ id: e.id, trigger: e.trigger, cardId: e.cardId, rarity: e.rarity, hint: e.hint ?? '', secret: '', active: e.active })}>Éditer</button>
                      <button className={`${styles.actionBtn} ${styles.banBtn}`} onClick={() => removeEgg(e)}>Suppr</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
