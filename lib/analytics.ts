'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Suivi e-commerce GA4, côté navigateur.
//
// • Rien n'est envoyé sans « Tout accepter » (bandeau cookies) : sans consentement,
//   gtag.js n'est pas chargé et ces fonctions ne font rien.
// • Aucune donnée personnelle : seulement des produits (identifiant, nom, catégorie,
//   taille, prix en CHF), des montants et des identifiants techniques GA.
// • L'achat (« purchase ») n'est PAS envoyé depuis le navigateur : il est mesuré par le
//   serveur au moment où Stripe confirme le paiement (lib/ga-mp.ts), une seule fois.
// ─────────────────────────────────────────────────────────────────────────────

import { products, nice99 } from './products';
import { formatsDisponibles } from './galerie';
import type { LigneCart } from './analytics/evenements';
import {
  enregistrerArticle,
  enregistrerDebutPaiement,
  enregistrerPageVue,
  enregistrerPanier,
  oublierVisiteur,
} from './analytics-collecte';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

type Params = Record<string, unknown>;
type Produit = (typeof products)[number];
export interface LigneGa {
  id: number;
  qty: number;
  size?: string;
}

const CLE_CONSENTEMENT = 'cookie-consent';
const MESURE_ID = process.env.NEXT_PUBLIC_GA_ID;
// Mêmes pièces Bubble −30 % que le serveur (app/api/checkout) et le panier
const BUBBLE_IDS = [2, 6, 7, 8, 9, 10, 12, 13, 22];

const arrondi = (n: number) => Math.round(n * 100) / 100;

// ── Consentement ────────────────────────────────────────────────────────────

export function consentementAnalytique(): boolean {
  try {
    return window.localStorage.getItem(CLE_CONSENTEMENT) === 'accepted';
  } catch {
    return false;
  }
}

// Appelée par le bandeau à chaque choix. « Refuser » coupe la mesure, y compris dans la
// page déjà ouverte, et efface les cookies Google Analytics déjà posés.
export function appliquerConsentementAnalytique(accepte: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (MESURE_ID) {
      (window as unknown as Record<string, boolean>)[`ga-disable-${MESURE_ID}`] = !accepte;
    }
    if (accepte) {
      initialiserGa();
      // Première page vue dès l'acceptation (les doublons immédiats sont ignorés)
      const chemin = window.location?.pathname || '/';
      if (!chemin.startsWith('/gestion')) enregistrerPageVue(chemin);
    } else {
      effacerCookiesGa();
      oublierVisiteur(); // suivi interne : identifiant et événements en attente effacés
    }
  } catch {
    /* ignore */
  }
}

function effacerCookiesGa(): void {
  const morceaux = window.location.hostname.split('.');
  // Domaines possibles des cookies : l'hôte, puis les domaines parents (ex. .maison-serenia.com)
  const domaines = ['', ...morceaux.map((_, i) => `.${morceaux.slice(i).join('.')}`)];
  document.cookie
    .split(';')
    .map((c) => c.split('=')[0].trim())
    .filter((nom) => nom === '_ga' || nom.startsWith('_ga_'))
    .forEach((nom) =>
      domaines.forEach((domaine) => {
        document.cookie = `${nom}=; Max-Age=0; path=/${domaine ? `; domain=${domaine}` : ''}`;
      }),
    );
}

// Identifiants GA du navigateur, joints à la commande pour rattacher l'achat à la visite
// (source de trafic). Renvoyés uniquement si le client a accepté la mesure.
export function identifiantsGaPourCommande(): { client_id: string; session_id?: string } | null {
  if (!MESURE_ID || !consentementAnalytique()) return null;
  try {
    const cookies = new Map(
      document.cookie.split(';').map((c) => {
        const i = c.indexOf('=');
        return [c.slice(0, i).trim(), c.slice(i + 1).trim()] as const;
      }),
    );
    // _ga = GA1.2.<aléatoire>.<horodatage> : l'identifiant client sont les deux derniers blocs
    const clientId = (cookies.get('_ga') ?? '').split('.').slice(-2).join('.');
    if (!/^\d+\.\d+$/.test(clientId)) return null;
    // _ga_<ID> = GS1.1.<session>.<…> : identifiant de la session en cours
    const session = (cookies.get(`_ga_${MESURE_ID.replace(/^G-/, '')}`) ?? '').split('.')[2] ?? '';
    return /^\d{1,20}$/.test(session) ? { client_id: clientId, session_id: session } : { client_id: clientId };
  } catch {
    return null;
  }
}

// ── Envoi ───────────────────────────────────────────────────────────────────

let gaInitialise = false;

