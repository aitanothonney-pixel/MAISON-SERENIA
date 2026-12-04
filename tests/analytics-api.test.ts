// Routes HTTP du suivi (collecte, tableau de bord, connexion admin), avec la base et
// l'authentification simulées : on vérifie les codes de réponse, les contrôles et les
// appels à la base, sans réseau.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const etat = {
  admin: true,
  configure: true,
  echec: false,
  lignesInserees: [] as unknown[],
  rpc: [] as { nom: string; params: Record<string, unknown> }[],
};

vi.mock('@/lib/adminAuth', () => ({
  isAdmin: async () => etat.admin,
  checkPassword: (pw: string) => pw === 'bon-mot-de-passe',
  setSessionCookie: async () => {},
  clearSessionCookie: async () => {},
  adminConfigured: () => true,
}));

vi.mock('@/lib/analytics/store', () => ({
  analyticsConfigure: () => etat.configure,
  insererEvenements: async (lignes: unknown[]) => {
    etat.lignesInserees.push(...lignes);
  },
  appelerFonction: async (nom: string, params: Record<string, unknown>) => {
    etat.rpc.push({ nom, params });
    if (etat.echec) throw new Error('base indisponible');
    if (nom === 'analytics_conversion') return [{ visitors: 3, buyers: 1, conversion_pct: 33.33 }];
    return [];
  },
}));

import { POST as collecter } from '../app/api/analytics/collect/route';
import { GET as lireBilan } from '../app/api/admin/analytics/route';
import { POST as connecter } from '../app/api/admin/login/route';

const V = 'visiteur-ABCDEF1234567890';
const origine = { origin: 'https://maison-serenia.com', host: 'maison-serenia.com', 'content-type': 'application/json' };

function requeteCollecte(corps: unknown, en: Record<string, string> = {}): Request {
  return new Request('https://maison-serenia.com/api/analytics/collect', {
    method: 'POST',
    headers: { ...origine, ...en },
    body: typeof corps === 'string' ? corps : JSON.stringify(corps),
  });
}

beforeEach(() => {
  etat.admin = true;
  etat.configure = true;
  etat.echec = false;
  etat.lignesInserees.length = 0;
  etat.rpc.length = 0;
});

describe('collecte (POST /api/analytics/collect)', () => {
  it('refuse une requête venue d’un autre site', async () => {
    const r = await collecter(
      new Request('https://maison-serenia.com/api/analytics/collect', {
        method: 'POST',
        headers: { origin: 'https://evil.example', host: 'maison-serenia.com' },
        body: '{}',
      }),
    );
    expect(r.status).toBe(403);
  });

  it('refuse un corps qui n’est pas du JSON', async () => {
    expect((await collecter(requeteCollecte('pas du json'))).status).toBe(400);
  });

  it('accepte un lot valide et l’enregistre', async () => {
    const r = await collecter(
      requeteCollecte({ evenements: [{ name: 'page_view', visitor_id: V, path: '/', ts: Date.now() }] }, { 'x-forwarded-for': '198.51.100.10' }),
    );
    expect(r.status).toBe(204);
    expect(etat.lignesInserees).toHaveLength(1);
    expect(etat.lignesInserees[0]).toMatchObject({ name: 'page_view', visitor_id: V, path: '/' });
  });

  it('sans base configurée : répond 204 sans rien écrire', async () => {
    etat.configure = false;
    const r = await collecter(requeteCollecte({ evenements: [{ name: 'page_view', visitor_id: V, path: '/' }] }, { 'x-forwarded-for': '198.51.100.11' }));
    expect(r.status).toBe(204);
    expect(etat.lignesInserees).toHaveLength(0);
  });

  it('refuse un corps trop lourd', async () => {
    const r = await collecter(requeteCollecte({ evenements: [], bourrage: 'x'.repeat(20_000) }, { 'x-forwarded-for': '198.51.100.12' }));
    expect(r.status).toBe(413);
  });

  it('limite le débit par client : 429 après 120 requêtes par minute', async () => {
    const en = { 'x-forwarded-for': '198.51.100.99' };
    let dernier = 0;
    for (let i = 0; i < 125; i++) dernier = (await collecter(requeteCollecte({ evenements: [] }, en))).status;
    expect(dernier).toBe(429);
  });
});

describe('tableau de bord (GET /api/admin/analytics)', () => {
  const url = (q: string) => new Request(`https://maison-serenia.com/api/admin/analytics?${q}`);

  it('refuse sans session administrateur', async () => {
    etat.admin = false;
    const r = await lireBilan(url('granularite=day'));
    expect(r.status).toBe(401);
    expect(etat.rpc).toHaveLength(0);
  });

  it('répond 503 si la base n’est pas configurée', async () => {
    etat.configure = false;
    expect((await lireBilan(url('granularite=day'))).status).toBe(503);
  });

  it('refuse une période invalide', async () => {
    expect((await lireBilan(url('granularite=year'))).status).toBe(400);
    expect((await lireBilan(url('pageAjouts=0'))).status).toBe(400);
  });

  it('renvoie le bilan, interroge les bonnes fonctions, sans cache', async () => {
    const r = await lireBilan(url('granularite=week&du=2026-06-01&au=2026-06-30'));
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    const corps = await r.json();
    expect(corps.periode).toEqual({ granularite: 'week', du: '2026-06-01', au: '2026-06-30' });
    expect(corps.resume.tauxConversion).toBe(33.33);
    expect(etat.rpc.map((x) => x.nom).sort()).toEqual([
      'analytics_abandoned_list', 'analytics_adds', 'analytics_conversion', 'analytics_products', 'analytics_series',
    ]);
    expect(etat.rpc.find((x) => x.nom === 'analytics_series')?.params.p_granularity).toBe('week');
  });

  it('erreur de la base : 502 avec un message neutre, sans détail technique', async () => {
    etat.echec = true;
    const r = await lireBilan(url('granularite=day'));
    expect(r.status).toBe(502);
    const corps = await r.json();
    expect(JSON.stringify(corps)).not.toContain('base indisponible');
  });
});

describe('connexion admin : anti-devinette', () => {
  const connexion = (pw: string, ip: string) =>
    connecter(
      new Request('https://maison-serenia.com/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify({ password: pw }),
      }),
    );

  it('mauvais mot de passe : 401 ; bon mot de passe : 200', async () => {
    expect((await connexion('faux', '198.51.100.300')).status).toBe(401);
    expect((await connexion('bon-mot-de-passe', '198.51.100.301')).status).toBe(200);
  });

  it('après 8 échecs, même le bon mot de passe est refusé (429) pour ce client seulement', async () => {
    const ip = '198.51.100.200';
    for (let i = 0; i < 8; i++) expect((await connexion('faux', ip)).status).toBe(401);
    expect((await connexion('bon-mot-de-passe', ip)).status).toBe(429);
    expect((await connexion('bon-mot-de-passe', '198.51.100.201')).status).toBe(200);
  });
});
