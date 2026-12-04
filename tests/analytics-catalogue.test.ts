// Garde-fou du suivi « ajout au panier » : chaque produit et chaque format du catalogue
// doit produire un événement accepté par le serveur. Un événement rejeté disparaît sans bruit,
// ce test évite donc qu'un produit mal formé passe inaperçu.
import { describe, it, expect } from 'vitest';
import { products } from '../lib/products';
import { evenementValide } from '../lib/analytics/evenements';

describe('ajout au panier : tout le catalogue', () => {
  it('chaque produit et chaque format produit un événement valide', async () => {
    const g = globalThis as unknown as { window?: unknown };
    g.window ??= {};
    const { lignesPanierSuivies } = await import('../lib/analytics');

    const echecs: string[] = [];
    for (const p of products) {
      const formats: (string | undefined)[] = p.sizes?.length ? p.sizes.map((s) => s.label) : [undefined];
      for (const taille of formats) {
        const [l] = lignesPanierSuivies([{ id: p.id, qty: 1, size: taille }]);
        if (!l) {
          echecs.push(`#${p.id} ${taille ?? ''} : produit absent du suivi`);
          continue;
        }
        const evt = evenementValide(
          {
            name: 'add_to_cart',
            visitor_id: 'abcdefghijklmnop',
            ts: Date.now(),
            product_id: l.p,
            product_name: l.n,
            category: p.category,
            variant: l.v,
            unit_price: l.u,
            quantity: l.q,
          },
          Date.now(),
        );
        if (!evt) echecs.push(`#${p.id} ${taille ?? ''} : rejeté (id ${l.p}, prix ${l.u}, quantité ${l.q})`);
      }
    }
    expect(echecs).toEqual([]);
  });
});
