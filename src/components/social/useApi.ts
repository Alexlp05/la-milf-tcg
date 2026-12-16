'use client';
import { useCallback, useEffect, useState } from 'react';

/**
 * Charge une route API en JSON (url à null = rien à charger). Les données restent affichées
 * pendant un rechargement ; `loading` ne vaut vrai que tant qu'aucune réponse n'est arrivée pour cette url.
 */
export function useApi<T>(url: string | null) {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(url)
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (alive) setState({ url, data: ok ? body : null, error: ok ? null : body.error || 'Chargement impossible' });
      })
      .catch(() => { if (alive) setState({ url, data: null, error: 'Connexion impossible' }); });
    return () => { alive = false; };
  }, [url, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = !!url && state.url === url;
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: !!url && !fresh, reload };
}
