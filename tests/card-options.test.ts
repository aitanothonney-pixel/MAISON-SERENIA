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

  it('lustre vitrail : les 24 coloris sont listés', () => {
    expect(cardOptionsOf(byId(131))?.length).toBe(24);
  });

  it('Bubble : une carte par coloris, sans liste d\'options', () => {
    expect(cardOptionsOf(byId(22))).toBeNull();
  });

  it('lustre à globes : une pastille par format, sans vignette photo', () => {
    const options = cardOptionsOf(byId(134));
    expect(options?.length).toBe(16);
    expect(options?.[0].label).toBe('Transparent');
    expect(options?.some((o) => o.image)).toBe(false);
    // « Combinaison » mêle les coloris : pas de pastille unique
    expect(options?.filter((o) => o.swatch).length).toBe(15);
  });

  it('chaque option a une photo, sauf sur les fiches sans photo par option', () => {
    for (const p of products) {
      if (p.optionPhotos === false) continue;
      for (const o of cardOptionsOf(p) ?? []) {
        expect(o.image, `${p.name} · ${o.label}`).toBeTruthy();
      }
    }
  });
});
