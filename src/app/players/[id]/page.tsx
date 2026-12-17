'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import ActivityFeed from '@/components/social/ActivityFeed';
import { CardTile, PageHeader, PlayerAvatar, RarityChip, mintLabel } from '@/components/social/SocialUI';
import social from '@/components/social/social.module.css';
import { useApi } from '@/components/social/useApi';
import { useFeedback } from '@/components/ui/Feedback';
import { Icon } from '@/components/ui/Icon';
import { RARITY_ORDER } from '@/lib/game-constants';
import { SHOWCASE_SIZE, type PlayerProfile } from '@/lib/social-types';
import styles from '../players.module.css';

const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useFeedback();
  const { data: profile, error, reload } = useApi<PlayerProfile>(`/api/players/${id}`);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);


  const startEditing = () => { setPicked(profile?.showcase.map((s) => s.instanceId) ?? []); setEditing(true); };
  const togglePick = (instanceId: string) => setPicked((cur) =>
    cur.includes(instanceId) ? cur.filter((x) => x !== instanceId) : cur.length < SHOWCASE_SIZE ? [...cur, instanceId] : cur);
  const saveShowcase = async () => {
    setSaving(true);
    const r = await fetch('/api/me/showcase', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ instanceIds: picked }) });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) { toast.error(d.error || 'Vitrine non enregistrée'); return; }
    toast.success('Vitrine mise à jour');
    setEditing(false); reload();
  };

  if (error) return <main className={social.page}><PageHeader title="Profil" back="/leaderboard" /><p className={`${social.center} ${social.muted}`}>{error}</p></main>;
  if (!profile) return <main className={social.page}><PageHeader title="Profil" back="/leaderboard" /><div className={social.center}><div className="spinner" /></div></main>;

  const { player, stats, isMe } = profile;

  if (editing) {
    // Choix de la vitrine : une tuile par exemplaire, dans l'ordre de sélection.
    const copies = profile.collection.flatMap((g) => g.copies.map((c) => ({ ...c, rarity: g.rarity, card: g.card })));
    return (
      <main className={social.page}>
        <PageHeader title="Ma vitrine" back={`/players/${id}`} right={<span className={social.headerBadge}>{picked.length}/{SHOWCASE_SIZE}</span>} />
        <div className={social.content}>
          <p className={social.muted}>Choisis jusqu’à {SHOWCASE_SIZE} cartes, dans l’ordre où elles s’afficheront. Les potes qui ne les possèdent pas ne verront que leur rareté.</p>
          <div className={social.cardGrid}>
            {copies.map((c) => {
              const rank = picked.indexOf(c.instanceId);
              return (
                <CardTile key={c.instanceId} card={c.card} rarity={c.rarity} mintNumber={c.mintNumber} maxMint={c.maxMint}
                  selected={rank >= 0} dimmed={rank < 0 && picked.length >= SHOWCASE_SIZE} onClick={() => togglePick(c.instanceId)}
                  caption={rank >= 0 ? `Position ${rank + 1}` : mintLabel(c.mintNumber, c.maxMint)} />
              );
            })}
          </div>
          <div className={styles.pickerFoot}>
            <button className="btn btn-secondary" onClick={() => setEditing(false)} disabled={saving}>Annuler</button>
            <button className="btn btn-primary" onClick={saveShowcase} disabled={saving}>Enregistrer</button>
          </div>
        </div>
      </main>
    );
  }

  const ownedRarities = RARITY_ORDER.filter((r) => stats.byRarity[r] > 0).reverse();
  return (
    <main className={social.page}>
      <PageHeader title={isMe ? 'Mon profil' : player.name} back={isMe ? '/' : '/leaderboard'} />
      <div className={social.content}>
        <section className={`${social.panel} ${styles.hero}`}>
          <PlayerAvatar player={player} size={88} />
          <h2 className={styles.heroName}>{player.name}</h2>
          <span className={styles.heroSince}>Dans la bande depuis {new Date(profile.joinedAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</span>
          <div className={styles.ranks}>
            <Link href="/leaderboard" className={styles.rankPill}><Icon name="crown" size={18} /> {ordinal(stats.collectionRank)} en collection</Link>
            <Link href="/leaderboard?tab=prestige" className={styles.rankPill}><Icon name="diamond" size={18} /> {ordinal(stats.prestigeRank)} en prestige</Link>
          </div>
          <div className={styles.heroActions}>
            {isMe
              ? <button className="btn btn-secondary btn-sm" onClick={startEditing}>Modifier ma vitrine</button>
              : <Link href={`/trades?with=${player.id}`} className="btn btn-primary btn-sm"><Icon name="trade" size={20} /> Proposer un échange</Link>}
          </div>
        </section>

        <section className={social.panel}>
          <div className={styles.stats}>
            <div className={styles.stat}><strong>{stats.distinctCards}/{profile.totalInGame}</strong><span>Cartes</span></div>
            <div className={styles.stat}><strong>{stats.variants}</strong><span>Variantes</span></div>
            <div className={styles.stat}><strong>{stats.prestige.toLocaleString('fr-FR')}</strong><span>Prestige</span></div>
          </div>
          {ownedRarities.length > 0 && (
            <div className={styles.rarityRow}>
              {ownedRarities.map((r) => <span key={r}><RarityChip rarity={r} /> <small className={social.muted}>×{stats.byRarity[r]}</small></span>)}
            </div>
          )}
        </section>

        <section className={social.panel}>
          <h2 className={social.sectionTitle}>
            Vitrine
            {isMe && profile.showcase.length > 0 && <button className="btn btn-sm btn-secondary" onClick={startEditing}>Modifier</button>}
          </h2>
          <div className={styles.showcase}>
            {profile.showcase.map((s) => (
              <CardTile key={s.instanceId} card={s.card} rarity={s.rarity} mintNumber={s.mintNumber} maxMint={s.maxMint} caption={mintLabel(s.mintNumber, s.maxMint)} />
            ))}
            {Array.from({ length: SHOWCASE_SIZE - profile.showcase.length }, (_, i) => (
              isMe
                ? <button key={i} className={`${styles.slot} ${styles.slotButton}`} onClick={startEditing}><Icon name="plus" size={26} />Ajouter une carte</button>
                : <div key={i} className={styles.slot}>Emplacement libre</div>
            ))}
          </div>
        </section>

        {profile.families.length > 0 && (
          <section className={social.panel}>
            <h2 className={social.sectionTitle}>Familles</h2>
            <div className={styles.families}>
              {profile.families.map((f) => (
                <div key={f.family} className={`${styles.family} ${f.owned === f.total ? styles.familyDone : ''}`}>
                  <strong>{f.owned === f.total && <Icon name="medal" size={18} />}{f.family}</strong>
                  <span>{f.owned}/{f.total}</span>
                  <div className={styles.bar} role="progressbar" aria-valuenow={f.owned} aria-valuemin={0} aria-valuemax={f.total} aria-label={f.family}>
                    <i style={{ width: `${(f.owned / f.total) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className={social.panel}>
          <h2 className={social.sectionTitle}>Collection <span className={social.muted}>{stats.totalCopies} exemplaire{stats.totalCopies > 1 ? 's' : ''}</span></h2>
          {!profile.collection.length ? <p className={social.muted}>Pas encore de carte.</p> : (
            <div className={social.cardGrid}>
              {profile.collection.map((g) => (
                <CardTile key={`${g.cardId}-${g.rarity}`} card={g.card} rarity={g.rarity}
                  mintNumber={g.copies.length === 1 ? g.copies[0].mintNumber : null} maxMint={g.copies.length === 1 ? g.copies[0].maxMint : null}
                  caption={g.copies.length > 1 ? `×${g.copies.length}` : mintLabel(g.copies[0].mintNumber, g.copies[0].maxMint)} />
              ))}
            </div>
          )}
          {!isMe && profile.collection.some((g) => g.card.locked) && (
            <p className={`${social.muted} ${styles.mysteryNote}`}>Les cartes que tu n’as jamais eues restent mystère.</p>
          )}
        </section>

        <section className={social.panel}>
          <h2 className={social.sectionTitle}>Ses derniers exploits</h2>
          <ActivityFeed userId={player.id} emptyText="Pas encore d’exploit à raconter." />
        </section>
      </div>
    </main>
  );
}
