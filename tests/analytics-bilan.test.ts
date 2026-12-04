import { describe, it, expect } from 'vitest';
import { construireAbandons, construireBilan, construireResume, construireSerie, type LigneSerie } from '../lib/analytics/bilan';
import { parserPeriode } from '../lib/analytics/periodes';

const periodeJuin = () => {
  const p = parserPeriode(new URLSearchParams('du=2026-06-10&au=2026-06-12'), new Date('2026-12-04T10:00:00Z'));
  if ('erreur' in p) throw new Error(p.erreur);
  return p;
};

describe('série complète', () => {
  it('chaque jour de la période apparaît, y compris ceux sans activité', () => {
    const serie = construireSerie(periodeJuin(), [
      {
        bucket_start: '2026-06-09T22:00:00Z', visitors: '2', page_views: 3, add_to_cart: 1,
        abandoned_carts: 0, checkouts_started: 1, orders: 1, revenue_chf: '279.99',
      },
    ]);
    expect(serie).toHaveLength(3);
    expect(serie[0]).toMatchObject({ visiteurs: 2, pagesVues: 3, commandes: 1, montantChf: 279.99 });
    expect(serie[1]).toMatchObject({ visiteurs: 0, commandes: 0, montantChf: 0 });
    expect(serie[2]).toMatchObject({ visiteurs: 0 });
  });
});

describe('résumé', () => {
  it('additionne la série et reprend visiteurs, acheteurs et taux de la conversion', () => {
    const serie: LigneSerie[] = [
      { debut: 'a', libelle: 'a', visiteurs: 2, pagesVues: 3, ajoutsPanier: 3, paniersAbandonnes: 1, paiementsCommences: 1, commandes: 1, montantChf: 279.99 },
      { debut: 'b', libelle: 'b', visiteurs: 1, pagesVues: 1, ajoutsPanier: 0, paniersAbandonnes: 0, paiementsCommences: 0, commandes: 0, montantChf: 0 },
    ];
    expect(construireResume(serie, { visitors: 3, buyers: 1, conversion_pct: '33.33' })).toEqual({
      visiteurs: 3, acheteurs: 1, tauxConversion: 33.33, pagesVues: 4, ajoutsPanier: 3,
      paniersAbandonnes: 1, paiementsCommences: 1, commandes: 1, montantChf: 279.99,
    });
  });

  it('sans conversion calculable : taux vide, pas d’erreur', () => {
    expect(construireResume([], { visitors: 0, buyers: 0, conversion_pct: null }).tauxConversion).toBeNull();
  });
});

describe('paniers abandonnés', () => {
  it('détaille les articles, sans identifiant visiteur', () => {
    const [a] = construireAbandons([
      {
        last_action_at: '2026-06-10T11:31:00Z', item_count: 3, value_chf: '708.98',
        cart: [{ p: 129, n: 'Lampe suspendue', v: '1 lumière', q: 2, u: 279.99 }],
      },
    ]);
    expect(a).toEqual({
      derniereAction: '2026-06-10T11:31:00.000Z',
      nombreArticles: 3,
      valeurChf: 708.98,
      articles: [{ nom: 'Lampe suspendue', variante: '1 lumière', quantite: 2, prixUnitaireChf: 279.99 }],
    });
    expect(Object.keys(a)).not.toContain('visitor_id');
  });
});

describe('bilan complet', () => {
  it('pagination : page suivante seulement si la page est pleine ; notes présentes', () => {
    const base = {
      periode: periodeJuin(),
      genere: new Date('2026-12-04T10:00:00Z'),
      serie: [],
      conversion: [],
      produits: [],
      abandons: [],
      page: { ajouts: 1, abandons: 1 },
      taille: 2,
    };
    const ajout = {
      occurred_at: '2026-06-10T09:30:00Z', product_id: 129, product_name: 'Lampe', variant: null,
      quantity: 1, unit_price_chf: 279.99, value_chf: 279.99,
    };
    expect(construireBilan({ ...base, ajouts: [ajout, ajout] }).ajouts.aSuivante).toBe(true);
    expect(construireBilan({ ...base, ajouts: [ajout] }).ajouts.aSuivante).toBe(false);
    expect(construireBilan({ ...base, ajouts: [] }).notes.length).toBeGreaterThan(0);
  });
});
