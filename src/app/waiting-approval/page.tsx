'use client';

import { useEffect, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import styles from '../login/login.module.css';

export default function WaitingApprovalPage() {
  const router = useRouter();
  const { data: session, update } = useSession();
  const [checking, setChecking] = useState(false);
  const approved = session?.user?.status === 'APPROVED';

  // Le jeton relit le statut en base : dès que l'admin valide, on file vers l'accueil.
  useEffect(() => {
    if (approved) router.replace('/');
  }, [approved, router]);

  const checkAgain = async () => {
    setChecking(true);
    try { await update(); } finally { setChecking(false); }
  };

  return (
    <main className={styles.loginPage}>
      <div className={`${styles.floatingCard} ${styles.floatingCard1}`} />
      <div className={`${styles.floatingCard} ${styles.floatingCard2}`} />
      <div className={`${styles.floatingCard} ${styles.floatingCard3}`} />

      <div className={`${styles.pendingCard} kraft`} data-tab="Dossier en attente">
        <div className={styles.pendingIcon}><Icon name="hourglass" size={44} /></div>
        <h1 className={styles.pendingTitle}>Compte en attente</h1>
        <p className={styles.pendingText}>
          Ton inscription est bien prise en compte. Un admin doit valider ton compte avant que tu puisses
          ouvrir tes boosters.
        </p>

        {session ? (
          <>
            <p className={`${styles.pendingText} ${styles.pendingNote}`}>
              Connecté en tant que <strong>{session.user.email}</strong>
            </p>
            <button className="btn btn-primary btn-lg btn-block" onClick={checkAgain} disabled={checking}>
              {checking ? 'Vérification…' : 'Vérifier à nouveau'}
            </button>
            <div className={styles.signOutRow}>
              <button className={styles.signOutLink} onClick={() => signOut({ callbackUrl: '/login' })}>
                Se déconnecter
              </button>
            </div>
          </>
        ) : (
          <Link href="/login" className="btn btn-primary btn-lg btn-block">
            Se reconnecter une fois validé
          </Link>
        )}
      </div>
    </main>
  );
}
