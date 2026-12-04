// ============================================================================
// Suivi e-commerce — accès à la base. SERVEUR UNIQUEMENT.
//
// Passe par l'API REST de Supabase avec la clé service_role (jamais envoyée au
// navigateur). Chaque appel a un délai maximal : un souci de base ne bloque jamais
// la visite ni le paiement (le webhook Stripe garde la main et acquitte l'événement).
// ============================================================================

import { isSupabaseConfigured, supabaseConfig } from '@/lib/supabaseAdmin';
import type { LigneEvenement } from './evenements';

const DELAI_MS = 4000;

export function analyticsConfigure(): boolean {
  return isSupabaseConfigured();
}

async function requete(
  chemin: string,
  init: { method: 'GET' | 'POST'; corps?: unknown; prefer?: string },
): Promise<Response> {
  const cfg = supabaseConfig();
  if (!cfg) throw new Error('Supabase non configuré');
  return fetch(`${cfg.url}/rest/v1${chemin}`, {
    method: init.method,
    body: init.corps === undefined ? undefined : JSON.stringify(init.corps),
    cache: 'no-store',
    signal: AbortSignal.timeout(DELAI_MS),
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
  });
}

// Écrit un lot d'événements (une requête)
export async function insererEvenements(lignes: LigneEvenement[]): Promise<void> {
  if (lignes.length === 0) return;
  const res = await requete('/analytics_events', { method: 'POST', corps: lignes, prefer: 'return=minimal' });
  if (!res.ok) throw new Error(`insertion analytics_events HTTP ${res.status}`);
}

// Écrit un achat une seule fois : renvoie false si cette session était déjà enregistrée
export async function insererSansDoublon(ligne: LigneEvenement): Promise<boolean> {
  const res = await requete('/analytics_events?on_conflict=dedupe_key', {
    method: 'POST',
    corps: [ligne],
    prefer: 'resolution=ignore-duplicates,return=representation',
  });
  if (!res.ok) throw new Error(`insertion achat HTTP ${res.status}`);
  const lues = (await res.json()) as unknown;
  return Array.isArray(lues) && lues.length > 0;
}

// Appelle une fonction SQL d'agrégation et renvoie ses lignes
export async function appelerFonction<T>(nom: string, parametres: Record<string, unknown>): Promise<T[]> {
  const res = await requete(`/rpc/${nom}`, { method: 'POST', corps: parametres });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`rpc ${nom} HTTP ${res.status} ${txt.slice(0, 160)}`);
  }
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as T[]) : [];
}
