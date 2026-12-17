// Signaux temps réel (Supabase Realtime, canaux « broadcast »).
// Un signal ne transporte aucune donnée de jeu : il dit seulement « quelque chose a changé, relis l'API ».
// Les canaux sont publics (clé anon) : un faux signal ne peut provoquer qu'une relecture, jamais un coup.
import { supabaseAdmin } from './supabase';

export const duelTopic = (id: string) => `duel:${id}`;
export const playerTopic = (userId: string) => `player:${userId}`;

/** Envoie un signal par l'API REST de Realtime (aucune connexion à garder ouverte, compatible serverless). */
export async function broadcast(topic: string, event: string, payload: Record<string, unknown> = {}) {
  if (!supabaseAdmin) return;
  const channel = supabaseAdmin.channel(topic);
  try {
    await channel.httpSend(event, { ...payload, at: Date.now() }, { timeout: 2500 });
  } catch (e) {
    console.warn(`Realtime ${topic}:`, e instanceof Error ? e.message : e);
  } finally {
    void supabaseAdmin.removeChannel(channel);
  }
}
