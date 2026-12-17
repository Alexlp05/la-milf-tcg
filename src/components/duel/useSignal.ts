'use client';
import { useEffect, useRef, useState } from 'react';
import { realtimeClient } from '@/lib/supabase-browser';

/**
 * Écoute un canal de signaux Supabase et appelle `onSignal` à chaque signal reçu.
 * Relit aussi l'API toutes les `pollMs` (beaucoup moins souvent si le temps réel est connecté) et au retour sur l'onglet.
 * `immediate` : un premier appel dès l'abonnement (chargement initial).
 */
export function useSignal(topic: string | null, onSignal: () => void, pollMs: number, immediate = false) {
  const callback = useRef(onSignal);
  useEffect(() => { callback.current = onSignal; });

  useEffect(() => {
    if (!topic) return;
    const fire = () => callback.current();
    const first = immediate ? setTimeout(fire, 0) : null;
    let live = false;
    let ticks = 0;
    const client = realtimeClient();
    const channel = client?.channel(topic).on('broadcast', { event: '*' }, fire).subscribe((status) => {
      live = status === 'SUBSCRIBED';
    });
    const timer = setInterval(() => {
      ticks++;
      if (document.visibilityState !== 'visible') return;
      if (!live || ticks % 4 === 0) fire();
    }, pollMs);
    const onVisible = () => { if (document.visibilityState === 'visible') fire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (first) clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      if (channel) void client?.removeChannel(channel);
    };
  }, [topic, pollMs, immediate]);
}

/** Horloge qui avance toutes les `ms` (comptes à rebours). */
export function useClock(ms = 250) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, ms);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [ms]);
  return now;
}
