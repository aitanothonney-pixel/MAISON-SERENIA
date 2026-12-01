import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';

// Fiches dont la galerie suit l'option affichée : chaque photo doit indiquer son option
const FICHES_PAR_OPTION = [129];

describe('galerie par option — la fiche ne montre que les photos de l\'option affichée', () => {
  for (const id of FICHES_PAR_OPTION) {
    it(`fiche ${id} : une option par photo, et chaque option a au moins une photo`, () => {
      const p = products.find((x) => x.id === id)!;
      expect(p.imageColor?.length).toBe(p.images.length);
      for (const s of p.sizes ?? []) {
        expect(p.imageColor).toContain(s.label);
      }
    });
  }
});

describe('lustre à globes — la galerie montre les 3 visuels de la fiche, quel que soit le choix', () => {
  it('studio, ambiance et schéma coté, sans photo par option', () => {
    const p = products.find((x) => x.id === 134)!;
    expect(p.images).toHaveLength(3);
    expect(p.optionPhotos).toBe(false);
  });
});
