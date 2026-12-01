import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';
import { indicesGalerie } from '../lib/galerie';

const byId = (id: number) => products.find((p) => p.id === id)!;

describe('lampe suspendue 129 — chaque nombre de lumières affiche ses trois photos', () => {
  const p = byId(129);

  it('une étiquette par photo', () => {
    expect(p.imageColor?.length).toBe(p.images.length);
  });

  it('1, 2, 3 et 4 lumières : trois photos chacune', () => {
    expect(indicesGalerie(p, '1 lumière')).toEqual([0, 1, 2]);
    expect(indicesGalerie(p, '2 lumières')).toEqual([3, 4, 5]);
    expect(indicesGalerie(p, '3 lumières')).toEqual([6, 7, 8]);
    expect(indicesGalerie(p, '4 lumières')).toEqual([9, 10, 11]);
  });
});

describe('lustre en verre rétro 130 — chaque coloris affiche ses trois photos', () => {
  const p = byId(130);

  it('une étiquette par photo', () => {
    expect(p.imageColor?.length).toBe(p.images.length);
  });

  it('chaque coloris a trois photos', () => {
    for (const s of p.sizes ?? []) {
      expect(indicesGalerie(p, s.label), s.label).toHaveLength(3);
    }
  });
});

describe('lustre à globes 134 — chaque format affiche ses propres photos', () => {
  const p = byId(134);

  it('une étiquette par photo', () => {
    expect(p.imageColor?.length).toBe(p.images.length);
  });

  it('les modèles avec photos affichent les leurs', () => {
    expect(indicesGalerie(p, 'Transparent')).toEqual([0, 1, 2]);
    expect(indicesGalerie(p, 'Smoky gray')).toEqual([3, 4, 5]);
    expect(indicesGalerie(p, 'Amber')).toEqual([6, 7, 8]);
    expect(indicesGalerie(p, 'Amber · 3 têtes')).toEqual([9, 10, 11]);
    expect(indicesGalerie(p, 'Smoke gray · 3 têtes')).toEqual([12, 13, 14]);
    // Transparent · 3 têtes : studio, ambiance, puis l'infographie « Amber – 3 heads » fournie avec eux (à remplacer)
    expect(indicesGalerie(p, 'Transparent · 3 têtes')).toEqual([15, 16, 17]);
    // Amber · Barre 3 (Long) : studio, ambiance et infographie « Amber – Long (3 heads) »
    expect(indicesGalerie(p, 'Amber · Barre 3 (Long)')).toEqual([18, 19, 20]);
  });

  it('un format sans photo n\'affiche la photo d\'aucun autre modèle', () => {
    for (const label of ['Amber · 5 têtes', 'Smoke gray · 5 têtes', 'Transparent · Barre 3 (Long)', 'Combinaison']) {
      expect(indicesGalerie(p, label), label).toEqual([]);
    }
  });
});
