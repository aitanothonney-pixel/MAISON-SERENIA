// Luminaires sans descriptif : le texte (description, dimensions, matière, détails, entretien)
// n'est plus affiché. Les photos et schémas font foi : le texte ne doit pas les contredire.
import type { Product } from './products';

export const LUMIERES_SANS_DESCRIPTIF: ReadonlySet<number> = new Set([129, 130, 131, 134]);

/** Vrai pour un luminaire dont seules les photos et schémas renseignent le client. */
export function sansDescriptif(produit: Pick<Product, 'id'>): boolean {
  return LUMIERES_SANS_DESCRIPTIF.has(produit.id);
}

/**
 * Description courte, pour le référencement, le flux Google et les cartes.
 * Pour un luminaire sans descriptif : une phrase neutre, sans aucune caractéristique.
 */
export function descriptionCourte(produit: Product): string {
  if (!sansDescriptif(produit)) return produit.description;
  return `${produit.name} : choisissez votre version, les photos la détaillent.`;
}
