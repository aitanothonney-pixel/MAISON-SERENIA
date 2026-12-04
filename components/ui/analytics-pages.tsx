'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { enregistrerPageVue } from '@/lib/analytics-collecte';

// Compte les pages vues, seulement si le visiteur a accepté le suivi (voir lib/analytics-collecte.ts).
// Ne rend rien : aucun changement visuel sur la boutique.
export function SuiviPages() {
  const chemin = usePathname();
  useEffect(() => {
    if (!chemin || chemin.startsWith('/gestion') || chemin.startsWith('/api')) return;
    enregistrerPageVue(chemin);
  }, [chemin]);
  return null;
}
