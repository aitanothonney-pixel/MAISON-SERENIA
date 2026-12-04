import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';
import { cardOptionsOf } from '../lib/card-options';

const byId = (id: number) => products.find((p) => p.id === id)!;

describe('cardOptionsOf — options visibles sur les cartes de collection', () => {
  it('lampe : une option par nombre de lumières', () => {
    expect(cardOptionsOf(byId(129))?.map((o) => o.label)).toEqual([
      '1 lumière',
      '2 lumières',
      '3 lumières',
      '4 lumières',
    ]);
  });

  it('chaque option mène à sa fiche, avec son format', () => {
    const opts = cardOptionsOf(byId(129));
    expect(opts?.[1].href).toBe(`/products/129?format=${encodeURIComponent('2 lumières')}`);
  });

  it('lustre vitrail : les 24 coloris sont listés', () => {
    expect(cardOptionsOf(byId(131))?.length).toBe(24);
  });

  it('Bubble : une carte par coloris, sans liste d\'options', () => {
    expect(cardOptionsOf(byId(22))).toBeNull();
  });

  it('lustre à globes : une pastille par format, et sa photo quand le format en a une', () => {
    const options = cardOptionsOf(byId(134));
    expect(options?.length).toBe(9);
    expect(options?.[0].label).toBe('Transparent');
    expect(options?.filter((o) => o.image).map((o) => o.label)).toEqual([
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
    expect(options?.filter((o) => o.swatch).length).toBe(9);
  });

  it('chaque option a une photo, sauf sur les fiches sans photo par défaut', () => {
    for (const p of products) {
      if (p.optionPhotos === false) continue;
      for (const o of cardOptionsOf(p) ?? []) {
        expect(o.image, `${p.name} · ${o.label}`).toBeTruthy();
      }
    }
  });
});
