// ============================================================================
// Suivi e-commerce — enregistrement d'un achat confirmé. SERVEUR UNIQUEMENT.
//
// Appelé par le webhook Stripe une fois le paiement confirmé. Idempotent : une même
// session Stripe n'est enregistrée qu'une fois, même si Stripe renvoie l'événement.
// Un échec ici n'empêche jamais la commande (le webhook journalise et poursuit).
// ============================================================================

import { ligneAchat, type SessionAchat } from './evenements';
import { analyticsConfigure, insererSansDoublon } from './store';

export type ResultatAchat = 'enregistre' | 'deja_enregistre' | 'ignore';

export async function enregistrerAchatAnalytique(session: SessionAchat): Promise<ResultatAchat> {
  if (!analyticsConfigure()) return 'ignore';
  const ligne = ligneAchat(session, Date.now());
  if (ligne === null) return 'ignore';
  return (await insererSansDoublon(ligne)) ? 'enregistre' : 'deja_enregistre';
}