// Charge gtag.js une seule fois, et seulement après consentement. La configuration est
// mise en file avant tout événement : les premiers événements de la page ne sont pas perdus.
function initialiserGa(): void {
  if (gaInitialise || typeof window === 'undefined' || !MESURE_ID || !consentementAnalytique()) return;
  gaInitialise = true;
  const file = (window.dataLayer = window.dataLayer || []);
  window.gtag =
    window.gtag ||
    function gtag() {
      // gtag.js lit l'objet « arguments » de la file, comme dans le fragment officiel de Google
      // eslint-disable-next-line prefer-rest-params
      file.push(arguments);
    };
  window.gtag('js', new Date());
  window.gtag('config', MESURE_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    // Mode débogage (DebugView) uniquement si l'adresse contient ?ga_debug=1
    debug_mode: window.location.search.includes('ga_debug=1'),
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MESURE_ID)}`;
  document.head.appendChild(script);
}

// Envoie un événement GA4, seulement avec consentement.
export function gaEvent(name: string, params: Params = {}): void {
  try {
    if (typeof window === 'undefined' || !consentementAnalytique()) return;
    initialiserGa();
    window.gtag?.('event', name, params);
  } catch {
    /* ne jamais casser l'interface pour un souci de mesure */
  }
}

// Prix unitaire facturé, avec la même règle que le serveur : taille choisie (sinon la
// première taille proposée sur la fiche), pièces Bubble −30 %. En CHF, jamais converti.
function prixUnitaire(p: Produit, taille?: string): number {
  if (p.sizes?.length) {
    const choisie =
      (taille ? p.sizes.find((s) => s.label === taille) : undefined) ?? formatsDisponibles(p)[0] ?? p.sizes[0];
    return choisie.price;
  }
  return BUBBLE_IDS.includes(p.id) ? nice99(Math.round(p.price * 0.7)) : p.price;
}

function articleGa(id: number, qty = 1, taille?: string) {
  const p = products.find((x) => x.id === id);
  if (!p) return null;
  const variante =
    taille ?? (p.sizes?.length ? (formatsDisponibles(p)[0] ?? p.sizes[0]).label : undefined);
  return {
    item_id: String(p.id),
    item_name: p.name,
    item_category: p.category,
    ...(variante ? { item_variant: variante } : {}),
    price: prixUnitaire(p, taille),
    quantity: qty,
  };
}

function lignesGa(lignes: LigneGa[]) {
  return lignes
    .map((l) => articleGa(l.id, l.qty, l.size))
    .filter((a): a is NonNullable<typeof a> => a !== null);
}

// Fiche produit ouverte (taille par défaut).
export function trackViewItem(id: number): void {
  const a = articleGa(id);
  if (!a) return;
  gaEvent('view_item', { currency: 'CHF', value: a.price, items: [a] });
}

// Détail d'un article pour le suivi interne (tableau de bord)
function detailArticle(a: NonNullable<ReturnType<typeof articleGa>>) {
  return {
    product_id: Number(a.item_id),
    product_name: a.item_name,
    category: a.item_category,
    variant: a.item_variant ?? null,
    unit_price: a.price,
    quantity: a.quantity,
  };
}

// Ajout au panier.
export function trackAddToCart(id: number, taille?: string, qty = 1): void {
  const a = articleGa(id, qty, taille);
  if (!a) return;
  gaEvent('add_to_cart', { currency: 'CHF', value: arrondi(a.price * qty), items: [a] });
  enregistrerArticle('add_to_cart', detailArticle(a));
}

// Retrait du panier (ligne supprimée ou quantité diminuée).
export function trackRemoveFromCart(id: number, taille: string | undefined, qty: number): void {
  const a = articleGa(id, qty, taille);
  if (!a) return;
  gaEvent('remove_from_cart', { currency: 'CHF', value: arrondi(a.price * qty), items: [a] });
  enregistrerArticle('remove_from_cart', detailArticle(a));
}

// Lignes du panier au format du suivi interne : identifiant, nom, variante, quantité, prix unitaire
export function lignesPanierSuivies(lignes: LigneGa[]): LigneCart[] {
  return lignes.flatMap((l) => {
    const a = articleGa(l.id, l.qty, l.size);
    return a ? [{ p: Number(a.item_id), n: a.item_name, v: a.item_variant ?? null, q: l.qty, u: a.price }] : [];
  });
}

// Tiroir panier ouvert. Valeur = total affiché (remises et livraison comprises).
export function trackViewCart(lignes: LigneGa[], total: number): void {
  const items = lignesGa(lignes);
  if (items.length) gaEvent('view_cart', { currency: 'CHF', value: arrondi(total), items });
}

// Début du paiement. Valeur = total affiché (remises et livraison comprises).
export function trackBeginCheckout(lignes: LigneGa[], total: number): void {
  const items = lignesGa(lignes);
  if (items.length) {
    gaEvent('begin_checkout', { currency: 'CHF', value: arrondi(total), items });
    enregistrerDebutPaiement(lignesPanierSuivies(lignes), total);
  }
}

// Mise à jour du contenu du panier (appelée à chaque changement, voir lib/useCart.ts)
export function suivreContenuPanier(lignes: LigneGa[]): void {
  enregistrerPanier(lignesPanierSuivies(lignes));
}
