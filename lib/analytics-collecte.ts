'use client';

// ============================================================================
// Suivi e-commerce interne — envoi des événements depuis le navigateur.
//
// • Rien n'est envoyé sans acceptation du suivi (bandeau cookies, clé « cookie-consent »).
// • Les événements sont regroupés : un envoi toutes les 4 secondes, ou à la fermeture de la page.
// • Identifiant visiteur : aléatoire, créé après acceptation seulement, renouvelé après 13 mois,
//   effacé dès que le suivi est refusé. Il ne dit rien de la personne.
// • Jamais de nom, d'e-mail, d'adresse ni d'adresse IP : le navigateur ne les connaît pas ici.
// ============================================================================

import { identifiantVisiteurValide, type LigneCart, type NomEvenementNavigateur } from './analytics/evenements';

const CLE_CONSENTEMENT = 'cookie-consent';
const CLE_VISITEUR = 'ms_visiteur';
const DUREE_VISITEUR_MS = 400 * 86_400_000;
const URL_COLLECTE = '/api/analytics/collect';
const DELAI_ENVOI_MS = 4000;
const TAILLE_LOT = 12;
const MAX_PAR_REQUETE = 25;

type Donnees = Record<string, unknown>;

let file: Donnees[] = [];
let minuterie: ReturnType<typeof setTimeout> | null = null;
let dernierPanier: string | null = null;
let dernierePage: { chemin: string; instant: number } | null = null;
let ecouteursPoses = false;

function accepte(): boolean {
  try {
    return window.localStorage.getItem(CLE_CONSENTEMENT) === 'accepted';
  } catch {
    return false;
  }
}

function nouvelIdentifiant(): string {
  const octets = new Uint8Array(16);
  crypto.getRandomValues(octets);
  let binaire = '';
  for (const o of octets) binaire += String.fromCharCode(o);
  return btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Identifiant du visiteur, seulement si le suivi est accepté (créé au besoin)
export function identifiantVisiteur(): string | null {
  if (typeof window === 'undefined' || !accepte()) return null;
  try {
    const brut = window.localStorage.getItem(CLE_VISITEUR);
    if (brut) {
      const o = JSON.parse(brut) as { id?: unknown; cree?: unknown };
      if (identifiantVisiteurValide(o.id) !== null && typeof o.cree === 'number' && Date.now() - o.cree < DUREE_VISITEUR_MS) {
        return o.id as string;
      }
    }
    const id = nouvelIdentifiant();
    window.localStorage.setItem(CLE_VISITEUR, JSON.stringify({ id, cree: Date.now() }));
    return id;
  } catch {
    return null;
  }
}

// Identifiant joint à la commande (metadata Stripe), seulement si le suivi est accepté
export function identifiantVisiteurPourCommande(): string | null {
  return identifiantVisiteur();
}

// Refus du suivi : rien n'est plus envoyé, l'identifiant et les événements en attente sont effacés
export function oublierVisiteur(): void {
  file = [];
  if (minuterie !== null) {
    clearTimeout(minuterie);
    minuterie = null;
  }
  dernierPanier = null;
  dernierePage = null;
  try {
    window.localStorage.removeItem(CLE_VISITEUR);
  } catch {
    /* ignore */
  }
}

function envoyer(fermeture: boolean): void {
  if (minuterie !== null) {
    clearTimeout(minuterie);
    minuterie = null;
  }
  if (file.length === 0) return;
  const lot = file;
  file = [];
  if (!accepte()) return; // refus entre-temps : rien n'est envoyé
  for (let i = 0; i < lot.length; i += MAX_PAR_REQUETE) {
    const corps = JSON.stringify({ evenements: lot.slice(i, i + MAX_PAR_REQUETE) });
    try {
      if (fermeture && typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon(URL_COLLECTE, new Blob([corps], { type: 'application/json' }));
      } else {
        void fetch(URL_COLLECTE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: corps,
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      /* le suivi ne doit jamais gêner la page */
    }
  }
}

function initialiserEcouteurs(): void {
  if (ecouteursPoses) return;
  ecouteursPoses = true;
  window.addEventListener('pagehide', () => envoyer(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') envoyer(true);
  });
}

function enfiler(nom: NomEvenementNavigateur, donnees: Donnees): void {
  if (typeof window === 'undefined') return;
  const id = identifiantVisiteur();
  if (id === null) return;
  initialiserEcouteurs();
  file.push({ name: nom, visitor_id: id, ts: Date.now(), ...donnees });
  if (file.length >= TAILLE_LOT) envoyer(false);
  else if (minuterie === null) minuterie = setTimeout(() => envoyer(false), DELAI_ENVOI_MS);
}

// Événement d'un article (ajout, retrait, paiement) : détail produit, prix unitaire et quantité
export function enregistrerArticle(nom: 'add_to_cart' | 'remove_from_cart', article: {
  product_id: number; product_name: string; category: string; variant: string | null; unit_price: number; quantity: number;
}): void {
  enfiler(nom, article);
}

// Page vue (les doublons immédiats sont ignorés)
export function enregistrerPageVue(chemin: string): void {
  // Sans acceptation, rien n'est mémorisé : la page sera comptée dès l'acceptation
  if (identifiantVisiteur() === null) return;
  const maintenant = Date.now();
  if (dernierePage && dernierePage.chemin === chemin && maintenant - dernierePage.instant < 1500) return;
  dernierePage = { chemin, instant: maintenant };
  enfiler('page_view', { path: chemin });
}

// Contenu du panier, à chaque changement : sert à repérer les paniers abandonnés
export function enregistrerPanier(lignes: LigneCart[]): void {
  if (identifiantVisiteur() === null) return;
  const cle = JSON.stringify(lignes);
  if (cle === dernierPanier) return;
  dernierPanier = cle;
  const total = lignes.reduce((somme, l) => somme + l.u * l.q, 0);
  enfiler('cart_snapshot', { cart: lignes, value: Math.round(total * 100) / 100 });
}

// Début de paiement (valeur = total affiché, remises et livraison comprises)
export function enregistrerDebutPaiement(lignes: LigneCart[], total: number): void {
  enfiler('begin_checkout', { cart: lignes, value: Math.round(total * 100) / 100 });
}
