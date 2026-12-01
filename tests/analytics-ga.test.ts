import { describe, it, expect, vi, beforeEach } from 'vitest';
import { products, nice99 } from '../lib/products';

// La constante de mesure est lue au chargement du module : on la fixe avant tout import
process.env.NEXT_PUBLIC_GA_ID = 'G-TEST123';

const byId = (id: number) => products.find((p) => p.id === id)!;

// Environnement navigateur simulé : consentement dans localStorage, cookies, gtag
const etat = { consentement: 'accepted' as string | null, cookies: '' };
const gtag = vi.fn();

beforeEach(() => {
  vi.resetModules();
  gtag.mockClear();
  etat.cookies = '';
  etat.consentement = 'accepted';
  const fenetre = {
    localStorage: { getItem: (cle: string) => (cle === 'cookie-consent' ? etat.consentement : null) },
    location: { hostname: 'www.maison-serenia.com', search: '' },
    gtag,
  };
  Object.assign(globalThis, {
    window: fenetre,
    document: {
      get cookie() {
        return etat.cookies;
      },
      set cookie(valeur: string) {
        etat.cookies = valeur;
      },
      createElement: () => ({}),
      head: { appendChild: () => undefined },
    },
  });
});

// Événements réellement envoyés (hors commandes de configuration js / config)
const envoyes = () => gtag.mock.calls.filter((appel) => appel[0] === 'event');

describe('suivi navigateur : consentement', () => {
  it('sans « Tout accepter », aucun événement n’est envoyé', async () => {
    etat.consentement = 'refused';
    const analytics = await import('../lib/analytics');
    analytics.trackViewItem(129);
    analytics.trackAddToCart(129, '1 lumière');
    expect(gtag).not.toHaveBeenCalled();
  });

  it('refuser après avoir accepté coupe la mesure sur la page et efface les cookies GA', async () => {
    etat.cookies = '_ga=GA1.2.1234567.1700000000; _ga_TEST123=GS1.1.1700000100.3.1.1700000200.0.0.0';
    const analytics = await import('../lib/analytics');
    etat.consentement = 'refused';
    analytics.appliquerConsentementAnalytique(false);
    expect((window as unknown as Record<string, boolean>)['ga-disable-G-TEST123']).toBe(true);
    expect(etat.cookies).toContain('Max-Age=0');
    analytics.trackViewItem(129);
    expect(gtag).not.toHaveBeenCalled();
  });

  it('identifiants GA pour la commande : seulement avec consentement', async () => {
    etat.cookies = '_ga=GA1.2.1234567.1700000000; _ga_TEST123=GS1.1.1700000100.3.1.1700000200.0.0.0';
    const analytics = await import('../lib/analytics');
    expect(analytics.identifiantsGaPourCommande()).toEqual({
      client_id: '1234567.1700000000',
      session_id: '1700000100',
    });
    etat.consentement = 'refused';
    expect(analytics.identifiantsGaPourCommande()).toBeNull();
  });
});

describe('suivi navigateur : événements et prix en CHF', () => {
  it('view_item : prix réel de la taille proposée par défaut, en CHF', async () => {
    const analytics = await import('../lib/analytics');
    analytics.trackViewItem(129);
    const prix = byId(129).sizes![0].price; // « 1 lumière » : première taille de la fiche
    expect(envoyes()).toHaveLength(1);
    expect(gtag).toHaveBeenCalledWith('event', 'view_item', {
      currency: 'CHF',
      value: prix,
      items: [
        {
          item_id: '129',
          item_name: byId(129).name,
          item_category: byId(129).category,
          item_variant: '1 lumière',
          price: prix,
          quantity: 1,
        },
      ],
    });
  });

  it('add_to_cart : pièce Bubble au prix après −30 %', async () => {
    const analytics = await import('../lib/analytics');
    analytics.trackAddToCart(2, undefined, 2);
    const unitaire = nice99(Math.round(byId(2).price * 0.7));
    const [, nom, params] = envoyes()[0];
    expect(nom).toBe('add_to_cart');
    expect(params.value).toBeCloseTo(unitaire * 2, 2);
    expect(params.items[0].price).toBe(unitaire);
  });

  it('remove_from_cart : quantité retirée × prix de la taille', async () => {
    const analytics = await import('../lib/analytics');
    analytics.trackRemoveFromCart(129, '2 lumières', 2);
    const prix = byId(129).sizes!.find((s) => s.label === '2 lumières')!.price;
    const [, nom, params] = envoyes()[0];
    expect(nom).toBe('remove_from_cart');
    expect(params.value).toBeCloseTo(prix * 2, 2);
  });

  it('view_cart et begin_checkout : valeur = total affiché, en CHF', async () => {
    const analytics = await import('../lib/analytics');
    const lignes = [
      { id: 129, qty: 1, size: '1 lumière' },
      { id: 134, qty: 2, size: 'Amber' },
    ];
    analytics.trackViewCart(lignes, 100);
    analytics.trackBeginCheckout(lignes, 100);
    expect(envoyes()[0][1]).toBe('view_cart');
    expect(envoyes()[0][2]).toMatchObject({ currency: 'CHF', value: 100 });
    expect(envoyes()[0][2].items).toHaveLength(2);
    expect(envoyes()[1][1]).toBe('begin_checkout');
    expect(envoyes()[1][2]).toMatchObject({ currency: 'CHF', value: 100 });
  });

  it('aucun événement « purchase » côté navigateur : l’achat est mesuré par le serveur', async () => {
    const analytics = await import('../lib/analytics');
    expect('trackPurchaseFromPending' in analytics).toBe(false);
  });
});
