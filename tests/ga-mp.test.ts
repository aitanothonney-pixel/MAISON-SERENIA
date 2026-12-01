import { describe, it, expect, vi } from 'vitest';
import { products } from '../lib/products';
import {
  mesurerAchatGa4,
  construireAchatGa,
  identifiantsGaValides,
  type DepsMesureGa,
  type SessionPayee,
} from '../lib/ga-mp';

const byId = (id: number) => products.find((p) => p.id === id)!;
const prixTaille = (id: number, label: string) => byId(id).sizes!.find((s) => s.label === label)!.price;

// Session Stripe payée, avec les métadonnées écrites par app/api/checkout (1 lampe + livraison)
function sessionPayee(surcharge: Partial<SessionPayee> = {}): SessionPayee {
  const unite = Math.round(prixTaille(129, '1 lumière') * 100); // 29399 centimes
  return {
    id: 'cs_test_123',
    payment_status: 'paid',
    currency: 'chf',
    amount_total: unite + 490,
    payment_intent: 'pi_123',
    metadata: {
      ga_client_id: '1234567.1700000000',
      ga_session_id: '1700000100',
      ga_items: JSON.stringify([{ i: 129, v: '1 lumière', q: 1, p: unite }]),
    },
    ...surcharge,
  };
}

// Faux Stripe (marqueur posé sur le PaymentIntent) et faux envoi réseau
function fauxDeps(options: { statutEnvoi?: number; configure?: boolean } = {}) {
  const store: Record<string, Record<string, string>> = {};
  const fetchFaux = vi.fn(async () => new Response(null, { status: options.statutEnvoi ?? 204 }));
  const deps: DepsMesureGa = {
    mesureId: options.configure === false ? undefined : 'G-TEST123',
    secret: 'secret-test',
    fetch: fetchFaux as unknown as typeof fetch,
    lirePaymentIntent: async (id) => ({ metadata: store[id] ?? {} }),
    ecrirePaymentIntent: async (id, metadata) => {
      store[id] = { ...(store[id] ?? {}), ...metadata };
      return {};
    },
  };
  return { deps, fetchFaux, store };
}

describe('achat GA4 mesuré par le serveur', () => {
  it('construit un achat en CHF au montant payé, sans donnée personnelle', () => {
    const corps = construireAchatGa(sessionPayee(), '1234567.1700000000');
    const evenement = corps.events[0];
    const prix = prixTaille(129, '1 lumière'); // prix CHF réel de la taille
    expect(evenement.name).toBe('purchase');
    expect(evenement.params.transaction_id).toBe('cs_test_123');
    expect(evenement.params.currency).toBe('CHF');
    expect(evenement.params.value).toBeCloseTo(prix + 4.9, 2); // article + livraison
    expect(evenement.params.shipping).toBe(4.9);
    expect(evenement.params.items).toEqual([
      {
        item_id: '129',
        item_name: byId(129).name,
        item_category: byId(129).category,
        item_variant: '1 lumière',
        price: prix,
        quantity: 1,
      },
    ]);
    expect(evenement.params.session_id).toBe('1700000100');
    expect(JSON.stringify(corps)).not.toMatch(/@|email|customer|address|adresse|phone|téléphone|user_id/i);
  });

  it('envoie quand même le montant payé si le détail des articles manque', () => {
    const corps = construireAchatGa(sessionPayee({ metadata: { ga_client_id: '1.2' } }), '1.2');
    const params = corps.events[0].params;
    expect(params.value).toBeCloseTo(prixTaille(129, '1 lumière') + 4.9, 2);
    expect(params.items).toBeUndefined();
    expect(params.shipping).toBeUndefined();
  });

  it('ajoute debug_mode seulement pour les tests DebugView', () => {
    expect(construireAchatGa(sessionPayee(), '1.2').events[0].params.debug_mode).toBeUndefined();
    expect(construireAchatGa(sessionPayee(), '1.2', true).events[0].params.debug_mode).toBe(1);
  });

  it('ne mesure pas une commande qui n’est pas encore payée', async () => {
    const { deps, fetchFaux } = fauxDeps();
    const resultat = await mesurerAchatGa4(sessionPayee({ payment_status: 'unpaid' }), deps);
    expect(resultat).toBe('ignore');
    expect(fetchFaux).not.toHaveBeenCalled();
  });

  it('ne mesure pas sans consentement (aucun identifiant GA transmis)', async () => {
    const { deps, fetchFaux } = fauxDeps();
    const sansConsentement = sessionPayee({ metadata: { ga_items: '[]' } });
    expect(await mesurerAchatGa4(sansConsentement, deps)).toBe('ignore');
    expect(fetchFaux).not.toHaveBeenCalled();
  });

  it('ne mesure pas si GA4 n’est pas configuré', async () => {
    const { deps, fetchFaux } = fauxDeps({ configure: false });
    expect(await mesurerAchatGa4(sessionPayee(), deps)).toBe('ignore');
    expect(fetchFaux).not.toHaveBeenCalled();
  });

  it('mesure une seule fois : une relance Stripe ne crée pas de doublon', async () => {
    const { deps, fetchFaux } = fauxDeps();
    expect(await mesurerAchatGa4(sessionPayee(), deps)).toBe('envoye');
    expect(await mesurerAchatGa4(sessionPayee(), deps)).toBe('deja_envoye');
    expect(fetchFaux).toHaveBeenCalledTimes(1);
    const [url, options] = fetchFaux.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('https://www.google-analytics.com/mp/collect?measurement_id=G-TEST123&api_secret=secret-test');
    expect(options.method).toBe('POST');
  });

  it('en cas d’échec d’envoi, retire le marqueur pour pouvoir réessayer', async () => {
    const { deps, fetchFaux, store } = fauxDeps({ statutEnvoi: 500 });
    expect(await mesurerAchatGa4(sessionPayee(), deps)).toBe('echec');
    expect(store['pi_123'].ga_purchase_sent).toBe('');
    fetchFaux.mockImplementation(async () => new Response(null, { status: 204 }));
    expect(await mesurerAchatGa4(sessionPayee(), deps)).toBe('envoye');
  });
});

describe('identifiants GA reçus du navigateur', () => {
  it('accepte un identifiant client et de session bien formés', () => {
    expect(identifiantsGaValides({ client_id: '1234567.1700000000', session_id: '1700000100' })).toEqual({
      client_id: '1234567.1700000000',
      session_id: '1700000100',
    });
  });

  it('refuse toute valeur inattendue', () => {
    expect(identifiantsGaValides(null)).toBeNull();
    expect(identifiantsGaValides({ client_id: '<script>' })).toBeNull();
    expect(identifiantsGaValides({ client_id: '1.2', session_id: 'x; drop' })).toEqual({ client_id: '1.2' });
  });
});
