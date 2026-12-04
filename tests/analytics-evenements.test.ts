import { describe, it, expect } from 'vitest';
import {
  cheminValide,
  evenementValide,
  identifiantVisiteurValide,
  lotValide,
  ligneAchat,
  panierDepuisGa,
  MAX_EVENEMENTS_PAR_LOT,
} from '../lib/analytics/evenements';

const V = 'visiteur-ABCDEF1234567890';
const MAINTENANT = Date.parse('2026-12-04T10:00:00Z');

describe('identifiant visiteur', () => {
  it('accepte un identifiant aléatoire bien formé', () => {
    expect(identifiantVisiteurValide(V)).toBe(V);
  });

  it('refuse un identifiant trop court, mal formé ou absent', () => {
    expect(identifiantVisiteurValide('court')).toBeNull();
    expect(identifiantVisiteurValide('<script>alert(1)</script>')).toBeNull();
    expect(identifiantVisiteurValide(undefined)).toBeNull();
  });
});

describe('chemin de page', () => {
  it('accepte un chemin simple, sans requête', () => {
    expect(cheminValide('/produits/129')).toBe('/produits/129');
    expect(cheminValide('/')).toBe('/');
  });

  it('refuse les chemins avec requête, ancre, parcours relatif ou URL absolue', () => {
    expect(cheminValide('/produits?x=1')).toBeNull();
    expect(cheminValide('/a#b')).toBeNull();
    expect(cheminValide('/../secret')).toBeNull();
    expect(cheminValide('https://evil.example/')).toBeNull();
  });
});

describe('événement envoyé par le navigateur', () => {
  it('page_view : garde le chemin et l’heure du navigateur', () => {
    const l = evenementValide({ name: 'page_view', visitor_id: V, path: '/faq', ts: MAINTENANT }, MAINTENANT);
    expect(l).toMatchObject({ name: 'page_view', visitor_id: V, path: '/faq', occurred_at: '2026-12-04T10:00:00.000Z' });
  });

  it('add_to_cart : calcule la valeur et nettoie le nom du produit', () => {
    const l = evenementValide(
      {
        name: 'add_to_cart', visitor_id: V, product_id: 129, product_name: 'Lampe\u0007 suspendue\n',
        category: 'Décorations', variant: '1 lumière', unit_price: 279.991, quantity: 2,
      },
      MAINTENANT,
    );
    expect(l).toMatchObject({
      product_id: 129, product_name: 'Lampe suspendue', unit_price_chf: 279.99, quantity: 2, value_chf: 559.98,
    });
  });

  it('refuse une quantité hors plage, un prix négatif ou un produit absent', () => {
    expect(evenementValide({ name: 'add_to_cart', visitor_id: V, product_id: 129, unit_price: 10, quantity: 0 }, MAINTENANT)).toBeNull();
    expect(evenementValide({ name: 'add_to_cart', visitor_id: V, product_id: 129, unit_price: -1, quantity: 1 }, MAINTENANT)).toBeNull();
    expect(evenementValide({ name: 'add_to_cart', visitor_id: V, unit_price: 10, quantity: 1 }, MAINTENANT)).toBeNull();
  });

  it('refuse un nom inconnu, y compris un achat envoyé depuis le navigateur', () => {
    expect(evenementValide({ name: 'purchase', visitor_id: V, path: '/' }, MAINTENANT)).toBeNull();
    expect(evenementValide({ name: 'drop_table', visitor_id: V, path: '/' }, MAINTENANT)).toBeNull();
  });

  it('remplace un horodatage implausible (trop ancien ou dans le futur) par l’heure du serveur', () => {
    const ancien = evenementValide({ name: 'page_view', visitor_id: V, path: '/', ts: MAINTENANT - 400 * 86_400_000 }, MAINTENANT);
    const futur = evenementValide({ name: 'page_view', visitor_id: V, path: '/', ts: MAINTENANT + 3_600_000 }, MAINTENANT);
    expect(ancien?.occurred_at).toBe('2026-12-04T10:00:00.000Z');
    expect(futur?.occurred_at).toBe('2026-12-04T10:00:00.000Z');
  });

  it('cart_snapshot : un panier vide est accepté (panier vidé), la valeur vient des lignes', () => {
    expect(evenementValide({ name: 'cart_snapshot', visitor_id: V, cart: [] }, MAINTENANT)).toMatchObject({ cart: [], value_chf: 0 });
    const plein = evenementValide(
      { name: 'cart_snapshot', visitor_id: V, cart: [{ p: 129, n: 'Lampe', v: '1 lumière', q: 2, u: 279.99 }] },
      MAINTENANT,
    );
    expect(plein).toMatchObject({ value_chf: 559.98 });
  });

  it('refuse un panier de plus de 30 lignes ou contenant une ligne invalide', () => {
    const trop = Array.from({ length: 31 }, () => ({ p: 1, n: 'x', v: null, q: 1, u: 1 }));
    expect(evenementValide({ name: 'cart_snapshot', visitor_id: V, cart: trop }, MAINTENANT)).toBeNull();
    expect(evenementValide({ name: 'cart_snapshot', visitor_id: V, cart: [{ p: 1, n: 'x', q: 0, u: 1 }] }, MAINTENANT)).toBeNull();
  });
});

