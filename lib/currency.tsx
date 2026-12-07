'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { CHF_TO_EUR } from './devise';

// Devise: prix stockés en CHF (base, ce sont les prix que tu saisis).
// Un visiteur suisse voit le montant tel quel en CHF ; ailleurs, il est converti en EUR.
export type Currency = 'EUR' | 'CHF';

// Taux fixe CHF -> EUR : défini dans lib/devise.ts (une seule source, aussi utilisée par le paiement).
export { CHF_TO_EUR };

// Devise affichée au tout premier rendu, identique pour tous les visiteurs : les pages sont
// pré-générées (moins de calcul serveur). Le navigateur la remplace aussitôt par la devise du
// visiteur, lue dans le cookie « mss-currency » posé par proxy.ts.
export const DEVISE_AVANT_LECTURE: Currency = 'EUR';

// Visiteur sans cookie (cookies refusés, par exemple) : EUR, comme avant.
const DEVISE_SANS_COOKIE: Currency = 'EUR';

export const CurrencyContext = createContext<Currency>(DEVISE_AVANT_LECTURE);

export function useCurrency(): Currency {
  return useContext(CurrencyContext);
}

// Convertit un montant CHF (base) vers la devise cible.
export function convertPrice(amountChf: number, cur: Currency): number {
  const v = cur === 'EUR' ? amountChf * CHF_TO_EUR : amountChf;
  return Math.round(v * 100) / 100;
}

// Formate un montant (stocké en CHF) dans la devise du visiteur.
// EUR : toujours 2 décimales (ex. « 1 419,60 € »), car la conversion peut
// tomber sur une seule décimale. CHF : décimales affichées seulement si besoin
// (les entiers restent nets, ex. « 1 352 CHF », et les prix charme « 949,99 CHF »).
export function formatPrice(amountChf: number, cur: Currency): string {
  const v = convertPrice(amountChf, cur);
  const num = v.toLocaleString('fr-FR',
    cur === 'EUR'
      ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
      : { maximumFractionDigits: 2 },
  );
  return cur === 'CHF' ? `${num} CHF` : `${num} €`;
}

// Lit la devise du visiteur dans le navigateur, après le rendu : la mise en page ne lit plus les cookies.
export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [devise, setDevise] = useState<Currency>(DEVISE_AVANT_LECTURE);
  useEffect(() => {
    const cookie = document.cookie.split('; ').find((c) => c.startsWith('mss-currency='));
    const valeur = cookie?.split('=')[1];
    // Lecture du cookie du navigateur après le rendu — motif légitime.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDevise(valeur === 'CHF' || valeur === 'EUR' ? valeur : DEVISE_SANS_COOKIE);
  }, []);
  return <CurrencyContext.Provider value={devise}>{children}</CurrencyContext.Provider>;
}

// Composant d'affichage d'un prix (montant en EUR) — utilisable dans les pages serveur.
export function Price({ value }: { value: number }) {
  const cur = useCurrency();
  return <>{formatPrice(value, cur)}</>;
}
