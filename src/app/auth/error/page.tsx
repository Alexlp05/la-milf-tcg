'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import styles from '../../login/login.module.css';

const MESSAGES: Record<string, { title: string; description: string }> = {
  AccessDenied: {
    title: 'Accès refusé',
    description: 'Ton compte est en attente de validation par un admin ou a été suspendu.',
  },
  Configuration: {
    title: 'Erreur de configuration',
    description: 'Problème côté serveur. Contacte un administrateur.',
  },
  OAuthAccountNotLinked: {
    title: 'Compte déjà lié',
    description: 'Cet email est déjà associé à une autre méthode de connexion.',
  },
  Default: {
    title: 'Erreur de connexion',
    description: 'Une erreur inattendue est survenue. Réessaie dans quelques instants.',
  },
};

function AuthErrorContent() {
  const error = useSearchParams().get('error');
  const msg = MESSAGES[error || 'Default'] || MESSAGES.Default;

  return (
    <div className={`${styles.pendingCard} kraft`} data-tab="Accès refusé">
      <div className={styles.pendingIcon}><Icon name="ban" size={44} /></div>
      <h1 className={styles.pendingTitle}>{msg.title}</h1>
      <p className={styles.pendingText}>{msg.description}</p>
      <Link href="/login" className="btn btn-primary btn-lg btn-block">
        Réessayer la connexion
      </Link>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <main className={styles.loginPage}>
      <Suspense fallback={<div className="spinner" />}>
        <AuthErrorContent />
      </Suspense>
    </main>
  );
}
