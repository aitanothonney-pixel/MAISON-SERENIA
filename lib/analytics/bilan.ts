// ============================================================================
// Suivi e-commerce — bilan du tableau de bord (mise en forme). Module PUR.
//
// Transforme les résultats bruts de la base en données lisibles : séries complètes
// (les jours sans activité apparaissent à zéro), totaux, produits, ajouts et paniers
// abandonnés. Aucune donnée personnelle ne figure dans ces structures.
// ============================================================================

import { clesBuckets, FUSEAU, libelleBucket, type Granularite, type Periode } from './periodes';

// Formes renvoyées par les fonctions SQL (migration 0005)
export interface SerieBrute {
  bucket_start: string;
  visitors?: number | string | null;
  page_views?: number | string | null;
  add_to_cart?: number | string | null;
  abandoned_carts?: number | string | null;
  checkouts_started?: number | string | null;
  orders?: number | string | null;
  revenue_chf?: number | string | null;
}

export interface ConversionBrute {
  visitors: number | string | null;
  buyers: number | string | null;
  conversion_pct: number | string | null;
}

export interface ProduitBrut {
  product_id: number | null;
  product_name: string | null;
  category: string | null;
  variant: string | null;
  adds: number | string | null;
  quantity: number | string | null;
  avg_unit_price_chf: number | string | null;
  value_chf: number | string | null;
}

export interface AjoutBrut {
  occurred_at: string;
  product_id: number | null;
  product_name: string | null;
  variant: string | null;
  quantity: number | null;
  unit_price_chf: number | string | null;
  value_chf: number | string | null;
}

export interface AbandonBrut {
  last_action_at: string;
  item_count: number | string | null;
  value_chf: number | string | null;
  cart: { p: number; n: string; v: string | null; q: number; u: number }[] | null;
}

const nb = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const euros = (v: unknown): number => Math.round(nb(v) * 100) / 100;

export interface LigneSerie {
  debut: string;
  libelle: string;
  visiteurs: number;
  pagesVues: number;
  ajoutsPanier: number;
  paniersAbandonnes: number;
  paiementsCommences: number;
  commandes: number;
  montantChf: number;
}

export function construireSerie(periode: Periode, brutes: SerieBrute[]): LigneSerie[] {
  const parDebut = new Map<number, SerieBrute>();
  for (const l of brutes) parDebut.set(new Date(l.bucket_start).getTime(), l);
  return clesBuckets(periode.debut, periode.fin, periode.granularite).map((debut) => {
    const l = parDebut.get(debut.getTime());
    return {
      debut: debut.toISOString(),
      libelle: libelleBucket(debut, periode.granularite),
      visiteurs: nb(l?.visitors),
      pagesVues: nb(l?.page_views),
      ajoutsPanier: nb(l?.add_to_cart),
      paniersAbandonnes: nb(l?.abandoned_carts),
      paiementsCommences: nb(l?.checkouts_started),
      commandes: nb(l?.orders),
      montantChf: euros(l?.revenue_chf),
    };
  });
}

export interface Resume {
  visiteurs: number;
  acheteurs: number;
  tauxConversion: number | null;
  pagesVues: number;
  ajoutsPanier: number;
  paniersAbandonnes: number;
  paiementsCommences: number;
  commandes: number;
  montantChf: number;
}

type ClesNumeriques = Exclude<keyof LigneSerie, 'debut' | 'libelle'>;

export function construireResume(serie: LigneSerie[], conversion: ConversionBrute | undefined): Resume {
  const somme = (cle: ClesNumeriques) => serie.reduce((total, l) => total + l[cle], 0);
  return {
    visiteurs: nb(conversion?.visitors),
    acheteurs: nb(conversion?.buyers),
    tauxConversion: conversion?.conversion_pct == null ? null : euros(conversion.conversion_pct),
    pagesVues: somme('pagesVues'),
    ajoutsPanier: somme('ajoutsPanier'),
    paniersAbandonnes: somme('paniersAbandonnes'),
    paiementsCommences: somme('paiementsCommences'),
    commandes: somme('commandes'),
    montantChf: euros(somme('montantChf')),
  };
}

