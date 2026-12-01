// Options affichées sur les cartes de collection : pour chaque produit, la liste de ses tailles
// ou de ses coloris, avec la photo (ou la pastille), le prix et la fiche de chaque option.
import { products, getVariantGroup, getVariantGroupKey, NON_COLLAPSING_GROUPS, type Product } from './products';
import { swatchColors } from './swatches';
import { indicesGalerie, formatsDisponibles } from './galerie';

export type CardOption = {
  key: string;
  label: string;
  price: number;
  /** Photo de l'option : sa première photo de fiche. Absente si le format n'a pas de photo : la carte montre une pastille. */
  image?: string;
  /** Une couleur (pastille pleine) ou deux (pastille coupée en deux). */
  swatch?: string | [string, string];
  /** Fiche ouverte au clic : celle du produit avec le format choisi, ou celle du coloris (variante). */
  href: string;
};

// Couleurs des lustres rétro : elles ne sont pas stockées avec leurs tailles.
const SWATCH_BY_LABEL: Record<string, [string, string]> = {
  'Beige + Blanc': ['#E9DCC7', '#F6F2EB'],
  'Rose + Blanc': ['#E3B5AE', '#F6F2EB'],
  'Bordeaux + Blanc': ['#6B1F2A', '#F6F2EB'],
  'Vert foncé + Blanc': ['#2F4A38', '#F6F2EB'],
  'Beige + Vert thé': ['#E9DCC7', '#B9C9A0'],
  'Rose + Vert thé': ['#E3B5AE', '#B9C9A0'],
  'Bordeaux + Vert thé': ['#6B1F2A', '#B9C9A0'],
  'Jaune + Orange': ['#E6C24A', '#E07A3F'],
  'Bordeaux + Orange': ['#6B1F2A', '#E07A3F'],
  'Vert foncé + Orange': ['#2F4A38', '#E07A3F'],
  'Vert foncé + Vert thé': ['#2F4A38', '#B9C9A0'],
  'Beige + Vert': ['#E9DCC7', '#468C2F'],
  'Vert foncé + Vert': ['#2F4A38', '#468C2F'],
  'Jaune + Vert': ['#E6C24A', '#468C2F'],
};

// Première photo d'un format de la fiche, quand il en a une
function photoDuFormat(product: Product, label: string): string | undefined {
  const [premiere] = indicesGalerie(product, label);
  return premiere === undefined ? undefined : product.images[premiere];
}

// Fiche du produit, sur le format choisi (lue par la fiche au chargement)
function ficheDuFormat(product: Product, label: string): string {
  return `/products/${product.id}?format=${encodeURIComponent(label)}`;
}

/**
 * Options à montrer sur la carte d'un produit, ou null si la carte n'en a pas.
 * - Tailles / coloris de la fiche avec photo (lampe 1 à 4 lumières, lustre vitrail 24 coloris…).
 * - Fiche sans photo par défaut sur la carte (lustre à globes) : photo du format s'il en a une, sinon pastille.
 * - Coloris regroupés en une seule carte dans les listes (tables, luminaires à couleurs multiples).
 * Les Bubble gardent une carte par coloris : pas de liste.
 */
export function cardOptionsOf(product: Product): CardOption[] | null {
  if (product.name.includes('Bubble')) return null;

  if (product.optionPhotos === false) {
    const formats = formatsDisponibles(product);
    if (formats.length < 2) return null;
    return formats.map((s, i) => ({
      key: `${product.id}-${i}`,
      label: s.label,
      price: s.price,
      image: photoDuFormat(product, s.label),
      swatch: s.swatch ?? swatchColors(s.label) ?? undefined,
      href: ficheDuFormat(product, s.label),
    }));
  }

  if (product.sizes && product.sizes.length > 1) {
    return product.sizes.map((s, i) => ({
      key: `${product.id}-${i}`,
      label: s.label,
      price: s.price,
      image: s.image ?? product.images[0],
      swatch: s.swatch ?? SWATCH_BY_LABEL[s.label],
      href: ficheDuFormat(product, s.label),
    }));
  }

  const key = getVariantGroupKey(product.id);
  const group = getVariantGroup(product.id);
  if (key && group && group.length > 1 && !NON_COLLAPSING_GROUPS.has(key)) {
    return group.map((v) => {
      const member = products.find((p) => p.id === v.productId);
      return {
        key: String(v.productId),
        label: v.color,
        price: member?.price ?? product.price,
        image: member?.images[0] ?? product.images[0],
        swatch: v.colorHex,
        href: `/products/${v.productId}`,
      };
    });
  }

  return null;
}
