// Devise de paiement : euros hors Suisse, CHF en Suisse. Le montant facturé doit être
// celui affiché (même calcul), et les statistiques restent en CHF.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { devisePour, montantDans, centimesDevise, versChf, CHF_TO_EUR } from '../lib/devise';
import { ligneAchat } from '../lib/analytics/evenements';

describe('devise du visiteur (même règle que l’affichage)', () => {
  it('cookie CHF : Suisse', () => {
    expect(devisePour('mss-currency=CHF')).toBe('CHF');
  });

  it('cookie EUR : hors Suisse', () => {
    expect(devisePour('mss-currency=EUR')).toBe('EUR');
  });

  it('sans cookie, ou valeur inconnue : EUR, comme l’affichage', () => {
    expect(devisePour(null)).toBe('EUR');
    expect(devisePour('autre=1')).toBe('EUR');
    expect(devisePour('mss-currency=USD')).toBe('EUR');
  });

  it('le cookie est trouvé parmi d’autres cookies', () => {
    expect(devisePour('session=abc; mss-currency=CHF; panier=1')).toBe('CHF');
  });
});

describe('montant facturé = montant affiché', () => {
  it('taux fixe : 1 CHF = 1,05 €', () => {
    expect(CHF_TO_EUR).toBe(1.05);
  });

  it('canapé Bubble blanc : 2 169,99 CHF affichés 2 278,49 €, soit 227849 centimes', () => {
    expect(montantDans(2169.99, 'EUR')).toBe(2278.49);
    expect(centimesDevise(2169.99, 'EUR')).toBe(227849);
  });

  it('vase : 26,99 CHF affichés 28,34 €', () => {
    expect(montantDans(26.99, 'EUR')).toBe(28.34);
    expect(centimesDevise(26.99, 'EUR')).toBe(2834);
  });

  it('frais de livraison : 4,90 CHF affichés 5,15 €', () => {
    expect(centimesDevise(4.9, 'EUR')).toBe(515);
  });

  it('Suisse : centimes en CHF, inchangés', () => {
    expect(centimesDevise(26.99, 'CHF')).toBe(2699);
    expect(centimesDevise(2169.99, 'CHF')).toBe(216999);
  });
});

describe('statistiques : tout reste en CHF', () => {
  it('un montant en euros est ramené en CHF', () => {
    expect(versChf(105, 'EUR')).toBeCloseTo(100, 6);
    expect(versChf(105, 'eur')).toBeCloseTo(100, 6);
  });

  it('un montant en CHF ne change pas', () => {
    expect(versChf(100, 'chf')).toBe(100);
    expect(versChf(100, undefined)).toBe(100);
  });

  it('un achat payé en euros est enregistré en CHF, article compris', () => {
    const session = {
      id: 'cs_test_eur123',
      payment_status: 'paid',
      amount_total: 227849,
      currency: 'eur',
      metadata: { ga_items: JSON.stringify([{ i: 10, v: '', q: 1, p: 227849 }]) },
    };
    const ligne = ligneAchat(session, 0);
    expect(ligne?.value_chf).toBe(2169.99);
    expect(ligne?.cart?.[0].u).toBe(2169.99);
  });
});

describe('paiement : Stripe reçoit la devise et les montants affichés', () => {
  const cleInitiale = process.env.STRIPE_SECRET_KEY;

  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = 'k'.repeat(120);
  });

  afterEach(() => {
    if (cleInitiale === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = cleInitiale;
    vi.unstubAllGlobals();
  });

  // Appelle la route de paiement ; Stripe est remplacé par un faux qui note les paramètres reçus.
  async function paiement(cookie: string | null) {
    const envoyes: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: { body?: string }) => {
        envoyes.push(init?.body ?? '');
        return new Response(JSON.stringify({ url: 'https://checkout.stripe.test/session' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const { POST } = await import('../app/api/checkout/route');
    const headers: Record<string, string> = { 'content-type': 'application/json', origin: 'https://maison-serenia.com' };
    if (cookie !== null) headers.cookie = cookie;
    const reponse = await POST(
      new Request('https://maison-serenia.com/api/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({ items: [{ id: 10, qty: 1 }], promo: false }),
      }),
    );
    return { reponse, params: new URLSearchParams(envoyes[0] ?? '') };
  }

  it('hors Suisse : euros, canapé Bubble blanc à 2 278,49 €', async () => {
    const { reponse, params } = await paiement('mss-currency=EUR');
    expect(reponse.status).toBe(200);
    expect(params.get('line_items[0][price_data][currency]')).toBe('eur');
    expect(params.get('line_items[0][price_data][unit_amount]')).toBe('227849');
  });

  it('Suisse : CHF, canapé Bubble blanc à 2 169,99 CHF', async () => {
    const { params } = await paiement('mss-currency=CHF');
    expect(params.get('line_items[0][price_data][currency]')).toBe('chf');
    expect(params.get('line_items[0][price_data][unit_amount]')).toBe('216999');
  });

  it('sans cookie : euros, comme l’affichage par défaut', async () => {
    const { params } = await paiement(null);
    expect(params.get('line_items[0][price_data][currency]')).toBe('eur');
  });
});