export interface LigneProduit {
  produitId: number | null;
  nom: string;
  categorie: string;
  variante: string | null;
  ajouts: number;
  quantite: number;
  prixMoyenChf: number;
  valeurChf: number;
}

export function construireProduits(brutes: ProduitBrut[]): LigneProduit[] {
  return brutes.map((p) => ({
    produitId: p.product_id === null ? null : nb(p.product_id),
    nom: p.product_name ?? 'Produit inconnu',
    categorie: p.category ?? '',
    variante: p.variant,
    ajouts: nb(p.adds),
    quantite: nb(p.quantity),
    prixMoyenChf: euros(p.avg_unit_price_chf),
    valeurChf: euros(p.value_chf),
  }));
}

export interface LigneAjout {
  quand: string;
  produitId: number | null;
  nom: string;
  variante: string | null;
  quantite: number;
  prixUnitaireChf: number;
  valeurChf: number;
}

export function construireAjouts(brutes: AjoutBrut[]): LigneAjout[] {
  return brutes.map((a) => ({
    quand: new Date(a.occurred_at).toISOString(),
    produitId: a.product_id === null ? null : nb(a.product_id),
    nom: a.product_name ?? 'Produit inconnu',
    variante: a.variant,
    quantite: nb(a.quantity),
    prixUnitaireChf: euros(a.unit_price_chf),
    valeurChf: euros(a.value_chf),
  }));
}

export interface LigneAbandon {
  derniereAction: string;
  nombreArticles: number;
  valeurChf: number;
  articles: { nom: string; variante: string | null; quantite: number; prixUnitaireChf: number }[];
}

export function construireAbandons(brutes: AbandonBrut[]): LigneAbandon[] {
  return brutes.map((a) => ({
    derniereAction: new Date(a.last_action_at).toISOString(),
    nombreArticles: nb(a.item_count),
    valeurChf: euros(a.value_chf),
    articles: (a.cart ?? []).map((l) => ({
      nom: l.n,
      variante: l.v,
      quantite: nb(l.q),
      prixUnitaireChf: euros(l.u),
    })),
  }));
}

export const NOTES_BILAN: string[] = [
  'Visiteurs : personnes ayant accepté le suivi (bandeau cookies). Les autres ne sont pas comptés.',
  'Taux de conversion : visiteurs ayant acheté ÷ visiteurs, sur la période choisie.',
  'Paniers abandonnés : panier non vide, sans changement depuis 60 minutes, sans achat ensuite.',
  'Commandes : comptées à la confirmation du paiement, une seule fois par commande.',
  `Dates et heures : fuseau de Suisse (${FUSEAU}).`,
];

export interface Bilan {
  genere: string;
  fuseau: string;
  periode: { granularite: Granularite; du: string; au: string };
  resume: Resume;
  serie: LigneSerie[];
  produits: LigneProduit[];
  ajouts: { lignes: LigneAjout[]; page: number; aSuivante: boolean };
  abandons: { lignes: LigneAbandon[]; page: number; aSuivante: boolean };
  notes: string[];
}

export function construireBilan(args: {
  periode: Periode;
  genere: Date;
  serie: SerieBrute[];
  conversion: ConversionBrute[];
  produits: ProduitBrut[];
  ajouts: AjoutBrut[];
  abandons: AbandonBrut[];
  page: { ajouts: number; abandons: number };
  taille: number;
}): Bilan {
  const serie = construireSerie(args.periode, args.serie);
  return {
    genere: args.genere.toISOString(),
    fuseau: FUSEAU,
    periode: { granularite: args.periode.granularite, du: args.periode.du, au: args.periode.au },
    resume: construireResume(serie, args.conversion[0]),
    serie,
    produits: construireProduits(args.produits),
    ajouts: {
      lignes: construireAjouts(args.ajouts),
      page: args.page.ajouts,
      aSuivante: args.ajouts.length >= args.taille,
    },
    abandons: {
      lignes: construireAbandons(args.abandons),
      page: args.page.abandons,
      aSuivante: args.abandons.length >= args.taille,
    },
    notes: NOTES_BILAN,
  };
}
