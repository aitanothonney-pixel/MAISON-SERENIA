// Suivi interne côté navigateur : consentement, identifiant visiteur, envoi groupé,
// refus, doublons, ajout au panier. Navigateur simulé (pas de DOM réel).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const REGEX_ID = /^[A-Za-z0-9_-]{16,64}$/;

const etat = {
  consentement: 'accepted' as string | null,
  stockage: new Map<string, string>(),
  ecouteurs: {} as Record<string, ((...args: unknown[]) => void)[]>,
  sendBeacon: vi.fn((_url: string, _blob: Blob) => true),
  fetch: vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 })),
};

function installerNavigateur(consentement: string | null) {
  etat.consentement = consentement;
  etat.stockage.clear();
  etat.ecouteurs = {};
  etat.sendBeacon.mockClear();
  etat.fetch.mockClear();
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = {
    localStorage: {
      getItem: (k: string) => (k === 'cookie-consent' ? etat.consentement : (etat.stockage.get(k) ?? null)),
      setItem: (k: string, v: string) => {
        etat.stockage.set(k, v);
      },
      removeItem: (k: string) => {
        etat.stockage.delete(k);
      },
    },
    location: { pathname: '/', hostname: 'maison-serenia.com', search: '' },
    addEventListener: (type: string, fn: (...args: unknown[]) => void) => {
      (etat.ecouteurs[type] ??= []).push(fn);
    },
  };
  g.document = {
    visibilityState: 'visible',
    cookie: '',
    addEventListener: (type: string, fn: (...args: unknown[]) => void) => {
      (etat.ecouteurs[`document:${type}`] ??= []).push(fn);
    },
  };
  Object.defineProperty(globalThis, "navigator", { value: { sendBeacon: etat.sendBeacon }, configurable: true, writable: true });
  g.fetch = etat.fetch;
}

