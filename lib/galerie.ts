// Photos montrées pour un format : sur la fiche (galerie) et sur la carte de collection.
import type { Product } from './products';
import { GALERIE_PAR_COULEUR } from './vignettes';

// Coloris d'un format, sans le modèle : « Smoke gray · 3 têtes » donne « Smoke gray ».
// « Smoky gray » et « Smoke gray » désignent le même coloris.
export function familleCouleur(label: string): string {
  return label.split(' · ')[0].replace('Smoky', 'Smoke');
}

/**
 * Indices des photos à montrer pour un format.
 * - Fiche par coloris (GALERIE_PAR_COULEUR) : les photos de ce format.
 *   Sans photo pour ce format : celles du premier format de même coloris qui en a.
 *   Sans photo pour ce coloris : celles du premier format.
 * - Autres fiches : toutes les photos.
 */
export function indicesGalerie(produit: Product, coloris: string | undefined): number[] {
  const indices = produit.images.map((_, i) => i);
  const couleurs = produit.imageColor;
  if (!GALERIE_PAR_COULEUR.has(produit.id) || !couleurs) return indices;

  const photosDe = (label: string) => indices.filter((i) => couleurs[i] === label);
  const premier = produit.sizes?.[0]?.label;
  if (!coloris) return premier ? photosDe(premier) : indices;
  if (photosDe(coloris).length > 0) return photosDe(coloris);

  const famille = familleCouleur(coloris);
  const meme = produit.sizes?.map((s) => s.label).find((l) => familleCouleur(l) === famille && photosDe(l).length > 0);
  if (meme) return photosDe(meme);

  return premier ? photosDe(premier) : indices;
}
