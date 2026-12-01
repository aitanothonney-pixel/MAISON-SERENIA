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

  it('lustre à globes : pas de vignettes par option, la carte garde les photos du produit', () => {
    expect(cardOptionsOf(byId(134))).toBeNull();
  });

  it('chaque option a une photo', () => {
    for (const p of products) {
      for (const o of cardOptionsOf(p) ?? []) {
        expect(o.image, `${p.name} · ${o.label}`).toBeTruthy();
      }
    }
  });
});
