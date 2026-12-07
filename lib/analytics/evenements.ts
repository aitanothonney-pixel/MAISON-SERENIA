// ============================================================================
// Suivi e-commerce — événements : validation, nettoyage et mise en forme.
//
// Module PUR (aucun accès réseau ni navigateur). Utilisé par le navigateur, par
// l'API de collecte et par le webhook Stripe. Règles :
// • seuls les champs utiles aux indicateurs sont conservés ;
// • tout texte libre est nettoyé (caractères de contrôle retirés) et borné ;
// • tout nombre est vérifié dans une plage ; tout lot malformé est refusé.
// Aucune donnée personnelle n'est acceptée : ni nom, ni e-mail, ni adresse, ni IP.
// ============================================================================

import { products } from '../products';
import { versChf } from '../devise';

export const EVENEMENTS_NAVIGATEUR = [
  'page_view',
  'add_to_cart',
  'remove_from_cart',
  'begin_checkout',
  'cart_snapshot',
] as const;
export type NomEvenementNavigateur = (typeof EVENEMENTS_NAVIGATEUR)[number];
export type NomEvenement = NomEvenementNavigateur | 'purchase';

export const MAX_EVENEMENTS_PAR_LOT = 25;
export const MAX_OCTETS_PAR_LOT = 16_384;
const TOLERANCE_PASSE_MS = 48 * 3600_000;
const TOLERANCE_AVENIR_MS = 5 * 60_000;

// Identifiant visiteur : aléatoire, 16 à 64 caractères sûrs (aucun lien avec une personne)
const REGEX_VISITEUR = /^[A-Za-z0-9_-]{16,64}$/;
const REGEX_CHEMIN = /^\/[A-Za-z0-9/_.~%-]*$/;
const REGEX_SESSION_STRIPE = /^cs_[A-Za-z0-9_]{1,200}$/;

export interface LigneCart {
  p: number; // identifiant produit
  n: string; // nom du produit
  v: string | null; // taille ou variante
  q: number; // quantité
  u: number; // prix unitaire en CHF
}

// Forme exacte des lignes écrites dans la table analytics_events (voir migration 0005)
export interface LigneEvenement {
  name: NomEvenement;
  occurred_at: string;
  visitor_id: string | null;
  path: string | null;
  product_id: number | null;
  product_name: string | null;
  category: string | null;
  variant: string | null;
  unit_price_chf: number | null;
  quantity: number | null;
  value_chf: number | null;
  cart: LigneCart[] | null;
  order_ref: string | null;
  dedupe_key: string | null;
}

export function identifiantVisiteurValide(brut: unknown): string | null {
  return typeof brut === 'string' && REGEX_VISITEUR.test(brut) ? brut : null;
}

export function cheminValide(brut: unknown): string | null {
  if (typeof brut !== 'string' || brut.length > 200) return null;
  if (!REGEX_CHEMIN.test(brut) || brut.includes('..')) return null;
  return brut;
}

const RE_CONTROLE = /[\u0000-\u001F\u007F]/g;

function texte(brut: unknown, max: number): string | null {
  if (typeof brut !== 'string') return null;
  const propre = brut.replace(RE_CONTROLE, '').trim().slice(0, max);
  return propre === '' ? null : propre;
}

function nombre(brut: unknown, min: number, max: number): number | null {
  return typeof brut === 'number' && Number.isFinite(brut) && brut >= min && brut <= max ? brut : null;
}

function entier(brut: unknown, min: number, max: number): number | null {
  const n = nombre(brut, min, max);
  return n !== null && Number.isInteger(n) ? n : null;
}

const centimes = (n: number): number => Math.round(n * 100) / 100;

interface Article {
  product_id: number;
  product_name: string | null;
  category: string | null;
  variant: string | null;
  unit_price_chf: number;
  quantity: number;
}

function articleValide(o: Record<string, unknown>): Article | null {
  const product_id = entier(o.product_id, 1, 100_000);
  const unit_price_chf = nombre(o.unit_price, 0, 100_000);
  const quantity = entier(o.quantity, 1, 999);
  if (product_id === null || unit_price_chf === null || quantity === null) return null;
  return {
    product_id,
    product_name: texte(o.product_name, 160),
    category: texte(o.category, 80),
    variant: texte(o.variant, 120),
    unit_price_chf: centimes(unit_price_chf),
    quantity,
  };
}

function ligneCart(brut: unknown): LigneCart | null {
  if (!brut || typeof brut !== 'object') return null;
  const o = brut as Record<string, unknown>;
  const p = entier(o.p, 1, 100_000);
  const q = entier(o.q, 1, 999);
  const u = nombre(o.u, 0, 100_000);
  const n = texte(o.n, 160);
  if (p === null || q === null || u === null || n === null) return null;
  return { p, n, v: texte(o.v, 120), q, u: centimes(u) };
}

// Panier : au plus 30 lignes. Une seule ligne invalide rejette le panier entier.
export function panierValide(brut: unknown): LigneCart[] | null {
  if (!Array.isArray(brut) || brut.length > 30) return null;
  const lignes: LigneCart[] = [];
  for (const l of brut) {
    const ligne = ligneCart(l);
    if (ligne === null) return null;
    lignes.push(ligne);
  }
  return lignes;
}

