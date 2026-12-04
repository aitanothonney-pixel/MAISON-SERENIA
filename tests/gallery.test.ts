import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';
import { indicesGalerie, formatsDisponibles } from '../lib/galerie';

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

describe('formats proposés à la vente', () => {
  it('lustre à globes : seulement les formats qui ont des photos', () => {
    expect(formatsDisponibles(byId(134)).map((s) => s.label)).toEqual([
      'Transparent',
      'Smoky gray',
      'Amber',
      'Amber · 3 têtes',
      'Smoke gray · 3 têtes',
      'Transparent · 3 têtes',
      'Amber · Barre 3 (Long)',
      'Smoke gray · Barre 3 (Long)',
      'Transparent · Barre 3 (Long)',
    ]);
  });

  it('lampe 129 et lustre rétro 130 : tous les formats sont proposés', () => {
    expect(formatsDisponibles(byId(129))).toHaveLength(4);
    expect(formatsDisponibles(byId(130))).toHaveLength(14);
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
    // Smoke gray · Barre 3 (Long) : studio, ambiance et infographie « Smoke gray – long »
    expect(indicesGalerie(p, 'Smoke gray · Barre 3 (Long)')).toEqual([21, 22, 23]);
    // Transparent · Barre 3 (Long) : studio, ambiance et infographie « Transparent – Long »
    expect(indicesGalerie(p, 'Transparent · Barre 3 (Long)')).toEqual([24, 25, 26]);
  });

  it('un format sans photo n\'affiche la photo d\'aucun autre modèle', () => {
    for (const label of ['Amber · 5 têtes', 'Smoke gray · 5 têtes', 'Combinaison']) {
      expect(indicesGalerie(p, label), label).toEqual([]);
    }
  });
});

describe('lustre vitrail 131 — chaque coloris affiche sa photo, sans les photos d\'ambiance', () => {
  const p = byId(131);

  it('une étiquette par photo', () => {
    expect(p.imageColor?.length).toBe(p.images.length);
  });

  it('chaque coloris affiche sa propre photo, puis le schéma commun', () => {
    for (const s of p.sizes ?? []) {
      expect(indicesGalerie(p, s.label), s.label).toEqual([p.images.indexOf(s.image!), 5]);
    }
  });

  it('les photos d\'ambiance (2 à 5) ne sont montrées dans aucun coloris', () => {
    for (const s of p.sizes ?? []) {
      expect(indicesGalerie(p, s.label).some((i) => [1, 2, 3, 4].includes(i)), s.label).toBe(false);
    }
  });

  it('le premier coloris est affiché par défaut, avec le schéma', () => {
    expect(indicesGalerie(p, undefined)).toEqual([0, 5]);
  });

  it('chaque coloris est proposé à la vente', () => {
    expect(formatsDisponibles(p)).toHaveLength(p.sizes?.length ?? 0);
  });

  it('un coloris sans photo n\'affiche pas le schéma seul', () => {
    expect(indicesGalerie(p, 'Rouge')).toEqual([]);
  });
});
