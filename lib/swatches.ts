// Pastille de couleur d'une option, devinée à partir de son libellé (« Amber · 3 têtes », « Beige + Vert thé »…).
// Partagée par la fiche produit et les cartes de collection.

// Couleur (hex) devinée à partir d'un mot de couleur français ou anglais
const COLOR_HEX: [string, string][] = [
  ['vert foncé', '#3a5a40'], ['vert thé', '#b7c4a0'], ['vert', '#6a8f5f'],
  ['bordeaux', '#6b1f2a'], ['rouge', '#b3222f'], ['rose', '#e8a9b6'],
  ['beige', '#d8c8a8'], ['blanc', '#F6F2EB'], ['jaune', '#e6c24a'],
  ['orange', '#d97b34'], ['noir', '#34322F'], ['gris', '#9e9e9e'], ['brun', '#6b4a30'],
  // Couleurs en anglais (libellés de certains produits)
  ['brown', '#6b4a30'], ['pink', '#e8a9b6'], ['white', '#F6F2EB'], ['green', '#6a8f5f'],
  ['amber', '#d9a15a'], ['smoky', '#6e6e6e'], ['smoke', '#6e6e6e'], ['transparent', '#dfe6ea'],
];

function hexForWord(word: string): string | null {
  const w = word.trim().toLowerCase();
  for (const [name, hex] of COLOR_HEX) if (w.includes(name)) return hex;
  return null;
}

// Deux hex à partir d'un libellé « X + Y » (pour une pastille bi-ton)
export function swatchColors(label: string): [string, string] | null {
  const parts = label.split('+').map((p) => p.trim());
  if (parts.length < 2) {
    const single = hexForWord(label);
    return single ? [single, single] : null;
  }
  const a = hexForWord(parts[0]);
  const b = hexForWord(parts[1]);
  if (!a && !b) return null;
  return [a ?? b!, b ?? a!];
}