// Un événement envoyé par le navigateur. Renvoie null si le format n'est pas bon.
export function evenementValide(brut: unknown, maintenantMs: number): LigneEvenement | null {
  if (!brut || typeof brut !== 'object') return null;
  const o = brut as Record<string, unknown>;
  const nom = o.name;
  if (typeof nom !== 'string' || !(EVENEMENTS_NAVIGATEUR as readonly string[]).includes(nom)) return null;
  const visitor_id = identifiantVisiteurValide(o.visitor_id);
  if (visitor_id === null) return null;

  // Horodatage du navigateur, accepté seulement s'il est plausible ; sinon l'heure du serveur
  const ts = typeof o.ts === 'number' && Number.isFinite(o.ts) ? o.ts : maintenantMs;
  const quand = ts < maintenantMs - TOLERANCE_PASSE_MS || ts > maintenantMs + TOLERANCE_AVENIR_MS ? maintenantMs : ts;

  const base: LigneEvenement = {
    name: nom as NomEvenement,
    occurred_at: new Date(quand).toISOString(),
    visitor_id,
    path: null,
    product_id: null,
    product_name: null,
    category: null,
    variant: null,
    unit_price_chf: null,
    quantity: null,
    value_chf: null,
    cart: null,
    order_ref: null,
    dedupe_key: null,
  };

  switch (nom as NomEvenementNavigateur) {
    case 'page_view': {
      const path = cheminValide(o.path);
      return path === null ? null : { ...base, path };
    }
    case 'add_to_cart':
    case 'remove_from_cart': {
      const a = articleValide(o);
      if (a === null) return null;
      return {
        ...base,
        product_id: a.product_id,
        product_name: a.product_name,
        category: a.category,
        variant: a.variant,
        unit_price_chf: a.unit_price_chf,
        quantity: a.quantity,
        value_chf: centimes(a.unit_price_chf * a.quantity),
      };
    }
    case 'begin_checkout':
    case 'cart_snapshot': {
      const panier = panierValide(o.cart);
      if (panier === null) return null;
      const calcule = centimes(panier.reduce((somme, l) => somme + l.u * l.q, 0));
      const total = nombre(o.value, 0, 1_000_000);
      return { ...base, cart: panier, value_chf: total === null ? calcule : centimes(total) };
    }
    default:
      return null;
  }
}

// Corps d'une requête de collecte : { evenements: [...] }. Null = format refusé (400).
// Les événements individuels invalides sont écartés, les autres sont gardés.
export function lotValide(corps: unknown, maintenantMs: number): LigneEvenement[] | null {
  if (!corps || typeof corps !== 'object') return null;
  const liste = (corps as { evenements?: unknown }).evenements;
  if (!Array.isArray(liste) || liste.length > MAX_EVENEMENTS_PAR_LOT) return null;
  const lignes: LigneEvenement[] = [];
  for (const e of liste) {
    const ligne = evenementValide(e, maintenantMs);
    if (ligne !== null) lignes.push(ligne);
  }
  return lignes;
}

// ── Achat (webhook Stripe) ──────────────────────────────────────────────────

export interface SessionAchat {
  id: string;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string> | null;
}

// `ga_items` (métadonnées écrites par le paiement) : articles avec prix facturé en centimes.
export function panierDepuisGa(json: string | null | undefined, devise?: string | null): LigneCart[] | null {
  if (!json) return null;
  let donnees: unknown;
  try {
    donnees = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(donnees)) return null;
  const lignes: LigneCart[] = [];
  for (const brut of donnees.slice(0, 30)) {
    if (!brut || typeof brut !== 'object') continue;
    const { i, v, q, p } = brut as { i?: unknown; v?: unknown; q?: unknown; p?: unknown };
    if (typeof i !== 'number' || typeof q !== 'number' || typeof p !== 'number') continue;
    const produit = products.find((x) => x.id === i);
    lignes.push({
      p: i,
      n: produit?.name ?? `Produit ${i}`,
      v: typeof v === 'string' && v !== '' ? v.slice(0, 120) : null,
      q: Math.max(1, Math.floor(q)),
      u: centimes(versChf(p / 100, devise)),
    });
  }
  return lignes.length > 0 ? lignes : null;
}

// Achat confirmé : une ligne « purchase », dédoublonnée par session Stripe.
// Le visiteur n'est rattaché que s'il a accepté le suivi au moment du paiement.
export function ligneAchat(session: SessionAchat, maintenantMs: number): LigneEvenement | null {
  if (session.payment_status !== 'paid') return null;
  if (typeof session.id !== 'string' || !REGEX_SESSION_STRIPE.test(session.id)) return null;
  const montant = nombre(session.amount_total, 0, 100_000_000);
  if (montant === null) return null;
  return {
    name: 'purchase',
    occurred_at: new Date(maintenantMs).toISOString(),
    visitor_id: identifiantVisiteurValide(session.metadata?.ms_visiteur),
    path: null,
    product_id: null,
    product_name: null,
    category: null,
    variant: null,
    unit_price_chf: null,
    quantity: null,
    value_chf: centimes(versChf(montant / 100, session.currency)),
    cart: panierDepuisGa(session.metadata?.ga_items, session.currency),
    order_ref: session.id,
    dedupe_key: `purchase:${session.id}`,
  };
}
