'use client';

import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import ActivityFeed from '@/components/social/ActivityFeed';
import { Logo } from '@/components/brand/Brand';
import { EvidenceBag } from '@/components/brand/EvidenceBag';
import { Icon } from '@/components/ui/Icon';
import { SecretTaps } from '@/components/eggs/EggCelebration';
import styles from './home.module.css';

export default function HomePage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [stats, setStats] = useState({ unopenedPacks: 0, totalCards: 0, uniqueCards: 0, dustBalance: 0 });
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login');
    if (status === 'authenticated') {
      const s = session?.user as any;
      if (s?.status === 'PENDING') router.replace('/waiting-approval');
      else if (s?.status === 'BANNED') router.replace('/login');
    }
  }, [status, session, router]);

  useEffect(() => {
    if (status === 'authenticated') {
      fetch('/api/me')
        .then(r => r.json())
        .then(d => {
          if (d.stats) setStats({ ...d.stats, dustBalance: d.user?.dustBalance ?? (session?.user as any)?.dustBalance ?? 0 });
        })
        .catch(() => {})
        .finally(() => setLoadingStats(false));
    }
  }, [status, session]);

  if (status === 'loading') {
    return (
      <main className={styles.homePage}>
        <div className="page-center">
          <div className="spinner" />
        </div>
      </main>
    );
  }

  if (!session) return null;
  if ((session.user as any).status === 'PENDING' || (session.user as any).status === 'BANNED') return null;

  const user = session.user as any;
  const initials = user.username?.charAt(0).toUpperCase() || user.email.charAt(0).toUpperCase();
  const dust = loadingStats ? user.dustBalance : stats.dustBalance;
  const unopenedPacks = stats.unopenedPacks;
  const totalCards = stats.totalCards;
  const uniqueCards = stats.uniqueCards;

  return (
    <main className={styles.homePage}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <SecretTaps trigger="logo" taps={7}><Logo size={30} className={styles.headerLogo} /></SecretTaps>
          <span className={styles.headerTitle}><span className="neon neon-buzz">La Milf</span><small>TCG</small></span>
        </div>
        <div className={styles.headerRight}>
          <div className={styles.dustDisplay}>
            <Icon name="dust" size={22} className={styles.dustIcon} title="Poussière" />{dust}
          </div>
          <div className={styles.userMenuWrap}>
            <div className={styles.avatar} onClick={() => setShowUserMenu(!showUserMenu)}>
              {user.image ? <img src={user.image} alt={user.username} className={styles.avatarImg} /> : <div className={styles.avatarPlaceholder}>{initials}</div>}
            </div>
            {showUserMenu && (
              <div className={styles.userMenu}>
                <div className={`${styles.userMenuItem} ${styles.userMenuName}`}>{user.username || user.name}</div>
                <div className={`${styles.userMenuItem} ${styles.userMenuEmail}`}>{user.email}</div>
                <div className={styles.userMenuDivider} />
                <Link href={`/players/${user.id}`} className={styles.userMenuItem}><Icon name="profile" size={20} /> Mon profil</Link>
                {user.role === 'ADMIN' && <Link href="/admin" className={styles.userMenuItem}><Icon name="badge" size={20} /> Administration</Link>}
                <button className={`${styles.userMenuItem} ${styles.userMenuDanger}`} onClick={() => signOut({ callbackUrl: '/login' })}><Icon name="logout" size={20} /> Se déconnecter</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={styles.content}>
        <div className={styles.welcomeSection}>
          <span className="tape">Bienvenue au poste</span>
          <h1 className={styles.welcomeText}>Salut {user.username || user.name}</h1>
          <p className={styles.welcomeSubtext}>Prêt à découvrir tes nouvelles cartes ?</p>
        </div>

        <section className={styles.boosterSection}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}><Icon name="booster" size={26} /> Tes boosters {unopenedPacks > 0 && <span className={styles.boosterCount}>{unopenedPacks}</span>}</h2>
          </div>
          {loadingStats ? <div className="spinner" /> : unopenedPacks > 0 ? (
            <div className={`${styles.boosterCard} surface`}>
              <EvidenceBag size={62} className={styles.boosterBag} />
              <div className={styles.boosterInfo}>
                <h3 className={styles.boosterTitle}>Booster Standard</h3>
                <p className={styles.boosterDesc}>{unopenedPacks} scellé{unopenedPacks > 1 ? 's' : ''} à ouvrir · 3 cartes par paquet</p>
              </div>
              <Link href="/open-pack" className="btn btn-primary">Ouvrir</Link>
            </div>
          ) : (
            <div className={`${styles.emptyBoosters} surface`}>
              <Icon name="folder" size={46} className={styles.emptyIcon} />
              <p className={styles.emptyText}>Aucun booster disponible. Un admin doit t'en distribuer !</p>
            </div>
          )}
        </section>

        <section>
          <div className={styles.quickActions}>
            <Link href="/duel" className={`${styles.quickAction} surface`} style={{ gridColumn: '1 / -1' }}>
              <Icon name="duel" size={40} className={styles.quickActionIcon} /><div className={styles.quickActionLabel}>Duels : défie un pote</div>
            </Link>
            <Link href="/collection" className={`${styles.quickAction} surface`}>
              <Icon name="collection" size={40} className={styles.quickActionIcon} /><div className={styles.quickActionLabel}>Ma Collection</div>
            </Link>
            <Link href="/shop" className={`${styles.quickAction} surface`}>
              <Icon name="shop" size={40} className={styles.quickActionIcon} /><div className={styles.quickActionLabel}>Boutique</div>
            </Link>
            <Link href="/trades" className={`${styles.quickAction} surface`}>
              <Icon name="trade" size={40} className={styles.quickActionIcon} /><div className={styles.quickActionLabel}>Échanges</div>
            </Link>
            <Link href="/leaderboard" className={`${styles.quickAction} surface`}>
              <Icon name="crown" size={40} className={styles.quickActionIcon} /><div className={styles.quickActionLabel}>Classement</div>
            </Link>
          </div>
        </section>

        <section>
          <div className={styles.sectionHeader}><h2 className={styles.sectionTitle}><Icon name="chart" size={26} /> Ton casier</h2></div>
          <div className={`${styles.statsGrid} surface`}>
            <div className={styles.statItem}><div className={styles.statValue}>{totalCards}</div><div className={styles.statLabel}>Cartes</div></div>
            <div className={styles.statItem}><div className={styles.statValue}>{uniqueCards}</div><div className={styles.statLabel}>Uniques</div></div>
            <div className={styles.statItem}><div className={styles.statValue}>{dust}</div><div className={styles.statLabel}>Poussière</div></div>
          </div>
        </section>

        <section>
          <div className={styles.sectionHeader}><h2 className={styles.sectionTitle}><Icon name="megaphone" size={26} /> Main courante</h2></div>
          <div className={`surface ${styles.feedPanel}`}>
            <ActivityFeed />
          </div>
        </section>
      </div>

      <nav className={styles.bottomNav}>
        <Link href="/" className={`${styles.navItem} ${styles.navItemActive}`}><Icon name="home" size={30} className={styles.navIcon} /><span className={styles.navLabel}>Accueil</span></Link>
        <Link href="/collection" className={styles.navItem}><Icon name="collection" size={30} className={styles.navIcon} /><span className={styles.navLabel}>Collection</span></Link>
        <Link href="/open-pack" className={`${styles.navItem} ${styles.navCenter}`}><span className="stamp-btn"><Icon name="booster" size={36} /></span><span className={styles.navLabel}>Ouvrir</span></Link>
        <Link href="/shop" className={styles.navItem}><Icon name="shop" size={30} className={styles.navIcon} /><span className={styles.navLabel}>Boutique</span></Link>
        <Link href="/trades" className={styles.navItem}><Icon name="trade" size={30} className={styles.navIcon} /><span className={styles.navLabel}>Échanges</span></Link>
      </nav>
    </main>
  );
}