// Corps de la n-ième requête d'envoi
function lotEnvoye(indice = 0): { evenements: Record<string, unknown>[] } {
  const appel = etat.fetch.mock.calls[indice];
  return JSON.parse((appel[1] as RequestInit).body as string);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  installerNavigateur('accepted');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('consentement et identifiant visiteur', () => {
  it('sans acceptation du suivi : aucun identifiant créé, aucun envoi', async () => {
    installerNavigateur(null);
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/produits');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(etat.fetch).not.toHaveBeenCalled();
    expect(etat.stockage.has('ms_visiteur')).toBe(false);
    expect(m.identifiantVisiteurPourCommande()).toBeNull();
  });

  it('après acceptation : identifiant aléatoire, envoi groupé après 4 secondes', async () => {
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/produits/129');
    expect(etat.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4000);
    expect(etat.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = etat.fetch.mock.calls[0];
    expect(url).toBe('/api/analytics/collect');
    expect((init as RequestInit).method).toBe('POST');
    const [evt] = lotEnvoye().evenements;
    expect(evt).toMatchObject({ name: 'page_view', path: '/produits/129' });
    expect(String(evt.visitor_id)).toMatch(REGEX_ID);
  });

  it('le même identifiant accompagne tous les événements du visiteur', async () => {
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/');
    await vi.advanceTimersByTimeAsync(2000);
    m.enregistrerPageVue('/faq');
    // Les deux pages partent dans le même lot (le délai court depuis le premier événement)
    await vi.advanceTimersByTimeAsync(4000);
    expect(etat.fetch).toHaveBeenCalledTimes(1);
    const ids = lotEnvoye(0).evenements.map((e) => e.visitor_id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
    expect(m.identifiantVisiteurPourCommande()).toBe(ids[0]);
  });

  it('refus du suivi : identifiant effacé, événements en attente abandonnés', async () => {
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/');
    expect(etat.stockage.has('ms_visiteur')).toBe(true);
    m.oublierVisiteur();
    expect(etat.stockage.has('ms_visiteur')).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(etat.fetch).not.toHaveBeenCalled();
  });

  it('consentement retiré entre-temps : rien n’est envoyé', async () => {
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/');
    etat.consentement = 'refused';
    await vi.advanceTimersByTimeAsync(10_000);
    expect(etat.fetch).not.toHaveBeenCalled();
  });

  it('identifiant renouvelé après 13 mois', async () => {
    const m = await import('../lib/analytics-collecte');
    const ancien = 'ancien-identifiant-0001';
    etat.stockage.set('ms_visiteur', JSON.stringify({ id: ancien, cree: Date.now() - 401 * 86_400_000 }));
    const nouveau = m.identifiantVisiteurPourCommande();
    expect(nouveau).not.toBe(ancien);
    expect(nouveau).toMatch(REGEX_ID);
  });
});

describe('événements', () => {
  it('lot plein (12 événements) : envoi immédiat, sans attendre', async () => {
    const m = await import('../lib/analytics-collecte');
    for (let i = 0; i < 12; i++) m.enregistrerPageVue(`/page-${i}`);
    expect(etat.fetch).toHaveBeenCalledTimes(1);
    expect(lotEnvoye().evenements).toHaveLength(12);
  });

  it('pages vues identiques en moins de 1,5 s : un seul événement', async () => {
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/faq');
    m.enregistrerPageVue('/faq');
    await vi.advanceTimersByTimeAsync(4000);
    expect(lotEnvoye().evenements).toHaveLength(1);
  });

  it('page vue ignorée faute de consentement : la même page est comptée dès l’acceptation', async () => {
    installerNavigateur(null);
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/produits');
    etat.consentement = 'accepted';
    m.enregistrerPageVue('/produits');
    await vi.advanceTimersByTimeAsync(4000);
    expect(lotEnvoye().evenements).toHaveLength(1);
  });

  it('panier : un contenu identique n’est pas renvoyé, un changement l’est', async () => {
    const m = await import('../lib/analytics-collecte');
    const ligne = { p: 129, n: 'Lampe suspendue', v: '1 lumière', q: 1, u: 279.99 };
    m.enregistrerPanier([ligne]);
    m.enregistrerPanier([ligne]);
    m.enregistrerPanier([{ ...ligne, q: 2 }]);
    await vi.advanceTimersByTimeAsync(4000);
    const evts = lotEnvoye().evenements;
    expect(evts.map((e) => e.name)).toEqual(['cart_snapshot', 'cart_snapshot']);
    expect(evts[1]).toMatchObject({ value: 559.98 });
  });

  it('fermeture de la page : envoi par sendBeacon, sans requête ordinaire', async () => {
    const m = await import('../lib/analytics-collecte');
    m.enregistrerPageVue('/');
    const ecouteurs = etat.ecouteurs.pagehide ?? [];
    expect(ecouteurs.length).toBeGreaterThan(0);
    ecouteurs.forEach((fn) => fn());
    expect(etat.sendBeacon).toHaveBeenCalledTimes(1);
    expect(etat.sendBeacon.mock.calls[0][0]).toBe('/api/analytics/collect');
    expect(etat.fetch).not.toHaveBeenCalled();
  });

  it('ajout au panier : détail produit, prix unitaire, quantité et valeur', async () => {
    const analytics = await import('../lib/analytics');
    analytics.trackAddToCart(129, '1 lumière', 2);
    await vi.advanceTimersByTimeAsync(4000);
    expect(lotEnvoye().evenements[0]).toMatchObject({
      name: 'add_to_cart',
      product_id: 129,
      variant: '1 lumière',
      quantity: 2,
      unit_price: 279.99,
    });
  });

  it('retrait du panier : événement remove_from_cart avec la quantité retirée', async () => {
    const analytics = await import('../lib/analytics');
    analytics.trackRemoveFromCart(129, '1 lumière', 1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(lotEnvoye().evenements[0]).toMatchObject({ name: 'remove_from_cart', product_id: 129, quantity: 1 });
  });

  it('début de paiement : contenu du panier et total affiché', async () => {
    const analytics = await import('../lib/analytics');
    analytics.trackBeginCheckout([{ id: 129, qty: 1, size: '1 lumière' }], 279.99);
    await vi.advanceTimersByTimeAsync(4000);
    expect(lotEnvoye().evenements[0]).toMatchObject({
      name: 'begin_checkout',
      value: 279.99,
      cart: [{ p: 129, v: '1 lumière', q: 1, u: 279.99 }],
    });
  });

  it('lignesPanierSuivies : identifiant, nom, variante, quantité et prix unitaire', async () => {
    const analytics = await import('../lib/analytics');
    const lignes = analytics.lignesPanierSuivies([{ id: 129, qty: 3, size: '1 lumière' }]);
    expect(lignes).toEqual([{ p: 129, n: expect.any(String), v: '1 lumière', q: 3, u: 279.99 }]);
  });
});
