import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';
import { indicesGalerie } from '../lib/galerie';

const byId = (id: number) => products.find((p) => p.id === id)!;

describe('galerie par option — la fiche ne montre que les photos de l\'option affichée', () => {
  it('lampe 129 : une option par photo, et chaque option a au moins une photo', () => {
    const p = byId(129);
    expect(p.imageColor?.length).toBe(p.images.length);
    for (const s of p.sizes ?? []) {
      expect(p.imageColor).toContain(s.label);
    }
    expect(indicesGalerie(p, '1 lumière')).toEqual([0, 1]);
  });
});

describe('lustre à globes (134) — chaque format affiche ses propres photos', () => {
  const p = byId(134);

  it('chaque photo porte le format qu\'elle montre', () => {
    expect(p.imageColor?.length).toBe(p.images.length);
  });

  it('les formats avec photos affichent exactement leurs photos', () => {
    expect(indicesGalerie(p, 'Transparent')).toEqual([0, 1]);
    expect(indicesGalerie(p, 'Smoky gray')).toEqual([2, 3]);
    expect(indicesGalerie(p, 'Amber')).toEqual([4, 5]);
    expect(indicesGalerie(p, 'Amber · 3 têtes')).toEqual([6, 7, 8]);
    expect(indicesGalerie(p, 'Smoke gray · 3 têtes')).toEqual([9, 10, 11]);
  });

  it('un format sans photo affiche celles de son coloris, sinon celles du premier format', () => {
    expect(indicesGalerie(p, 'Amber · 5 têtes')).toEqual([4, 5]);
    expect(indicesGalerie(p, 'Smoke gray · 5 têtes')).toEqual([2, 3]);
    expect(indicesGalerie(p, 'Transparent · 3 têtes')).toEqual([0, 1]);
    expect(indicesGalerie(p, 'Combinaison')).toEqual([0, 1]);
  });

  it('tous les formats ont au moins une photo', () => {
    for (const s of p.sizes ?? []) {
      expect(indicesGalerie(p, s.label).length, s.label).toBeGreaterThan(0);
    }
  });
});
