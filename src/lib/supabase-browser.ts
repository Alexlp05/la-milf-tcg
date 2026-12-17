'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Client navigateur, uniquement pour écouter les signaux temps réel (aucune lecture de table).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null | undefined;

export function realtimeClient(): SupabaseClient | null {
  if (client === undefined) {
    client = url && anonKey ? createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  }
  return client;
}
