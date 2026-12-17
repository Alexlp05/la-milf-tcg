'use client';
// Bandeau affiché sur toutes les pages quand un pote te défie (hors pages de duel, qui les montrent déjà).
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useState } from 'react';
import { PlayerAvatar } from '@/components/social/SocialUI';
import type { DuelSummary } from '@/lib/duel-types';
import { useSignal } from './useSignal';
import styles from './duel.module.css';

export function DuelInviteBanner({ userId }: { userId: string }) {
  const pathname = usePathname();
  const [invites, setInvites] = useState<DuelSummary[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/duels/incoming', { cache: 'no-store' });
      if (r.ok) setInvites((await r.json()).invites ?? []);
    } catch {
      // Hors ligne : on réessaiera au prochain signal.
    }
  }, []);

  useSignal(`player:${userId}`, load, 30000, true);

  const invite = invites[0];
  if (!invite || pathname.startsWith('/duel')) return null;
  return (
    <Link href={`/duel/${invite.id}`} className={styles.banner}>
      <PlayerAvatar player={invite.foe} size={34} />
      <span className={styles.bannerText}>
        <strong>{invite.foe.name} te défie !</strong>
        Duel en {invite.mode === 'DRAFT' ? 'draft' : 'deck'}{invites.length > 1 ? ` · +${invites.length - 1} autre${invites.length > 2 ? 's' : ''}` : ''}
      </span>
      <span className={styles.bannerGo}>Répondre</span>
    </Link>
  );
}
