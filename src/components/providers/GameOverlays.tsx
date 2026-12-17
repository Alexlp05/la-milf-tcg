'use client';
// Éléments de jeu présents sur toutes les pages : bandeau des défis, célébration des easter eggs.
import { useSession } from 'next-auth/react';
import { useEffect } from 'react';
import { DuelInviteBanner } from '@/components/duel/DuelInviteBanner';
import { EggCelebration, claimEgg } from '@/components/eggs/EggCelebration';

export default function GameOverlays() {
  const { data: session } = useSession();
  const user = session?.user as { id?: string; status?: string } | undefined;
  const approved = user?.status === 'APPROVED' && !!user.id;

  // Les couche-tard sont récompensés (le serveur vérifie l'heure de Paris).
  useEffect(() => {
    if (!approved || new Date().getHours() !== 3 || sessionStorage.getItem('milf-night')) return;
    sessionStorage.setItem('milf-night', '1');
    void claimEgg('night');
  }, [approved]);

  if (!approved) return null;
  return (
    <>
      <DuelInviteBanner userId={user.id!} />
      <EggCelebration />
    </>
  );
}
