// ============================================================================
// Devise de paiement. Module PUR (ni React, ni base) : utilisable côté serveur
// (création du paiement Stripe, statistiques) et côté navigateur (affichage).
//
// Règle : les prix sont saisis en CHF. Hors Suisse, le visiteur voit et paie en euros,
// au taux fixe ci-dessous ; la Suisse reste en CHF. Le cookie « mss-currency » (posé par
// proxy.ts) décide, pour l'affichage comme pour le paiement : le prix vu est donc le prix facturé.
// ============================================================================

export type Devise = 'CHF' | 'EUR';

// Taux fixe CHF -> EUR. Une seule source : lib/currency.tsx (affichage) le réutilise.
export const CHF_TO_EUR = 1.05;

// Montant en CHF, converti dans la devise et arrondi au centime.
// Même calcul que convertPrice (lib/currency.tsx) : l'écran et Stripe affichent le même prix.
export function montantDans(montantChf: number, devise: Devise): number {
  const v = devise === 'EUR' ? montantChf * CHF_TO_EUR : montantChf;
  return Math.round(v * 100) / 100;
}

// Montant dans la devise, en centimes : c'est la valeur attendue par Stripe.
export function centimesDevise(montantChf: number, devise: Devise): number {
  return Math.round(montantDans(montantChf, devise) * 100);
}

// Montant payé (dans la devise de la session Stripe), ramené en CHF pour les statistiques,
// qui restent en francs suisses.
export function versChf(montant: number, devise: string | null | undefined): number {
  return devise?.toUpperCase() === 'EUR' ? montant / CHF_TO_EUR : montant;
}

// Devise d'un visiteur, lue exactement comme l'affichage : cookie « mss-currency ».
// Sans cookie valide, EUR (valeur par défaut de l'affichage).
export function devisePour(cookie: string | null | undefined): Devise {
  const entree = (cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith('mss-currency='));
  return entree === 'mss-currency=CHF' ? 'CHF' : 'EUR';
}
