// Parcours de paiement avec le suivi interne : le checkout transmet l'identifiant visiteur
// (métadonnée) uniquement s'il est valide, et le webhook enregistre l'achat une seule fois,
// sans jamais bloquer la commande. Stripe et Supabase sont simulés (aucun réseau).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  // Clé factice de forme valide (le paiement refuse une clé tronquée) ; aucun appel réel n'est fait
  process.env.STRIPE_SECRET_KEY = `sk_test_${'A'.repeat(100)}`;
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_fake';
  process.env.SUPABASE_URL = 'https://projet.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-fake';
});

import Stripe from 'stripe';
import { POST as paiement } from '../app/api/checkout/route';
import { POST as webhook } from '../app/api/stripe/webhook/route';

const V = 'visiteur-ABCDEF1234567890';

interface Appel {
  url: string;
  method: string;
  corps: string | null;
}

const reponses = {
  analyticsStatut: 201,
  analyticsRetour: [{ id: 1 }] as unknown[],
};
let appels: Appel[] = [];

const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  appels = [];
  reponses.analyticsStatut = 201;
  reponses.analyticsRetour = [{ id: 1 }];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (entree: string | URL | Request, init?: RequestInit) => {
      const url = String(entree);
      const corps = typeof init?.body === 'string' ? init.body : null;
      appels.push({ url, method: init?.method ?? 'GET', corps });
      if (url.includes('/rest/v1/analytics_events')) {
        return reponses.analyticsStatut >= 400
          ? new Response('erreur', { status: reponses.analyticsStatut })
          : json(reponses.analyticsRetour, reponses.analyticsStatut);
      }
      if (url.includes('/rest/v1/orders')) return json([{ id: 'ord-1' }]);
      if (url.includes('/rest/v1/order_items')) return json([{ id: 'ligne-1' }]);
      if (url.includes('/rest/v1/stripe_events')) return json([]);
      if (url.includes('api.stripe.com/v1/checkout/sessions')) {
        return json({ id: 'cs_test_9', url: 'https://checkout.stripe.test/c/cs_test_9' });
      }
      return json([]);
    }),
  );
});

function requetePaiement(extra: Record<string, unknown>) {
  return new Request('https://maison-serenia.com/api/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://maison-serenia.com' },
    body: JSON.stringify({ items: [{ id: 129, qty: 1, size: '1 lumière' }], ...extra }),
  });
}

function formulaireStripe(): URLSearchParams {
  const appel = appels.find((a) => a.url.includes('api.stripe.com/v1/checkout/sessions') && a.method === 'POST');
  expect(appel, 'session Stripe créée').toBeDefined();
  return new URLSearchParams(appel!.corps ?? '');
}

describe('paiement : identifiant visiteur transmis à Stripe', () => {
  it('visiteur valide : métadonnée ms_visiteur ajoutée, paiement inchangé', async () => {
    const r = await paiement(requetePaiement({ visiteur: V }));
    expect(r.status).toBe(200);
    const f = formulaireStripe();
    expect(f.get('metadata[ms_visiteur]')).toBe(V);
    expect(f.get('mode')).toBe('payment');
    expect(f.get('success_url')).toContain('/commande/succes');
  });

  it('sans visiteur, ou visiteur mal formé : aucune métadonnée, paiement toujours créé', async () => {
    appels = [];
    expect((await paiement(requetePaiement({}))).status).toBe(200);
    expect(formulaireStripe().has('metadata[ms_visiteur]')).toBe(false);

    appels = [];
    expect((await paiement(requetePaiement({ visiteur: '<script>' }))).status).toBe(200);
    expect(formulaireStripe().has('metadata[ms_visiteur]')).toBe(false);
  });
});

function evenementStripe(paiement: 'paid' | 'unpaid', extra: Record<string, unknown> = {}) {
  return {
    id: 'evt_test_1',
    object: 'event',
    type: 'checkout.session.completed',
    api_version: '2024-06-20',
    created: 1,
    livemode: false,
    pending_webhooks: 1,
    request: null,
    data: {
      object: {
        id: 'cs_test_123',
        object: 'checkout.session',
        payment_status: paiement,
        status: 'complete',
        currency: 'chf',
        amount_total: 39899,
        payment_intent: 'pi_test_1',
        customer_details: { email: 'client@example.com', name: 'Client Test', phone: null, address: null },
        shipping_details: null,
        metadata: {
          ms_visiteur: V,
          ga_items: JSON.stringify([
            { i: 129, v: '1 lumière', q: 1, p: 27999 },
            { i: 134, v: '', q: 1, p: 11900 },
          ]),
        },
        ...extra,
      },
    },
  };
}

function requeteWebhook(evenement: unknown, secret = 'whsec_test_fake') {
  const payload = JSON.stringify(evenement);
  const signature = new Stripe('sk_test_fake').webhooks.generateTestHeaderString({ payload, secret });
  return new Request('https://maison-serenia.com/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': signature, 'content-type': 'application/json' },
    body: payload,
  });
}

const appelsBase = () => appels.filter((a) => a.url.includes('/rest/v1/analytics_events'));

describe('webhook : achat confirmé enregistré une seule fois', () => {
  it('signature invalide : refus (400) et aucune écriture', async () => {
    const r = await webhook(requeteWebhook(evenementStripe('paid'), 'mauvais-secret'));
    expect(r.status).toBe(400);
    expect(appels.filter((a) => a.method === 'POST')).toHaveLength(0);
  });

  it('achat payé : la commande et l’achat suivi sont enregistrés, réponse 200', async () => {
    const r = await webhook(requeteWebhook(evenementStripe('paid')));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ received: true });
    expect(appels.some((a) => a.url.includes('/rest/v1/orders'))).toBe(true);
    const ecriture = appelsBase();
    expect(ecriture).toHaveLength(1);
    const lignes = JSON.parse(ecriture[0].corps ?? '[]') as Record<string, unknown>[];
    expect(lignes[0]).toMatchObject({
      name: 'purchase',
      visitor_id: V,
      value_chf: 398.99,
      order_ref: 'cs_test_123',
      dedupe_key: 'purchase:cs_test_123',
    });
    expect(lignes[0].cart).toEqual([
      { p: 129, n: expect.any(String), v: '1 lumière', q: 1, u: 279.99 },
      { p: 134, n: expect.any(String), v: null, q: 1, u: 119 },
    ]);
  });

  it('livraison reçue deux fois : l’achat reste compté une seule fois, la commande aussi traitée', async () => {
    reponses.analyticsRetour = []; // déjà enregistré : la base ignore le doublon
    const r = await webhook(requeteWebhook(evenementStripe('paid')));
    expect(r.status).toBe(200);
    expect(appelsBase()).toHaveLength(1);
  });

  it('paiement non confirmé (virement en attente) : rien n’est compté avant confirmation', async () => {
    const r = await webhook(requeteWebhook(evenementStripe('unpaid')));
    expect(r.status).toBe(200);
    expect(appelsBase()).toHaveLength(0);
  });

  it('panne du suivi : la commande est tout de même acceptée (200)', async () => {
    reponses.analyticsStatut = 500;
    const r = await webhook(requeteWebhook(evenementStripe('paid')));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ received: true });
    expect(appels.some((a) => a.url.includes('/rest/v1/orders'))).toBe(true);
  });
});
