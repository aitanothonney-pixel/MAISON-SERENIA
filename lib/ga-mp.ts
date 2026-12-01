// Mesure serveur de l'achat (GA4, « Measurement Protocol »). Appelée par le webhook Stripe
// au moment où le paiement est CONFIRMÉ. Indépendante du navigateur : une commande payée
// est comptée même si le client ferme la page ou bloque les scripts de mesure, et une
// seule fois par paiement. Aucune donnée personnelle : ni nom, ni e-mail, ni adresse,
// ni téléphone. Rien n'est envoyé sans consentement : sans identifiant GA transmis à la
// commande (client qui a refusé la mesure), l'achat n'est pas mesuré.
import { products } from './products';

const URL_MP = 'https://www.google-analytics.com/mp/collect';
// Marqueur posé sur le PaymentIntent Stripe : garantit qu'un paiement n'est compté qu'une fois
const CLE_ENVOYE = 'ga_purchase_sent';
const REGEX_CLIENT = /^\d+\.\d+$/;
const REGEX_SESSION = /^\d{1,20}$/;

const arrondi = (n: number) => Math.round(n * 100) / 100;

// Identifiants GA envoyés par le navigateur à la commande : validés avant usage.
export function identifiantsGaValides(brut: unknown): { client_id: string; session_id?: string } | null {
  const o = (brut ?? null) as { client_id?: unknown; session_id?: unknown } | null;
  if (!o || typeof o !== 'object' || typeof o.client_id !== 'string' || !REGEX_CLIENT.test(o.client_id)) {
    return null;
  }
  const session = typeof o.session_id === 'string' && REGEX_SESSION.test(o.session_id) ? o.session_id : undefined;
  return session ? { client_id: o.client_id, session_id: session } : { client_id: o.client_id };
}

// Sous-ensemble de la session Stripe utilisé ici (aucune donnée client n'y figure).
export interface SessionPayee {
  id: string;
  payment_status?: string | null;
  currency?: string | null;
  amount_total?: number | null;
  payment_intent?: string | { id: string } | null;
  metadata?: Record<string, string> | null;
}

interface LigneMetadata {
  i: number; // identifiant produit
  v: string; // taille ou variante (vide si aucune)
  q: number; // quantité
  p: number; // prix unitaire réellement facturé, en centimes
}

// `ga_items` (metadata de la session, écrite par app/api/checkout) : liste compacte des articles.
function lignesDepuisMetadata(json: string | undefined): LigneMetadata[] | null {
  if (!json) return null;
  try {
    const data: unknown = JSON.parse(json);
    if (!Array.isArray(data)) return null;
    const lignes = data.filter(
      (l): l is LigneMetadata => !!l && typeof l.i === 'number' && typeof l.q === 'number' && typeof l.p === 'number',
    );
    return lignes.length ? lignes : null;
  } catch {
    return null;
  }
}

// Corps de la requête GA4 : un événement « purchase », en CHF.
export function construireAchatGa(session: SessionPayee, clientId: string, debug = false) {
  const lignes = lignesDepuisMetadata(session.metadata?.ga_items);
  const montant = session.amount_total ?? 0;
  const items = lignes?.map((l) => {
    const produit = products.find((p) => p.id === l.i);
    return {
      item_id: String(l.i),
      item_name: produit?.name ?? `Produit ${l.i}`,
      ...(produit ? { item_category: produit.category } : {}),
      ...(l.v ? { item_variant: l.v } : {}),
      price: arrondi(l.p / 100),
      quantity: l.q,
    };
  });
  // Frais de livraison = montant payé − articles (les remises sont déjà dans le prix unitaire)
  const articles = lignes ? lignes.reduce((s, l) => s + l.p * l.q, 0) : null;

  const params: Record<string, unknown> = {
    transaction_id: session.id,
    currency: (session.currency || 'chf').toUpperCase(),
    // Montant réellement payé, livraison comprise
    value: arrondi(montant / 100),
  };
  if (articles !== null) params.shipping = arrondi(Math.max(0, montant - articles) / 100);
  if (items) params.items = items;
  const sessionGa = session.metadata?.ga_session_id;
  if (sessionGa && REGEX_SESSION.test(sessionGa)) params.session_id = sessionGa;
  if (debug) params.debug_mode = 1; // visible dans DebugView (tests uniquement)

  return { client_id: clientId, events: [{ name: 'purchase', params }] };
}

export interface DepsMesureGa {
  mesureId?: string;
  secret?: string;
  debug?: boolean;
  fetch: typeof fetch;
  lirePaymentIntent: (id: string) => Promise<{ metadata?: Record<string, string> | null }>;
  ecrirePaymentIntent: (id: string, metadata: Record<string, string>) => Promise<unknown>;
  journal?: (message: string) => void;
}

export type ResultatMesureGa = 'envoye' | 'deja_envoye' | 'ignore' | 'echec';

// Mesure un paiement confirmé. Ne lève pas d'erreur vers l'appelant pour l'envoi GA.
export async function mesurerAchatGa4(session: SessionPayee, deps: DepsMesureGa): Promise<ResultatMesureGa> {
  if (session.payment_status !== 'paid') return 'ignore';
  const clientId = session.metadata?.ga_client_id;
  if (!clientId || !REGEX_CLIENT.test(clientId)) return 'ignore'; // pas de consentement à la mesure
  if (!deps.mesureId || !deps.secret) return 'ignore'; // GA4 non configuré
  const piId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!piId) return 'ignore';

  // Anti-doublon : le marqueur est posé sur le paiement AVANT l'envoi.
  const paiement = await deps.lirePaymentIntent(piId);
  if (paiement.metadata?.[CLE_ENVOYE] === '1') return 'deja_envoye';
  await deps.ecrirePaymentIntent(piId, { [CLE_ENVOYE]: '1' });

  const corps = construireAchatGa(session, clientId, !!deps.debug);
  const url =
    `${URL_MP}?measurement_id=${encodeURIComponent(deps.mesureId)}` +
    `&api_secret=${encodeURIComponent(deps.secret)}`;
  try {
    const res = await deps.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`GA4 HTTP ${res.status}`);
    return 'envoye';
  } catch (e) {
    deps.journal?.(`achat non transmis : ${e instanceof Error ? e.message : String(e)}`);
    // Marqueur retiré : une nouvelle livraison de l'événement Stripe pourra réessayer.
    await deps.ecrirePaymentIntent(piId, { [CLE_ENVOYE]: '' }).catch(() => {});
    return 'echec';
  }
}
