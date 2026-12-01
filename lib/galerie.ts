// Photos montrées pour un format : sur la fiche (galerie) et sur la carte de collection.
import type { Product } from './products';
import { GALERIE_PAR_COULEUR } from './vignettes';

/**
 * Indices des photos à montrer pour un format.
 * - Fiche par coloris (GALERIE_PAR_COULEUR) : les photos de ce format, et celles-là seulement.
 *   Un format sans photo renvoie une liste vide : il n'est pas proposé à la vente.
 * - Sans format choisi : les photos du premier format.
 * - Autres fiches : toutes les photos.
 */
export function indicesGalerie(produit: Product, coloris: string | undefined): number[] {
  const indices = produit.images.map((_, i) => i);
  const couleurs = produit.imageColor;
  if (!GALERIE_PAR_COULEUR.has(produit.id) || !couleurs) return indices;

  const photosDe = (label: string) => indices.filter((i) => couleurs[i] === label);
  if (coloris) return photosDe(coloris);
  const premier = produit.sizes?.[0]?.label;
  return premier ? photosDe(premier) : indices;
}

/**
 * Formats proposés à la vente. Sur une fiche par coloris, un format n'est proposé
 * que s'il a au moins une photo : il apparaît dès que ses photos sont ajoutées.
 */
export function formatsDisponibles(produit: Product): NonNullable<Product['sizes']> {
  const formats = produit.sizes ?? [];
  if (!GALERIE_PAR_COULEUR.has(produit.id) || !produit.imageColor) return formats;
  return formats.filter((s) => indicesGalerie(produit, s.label).length > 0);
}
