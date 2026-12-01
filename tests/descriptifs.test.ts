import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';
import { sansDescriptif, descriptionCourte } from '../lib/descriptifs';

const byId = (id: number) => products.find((p) => p.id === id)!;
const LUMIERES = [129, 130, 131, 134];

describe('luminaires sans descriptif : les photos et schémas font foi', () => {
  it('seuls les 4 luminaires sont concernés', () => {
    for (const id of LUMIERES) expect(sansDescriptif(byId(id)), String(id)).toBe(true);
    expect(sansDescriptif(byId(133))).toBe(false);
  });

  it('la description courte ne reprend aucune caractéristique (cotes, ampoule, câble)', () => {
    for (const id of LUMIERES) {
      const texte = descriptionCourte(byId(id));
      expect(texte.startsWith(byId(id).name)).toBe(true);
      expect(texte, byId(id).name).not.toMatch(/\d/);
      expect(texte, byId(id).name).not.toMatch(/E27|E14|cm/);
    }
  });

  it('les autres produits gardent leur description', () => {
    expect(descriptionCourte(byId(133))).toBe(byId(133).description);
  });
});

describe('conseiller « Mon intérieur » : un luminaire sans descriptif ne donne aucune cote', () => {
  it('ses recommandations ne reprennent ni dimensions ni vérification d’encombrement', async () => {
    const { matchProducts } = await import('../lib/interieur-matching');
    const resultat = matchProducts({
      room: 'decoration',
      decoType: 'luminaires',
      dims: { maxWidth: 40, maxDepth: 40 },
    });
    const lumieres = resultat.recos.filter((r) => LUMIERES.includes(r.id));
    expect(lumieres.length, 'au moins un luminaire recommandé').toBeGreaterThan(0);
    for (const r of lumieres) {
      expect(r.dimensions, r.name).toBe('voir les photos');
      expect(r.dimensionVerdict, r.name).toBe('unknown');
      expect(JSON.stringify(r), r.name).not.toMatch(/\bcm\b|E27|E14/);
    }
  });
});
