import type { Metadata } from 'next';
import Link from 'next/link';
import styles from './confidentialite.module.css';

export const metadata: Metadata = { title: 'Confidentialité — La Milf TCG' };

// Page publique (hors du matcher de src/proxy.ts) : son adresse est demandée par Google pour publier la connexion.
export default function PrivacyPage() {
  return (
    <main className={styles.page}>
      <h1>Confidentialité</h1>
      <p>La Milf TCG est un jeu de cartes privé, gratuit et sans publicité, réservé à une bande d’amis.</p>

      <h2>Ce que le jeu garde</h2>
      <ul>
        <li>Ton compte Google : nom, adresse e-mail, photo de profil et les jetons techniques de connexion. Le jeu n’a accès ni à tes mails, ni à tes contacts, ni à tes fichiers.</li>
        <li>Ta partie : cartes, boosters, poussière, échanges, duels et activité.</li>
      </ul>

      <h2>À quoi ça sert</h2>
      <p>Uniquement à te connecter et à faire tourner le jeu. Rien n’est vendu, ni utilisé pour de la publicité ou du suivi.</p>

      <h2>Qui y a accès</h2>
      <ul>
        <li>Les joueurs acceptés voient ton nom, ta photo et ta partie.</li>
        <li>Les admins du jeu voient aussi ton adresse e-mail, pour valider ton accès.</li>
        <li>Les données sont hébergées chez Supabase (base en Irlande) et le site chez Vercel. La connexion passe par Google.</li>
      </ul>

      <h2>Cookies</h2>
      <p>Seulement ceux qui servent à te connecter et à te garder connecté.</p>

      <h2>Supprimer tes données</h2>
      <p>
        Demande à un admin de la bande : il supprime ton compte et tout ce qui va avec. Tu peux aussi retirer l’accès du jeu
        depuis les réglages de ton compte Google.
      </p>

      <Link href="/login" className={styles.back}>Retour à la connexion</Link>
    </main>
  );
}