describe('lot d’événements', () => {
  it('refuse un corps qui n’est pas { evenements: [...] } ou un lot trop long', () => {
    expect(lotValide(null, MAINTENANT)).toBeNull();
    expect(lotValide({ evenements: 'x' }, MAINTENANT)).toBeNull();
    const trop = Array.from({ length: MAX_EVENEMENTS_PAR_LOT + 1 }, () => ({ name: 'page_view', visitor_id: V, path: '/' }));
    expect(lotValide({ evenements: trop }, MAINTENANT)).toBeNull();
  });

  it('écarte les événements invalides et garde les autres', () => {
    const lot = lotValide(
      { evenements: [{ name: 'page_view', visitor_id: V, path: '/' }, { name: 'hack' }, { name: 'page_view', visitor_id: 'x', path: '/' }] },
      MAINTENANT,
    );
    expect(lot).toHaveLength(1);
  });
});

describe('achat confirmé (webhook Stripe)', () => {
  const session = {
    id: 'cs_test_abc123',
    payment_status: 'paid',
    amount_total: 39899,
    metadata: {
      ms_visiteur: V,
      ga_items: JSON.stringify([
        { i: 129, v: '1 lumière', q: 1, p: 27999 },
        { i: 134, v: '', q: 1, p: 11900 },
      ]),
    },
  };

  it('enregistre le montant, les articles et le visiteur, dédoublonnés par session', () => {
    const l = ligneAchat(session, MAINTENANT);
    expect(l).toMatchObject({
      name: 'purchase', visitor_id: V, value_chf: 398.99, order_ref: 'cs_test_abc123', dedupe_key: 'purchase:cs_test_abc123',
    });
    expect(l?.cart).toEqual([
      { p: 129, n: expect.any(String), v: '1 lumière', q: 1, u: 279.99 },
      { p: 134, n: expect.any(String), v: null, q: 1, u: 119 },
    ]);
  });

  it('n’enregistre pas un paiement non confirmé', () => {
    expect(ligneAchat({ ...session, payment_status: 'unpaid' }, MAINTENANT)).toBeNull();
  });

  it('sans consentement au moment du paiement : achat compté, sans visiteur ni articles détaillés', () => {
    const l = ligneAchat({ id: 'cs_test_sans', payment_status: 'paid', amount_total: 10000, metadata: {} }, MAINTENANT);
    expect(l).toMatchObject({ visitor_id: null, cart: null, value_chf: 100 });
  });

  it('refuse un identifiant de session inattendu', () => {
    expect(ligneAchat({ ...session, id: "cs_test'; drop table x" }, MAINTENANT)).toBeNull();
  });

  it('panierDepuisGa ignore le JSON invalide et les lignes incomplètes', () => {
    expect(panierDepuisGa('{pas du json')).toBeNull();
    expect(panierDepuisGa(JSON.stringify([{ i: 'x' }, { i: 129, q: 1, p: 100 }]))?.length).toBe(1);
  });
});
