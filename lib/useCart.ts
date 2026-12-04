'use client';

import { useState, useEffect, useCallback } from 'react';
import { trackAddToCart, trackRemoveFromCart, suivreContenuPanier } from './analytics';
import { isSoldOut } from './soldout';

const KEY = 'ms_cart';
const EVENT = 'ms_cart_change';

export interface CartItem {
  id: number;
  qty: number;
  size?: string; // taille choisie (ex. tableaux muraux) — facultatif
}

// Deux lignes de panier sont identiques si même produit ET même taille.
const sameLine = (a: CartItem, b: { id: number; size?: string }) =>
  a.id === b.id && (a.size || '') === (b.size || '');

function readStorage(): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

function persist(next: CartItem[]) {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(EVENT));
  // Suivi interne (tableau de bord) : contenu du panier à chaque changement, si le suivi est accepté
  try {
    suivreContenuPanier(next);
  } catch {
    /* le suivi ne doit jamais gêner le panier */
  }
}

export function useCart() {
  const [items, setItems] = useState<CartItem[]>([]);

  useEffect(() => {
    // Lecture du panier (store client localStorage) au montage — motif légitime.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItems(readStorage());
    const sync = () => setItems(readStorage());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const addItem = useCallback((id: number, size?: string) => {
    // Produit en rupture : jamais ajouté au panier (voir lib/soldout.ts).
    if (isSoldOut(id)) return;
    setItems((prev) => {
      const existing = prev.find((x) => sameLine(x, { id, size }));
      const next = existing
        ? prev.map((x) => (sameLine(x, { id, size }) ? { ...x, qty: x.qty + 1 } : x))
        : [...prev, { id, qty: 1, ...(size ? { size } : {}) }];
      persist(next);
      return next;
    });
    trackAddToCart(id, size);
  }, []);

  const removeItem = useCallback((id: number, size?: string) => {
    // Quantité retirée, lue dans le stockage (source de vérité) avant la mise à jour
    const ligne = readStorage().find((x) => sameLine(x, { id, size }));
    setItems((prev) => {
      const next = prev.filter((x) => !sameLine(x, { id, size }));
      persist(next);
      return next;
    });
    if (ligne) trackRemoveFromCart(id, size, ligne.qty);
  }, []);

  const updateQty = useCallback((id: number, qty: number, size?: string) => {
    if (qty < 1) return;
    const ligne = readStorage().find((x) => sameLine(x, { id, size }));
    setItems((prev) => {
      const next = prev.map((x) => (sameLine(x, { id, size }) ? { ...x, qty } : x));
      persist(next);
      return next;
    });
    // Quantité diminuée : on signale seulement la différence retirée
    if (ligne && qty < ligne.qty) trackRemoveFromCart(id, size, ligne.qty - qty);
  }, []);

  const clearCart = useCallback(() => {
    persist([]);
    setItems([]);
  }, []);

  const count = items.reduce((sum, x) => sum + x.qty, 0);
  const inCart = useCallback((id: number) => items.some((x) => x.id === id), [items]);

  return { items, addItem, removeItem, updateQty, clearCart, count, inCart };
}
