// Photos montrées pour un format : sur la fiche (galerie) et sur la carte de collection.
import type { Product } from './products';
import { GALERIE_PAR_COULEUR } from './vignettes';

// Photos communes à tous les coloris d'une fiche (ex. schéma des dimensions), par identifiant de fiche.
// Indices dans `images` : elles suivent les photos du coloris choisi, sans compter comme une photo de coloris.
const PHOTOS_COMMUNES: Partial<Record<number, number[]>> = {
  131: [5],
};

// Photos propres à un format (celles de son coloris), suivies des photos communes de la fiche.
// Liste vide si le format n'a aucune photo propre : les photos communes ne le rendent pas disponible.
function photosDuFormat(produit: Product, label: string): number[] {
  const couleurs = produit.imageColor ?? [];
  const propres = produit.images.map((_, i) => i).filter((i) => couleurs[i] === label);
  if (propres.length === 0) return [];
  return [...propres, ...(PHOTOS_COMMUNES[produit.id] ?? [])];
}

/**
 * Indices des photos à montrer pour un format.
 * - Fiche par coloris (GALERIE_PAR_COULEUR) : les photos de ce format, et celles-là seulement,
 *   suivies des photos communes de la fiche. Un format sans photo renvoie une liste vide : il n'est pas proposé à la vente.
 * - Sans format choisi : les photos du premier format.
 * - Autres fiches : toutes les photos.
 */
export function indicesGalerie(produit: Product, coloris: string | undefined): number[] {
  const indices = produit.images.map((_, i) => i);
  if (!GALERIE_PAR_COULEUR.has(produit.id) || !produit.imageColor) return indices;

  if (coloris) return photosDuFormat(produit, coloris);
  const premier = produit.sizes?.[0]?.label;
  return premier ? photosDuFormat(produit, premier) : indices;
}

/**
 * Formats proposés à la vente. Sur une fiche par coloris, un format n'est proposé
 * que s'il a au moins une photo propre : il apparaît dès que ses photos sont ajoutées.
 */
export function formatsDisponibles(produit: Product): NonNullable<Product['sizes']> {
  const formats = produit.sizes ?? [];
  if (!GALERIE_PAR_COULEUR.has(produit.id) || !produit.imageColor) return formats;
  return formats.filter((s) => photosDuFormat(produit, s.label).length > 0);
}
