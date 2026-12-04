// Tests du SQL de la migration 0005 sur un vrai moteur PostgreSQL (PGlite, en mémoire).
// Vérifie les contraintes, la sécurité (RLS et droits), le fuseau de Zurich, les agrégats,
// les paniers abandonnés, l'idempotence des achats et la purge.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MIGRATION = readFileSync(path.join(process.cwd(), 'supabase/migrations/0005_analytics.sql'), 'utf8');

const V1 = 'visiteur-000000000001';
const V2 = 'visiteur-000000000002';
const V3 = 'visiteur-000000000003';
const heure = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

type Ligne = Record<string, unknown>;
let db: PGlite;

async function ajouter(ligne: Ligne): Promise<void> {
  const cles = Object.keys(ligne);
  const marques = cles.map((c, i) => (c === 'cart' ? `$${i + 1}::jsonb` : `$${i + 1}`));
  const valeurs = cles.map((c) => (c === 'cart' ? JSON.stringify(ligne[c]) : ligne[c]));
  await db.query(`insert into analytics_events (${cles.join(', ')}) values (${marques.join(', ')})`, valeurs);
}

// Juin 2026 : 10 juin 00:00 (Zurich, heure d'été) = 9 juin 22:00 UTC
const JUIN_DEBUT = '2026-06-09T22:00:00Z';
const JUIN_FIN = '2026-06-17T22:00:00Z';
const JOUR_10 = '2026-06-09T22:00:00.000Z';
const JOUR_12 = '2026-06-11T22:00:00.000Z';
const SEMAINE_8 = '2026-06-07T22:00:00.000Z'; // lundi 8 juin 00:00 Zurich
const MOIS_JUIN = '2026-05-31T22:00:00.000Z'; // 1er juin 00:00 Zurich

const panier129 = [{ p: 129, n: 'Lampe suspendue', v: '1 lumière', q: 1, u: 279.99 }];

beforeAll(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin;');
  await db.exec(MIGRATION);

  // ── Données de juin 2026 (historiques) ──
  await ajouter({ name: 'page_view', visitor_id: V1, occurred_at: '2026-06-10T08:00:00Z', received_at: '2026-06-10T08:00:00Z', path: '/' });
  await ajouter({ name: 'page_view', visitor_id: V1, occurred_at: '2026-06-10T09:00:00Z', received_at: '2026-06-10T09:00:00Z', path: '/produits' });
  await ajouter({ name: 'page_view', visitor_id: V2, occurred_at: '2026-06-10T10:00:00Z', received_at: '2026-06-10T10:00:00Z', path: '/' });
  await ajouter({
    name: 'add_to_cart', visitor_id: V1, occurred_at: '2026-06-10T09:30:00Z', received_at: '2026-06-10T09:30:00Z',
    product_id: 129, product_name: 'Lampe suspendue', category: 'Décorations', variant: '1 lumière',
    unit_price_chf: 279.99, quantity: 1, value_chf: 279.99,
  });
  await ajouter({
    name: 'add_to_cart', visitor_id: V2, occurred_at: '2026-06-10T11:00:00Z', received_at: '2026-06-10T11:00:00Z',
    product_id: 129, product_name: 'Lampe suspendue', category: 'Décorations', variant: '1 lumière',
    unit_price_chf: 279.99, quantity: 2, value_chf: 559.98,
  });
  await ajouter({
    name: 'add_to_cart', visitor_id: V2, occurred_at: '2026-06-10T11:30:00Z', received_at: '2026-06-10T11:30:00Z',
    product_id: 134, product_name: 'Lustre globes', category: 'Décorations', variant: 'Amber',
    unit_price_chf: 149, quantity: 1, value_chf: 149,
  });
  await ajouter({ name: 'begin_checkout', visitor_id: V1, occurred_at: '2026-06-10T09:45:00Z', received_at: '2026-06-10T09:45:00Z', cart: panier129, value_chf: 279.99 });
  await ajouter({
    name: 'purchase', visitor_id: V1, occurred_at: '2026-06-10T09:50:00Z', received_at: '2026-06-10T09:50:00Z',
    cart: panier129, value_chf: 279.99, order_ref: 'cs_test_1', dedupe_key: 'purchase:cs_test_1',
  });
  await ajouter({ name: 'page_view', visitor_id: V3, occurred_at: '2026-06-11T23:30:00Z', received_at: '2026-06-11T23:30:00Z', path: '/' });
  // V2 a un panier non vide, jamais acheté : abandonné (date historique)
  await ajouter({
    name: 'cart_snapshot', visitor_id: V2, occurred_at: '2026-06-10T11:31:00Z', received_at: '2026-06-10T11:31:00Z',
    cart: [{ p: 129, n: 'Lampe suspendue', v: '1 lumière', q: 2, u: 279.99 }, { p: 134, n: 'Lustre globes', v: 'Amber', q: 1, u: 149 }],
    value_chf: 708.98,
  });

  // ── Paniers récents (relatifs à maintenant) ──
  const snap = (visitor: string, quand: string, cart: unknown[]) =>
    ajouter({ name: 'cart_snapshot', visitor_id: visitor, occurred_at: quand, received_at: quand, cart });
  const achat = (visitor: string, quand: string, ref: string) =>
    ajouter({ name: 'purchase', visitor_id: visitor, occurred_at: quand, received_at: quand, value_chf: 279.99, order_ref: ref, dedupe_key: `purchase:${ref}`, cart: panier129 });
  const lampe = [{ p: 129, n: 'Lampe suspendue', v: '1 lumière', q: 1, u: 279.99 }];
  const deux = [{ p: 129, n: 'Lampe suspendue', v: '1 lumière', q: 2, u: 279.99 }];

  await snap('visiteur-00000000000V4', heure(3.5), lampe);                         // abandonné
  await snap('visiteur-00000000000V5', heure(3), lampe);                            // acheté ensuite
  await achat('visiteur-00000000000V5', heure(2), 'cs_test_v5');
  await snap('visiteur-00000000000V6', heure(3), lampe);                            // panier vidé ensuite
  await snap('visiteur-00000000000V6', heure(2), []);
  await snap('visiteur-00000000000V7', heure(0.17), lampe);                         // trop récent (10 min)
  await achat('visiteur-00000000000V8', heure(4), 'cs_test_v8');                    // achat AVANT le panier
  await snap('visiteur-00000000000V8', heure(3), deux);                             // abandonné
  // Visiteur inconnu : jamais compté
  await ajouter({ name: 'cart_snapshot', visitor_id: null, occurred_at: heure(3), received_at: heure(3), cart: lampe });
});

afterAll(async () => {
  await db.close();
});

describe('schéma et sécurité', () => {
  it('RLS activée sur analytics_events', async () => {
    const r = await db.query<{ rls: boolean }>(`select relrowsecurity as rls from pg_class where relname = 'analytics_events'`);
    expect(r.rows[0].rls).toBe(true);
  });

  it('aucun droit de lecture ni d’écriture pour anon et authenticated', async () => {
    for (const role of ['anon', 'authenticated']) {
      const r = await db.query<{ lire: boolean; ecrire: boolean }>(
        `select has_table_privilege('${role}', 'analytics_events', 'select') as lire,
                has_table_privilege('${role}', 'analytics_events', 'insert') as ecrire`,
      );
      expect(r.rows[0], role).toEqual({ lire: false, ecrire: false });
    }
  });

  it('fonctions exécutables par service_role uniquement', async () => {
    const r = await db.query<{ anon: boolean; service: boolean }>(
      `select has_function_privilege('anon', 'analytics_series(timestamptz,timestamptz,text,integer)', 'execute') as anon,
              has_function_privilege('service_role', 'analytics_series(timestamptz,timestamptz,text,integer)', 'execute') as service`,
    );
    expect(r.rows[0]).toEqual({ anon: false, service: true });
  });
});

describe('contraintes de saisie', () => {
  const base = () => ({ occurred_at: heure(1), received_at: heure(1) });

  it('refuse un nom d’événement inconnu', async () => {
    await expect(ajouter({ ...base(), name: 'hack', visitor_id: V1 })).rejects.toThrow();
  });

  it('refuse un identifiant visiteur mal formé', async () => {
    await expect(ajouter({ ...base(), name: 'page_view', visitor_id: '<script>', path: '/' })).rejects.toThrow();
  });

  it('refuse une quantité nulle ou un identifiant produit nul', async () => {
    await expect(ajouter({ ...base(), name: 'add_to_cart', visitor_id: V1, product_id: 129, quantity: 0 })).rejects.toThrow();
    await expect(ajouter({ ...base(), name: 'add_to_cart', visitor_id: V1, product_id: 0, quantity: 1 })).rejects.toThrow();
  });

  it('refuse un panier qui n’est pas un tableau', async () => {
    await expect(ajouter({ ...base(), name: 'cart_snapshot', visitor_id: V1, cart: { p: 1 } })).rejects.toThrow();
  });

  it('un même achat (même session Stripe) n’est enregistré qu’une fois', async () => {
    await expect(
      ajouter({ ...base(), name: 'purchase', cart: panier129, dedupe_key: 'purchase:cs_test_1', value_chf: 279.99 }),
    ).rejects.toThrow();
    const r = await db.query(
      `insert into analytics_events (occurred_at, name, dedupe_key, value_chf)
       values (now(), 'purchase', 'purchase:cs_test_1', 279.99) on conflict (dedupe_key) do nothing returning id`,
    );
    expect(r.rows).toHaveLength(0);
  });
});

describe('séries par jour, semaine et mois (fuseau Europe/Zurich)', () => {
  const serie = async (granularite: string) =>
    (await db.query<Record<string, unknown>>(
      `select * from analytics_series($1::timestamptz, $2::timestamptz, $3, 60) order by bucket_start`,
      [JUIN_DEBUT, JUIN_FIN, granularite],
    )).rows.map((r) => ({
      debut: new Date(r.bucket_start as string).toISOString(),
      visiteurs: Number(r.visitors),
      pages: Number(r.page_views),
      ajouts: Number(r.add_to_cart),
      abandons: Number(r.abandoned_carts),
      paiements: Number(r.checkouts_started),
      commandes: Number(r.orders),
      montant: Number(r.revenue_chf),
    }));

  it('par jour : le 10 juin (heure de Zurich) regroupe les événements du 10', async () => {
    const lignes = await serie('day');
    expect(lignes.find((l) => l.debut === JOUR_10)).toEqual({
      debut: JOUR_10, visiteurs: 2, pages: 3, ajouts: 3, abandons: 1, paiements: 1, commandes: 1, montant: 279.99,
    });
  });

  it('par jour : un achat à 01 h 30 (Zurich) du 12 juin tombe bien le 12, pas le 11', async () => {
    const lignes = await serie('day');
    expect(lignes.find((l) => l.debut === JOUR_12)).toMatchObject({ visiteurs: 1, pages: 1 });
    expect(lignes.find((l) => l.debut === '2026-06-10T22:00:00.000Z')).toBeUndefined();
  });

  it('par semaine : la semaine du lundi 8 juin compte les visiteurs distincts', async () => {
    const lignes = await serie('week');
    expect(lignes).toEqual([
      { debut: SEMAINE_8, visiteurs: 3, pages: 4, ajouts: 3, abandons: 1, paiements: 1, commandes: 1, montant: 279.99 },
    ]);
  });

  it('par mois : juin est un seul bucket', async () => {
    const lignes = await serie('month');
    expect(lignes).toEqual([
      { debut: MOIS_JUIN, visiteurs: 3, pages: 4, ajouts: 3, abandons: 1, paiements: 1, commandes: 1, montant: 279.99 },
    ]);
  });

  it('refuse une granularité inconnue', async () => {
    await expect(serie('year')).rejects.toThrow();
  });
});

describe('taux de conversion', () => {
  it('visiteurs ayant acheté / visiteurs de la période', async () => {
    const r = await db.query<{ visitors: unknown; buyers: unknown; conversion_pct: unknown }>(
      'select * from analytics_conversion($1::timestamptz, $2::timestamptz)', [JUIN_DEBUT, JUIN_FIN],
    );
    expect(Number(r.rows[0].visitors)).toBe(3);
    expect(Number(r.rows[0].buyers)).toBe(1);
    expect(Number(r.rows[0].conversion_pct)).toBeCloseTo(33.33, 2);
  });

  it('sans visiteur sur la période : taux vide, pas de division par zéro', async () => {
    const r = await db.query<{ visitors: unknown; conversion_pct: unknown }>(
      'select * from analytics_conversion($1::timestamptz, $2::timestamptz)', ['2001-01-01T00:00:00Z', '2001-01-02T00:00:00Z'],
    );
    expect(Number(r.rows[0].visitors)).toBe(0);
    expect(r.rows[0].conversion_pct).toBeNull();
  });
});

describe('produits ajoutés au panier', () => {
  it('regroupe par produit et variante, avec quantités, prix moyen et valeur', async () => {
    const r = await db.query<Record<string, unknown>>(
      'select * from analytics_products($1::timestamptz, $2::timestamptz)', [JUIN_DEBUT, JUIN_FIN],
    );
    const lignes = r.rows.map((x) => ({
      id: Number(x.product_id), variante: x.variant, ajouts: Number(x.adds), quantite: Number(x.quantity),
      prixMoyen: Number(x.avg_unit_price_chf), valeur: Number(x.value_chf),
    }));
    expect(lignes).toEqual([
      { id: 129, variante: '1 lumière', ajouts: 2, quantite: 3, prixMoyen: 279.99, valeur: 839.97 },
      { id: 134, variante: 'Amber', ajouts: 1, quantite: 1, prixMoyen: 149, valeur: 149 },
    ]);
  });

  it('liste des ajouts du plus récent au plus ancien, avec pagination', async () => {
    const page1 = await db.query<Record<string, unknown>>(
      'select * from analytics_adds($1::timestamptz, $2::timestamptz, 2, 0)', [JUIN_DEBUT, JUIN_FIN],
    );
    const page2 = await db.query<Record<string, unknown>>(
      'select * from analytics_adds($1::timestamptz, $2::timestamptz, 2, 2)', [JUIN_DEBUT, JUIN_FIN],
    );
    expect(page1.rows.map((x) => [Number(x.product_id), Number(x.quantity), Number(x.value_chf)])).toEqual([
      [134, 1, 149],
      [129, 2, 559.98],
    ]);
    expect(page2.rows.map((x) => [Number(x.product_id), Number(x.quantity)])).toEqual([[129, 1]]);
  });
});

describe('paniers abandonnés', () => {
  const fenetre = [heure(24), new Date(Date.now() + 3600_000).toISOString()] as const;

  it('ne compte que les paniers non vides, non achetés et inactifs depuis 60 minutes', async () => {
    const r = await db.query<Record<string, unknown>>(
      'select * from analytics_abandoned_list($1::timestamptz, $2::timestamptz, 60, 50, 0)', [...fenetre],
    );
    // V8 (panier de 2 lampes, plus récent) puis V4 (1 lampe) ; V5, V6 et V7 sont exclus
    expect(r.rows.map((x) => [Number(x.item_count), Number(x.value_chf)])).toEqual([
      [2, 559.98],
      [1, 279.99],
    ]);
  });

  it('la liste ne contient aucun identifiant visiteur', async () => {
    const r = await db.query<Record<string, unknown>>(
      'select * from analytics_abandoned_list($1::timestamptz, $2::timestamptz, 60, 50, 0)', [...fenetre],
    );
    expect(Object.keys(r.rows[0])).not.toContain('visitor_id');
  });

  it('les séries comptent les paniers abandonnés dans leur jour (total cohérent)', async () => {
    const r = await db.query<{ abandons: unknown }>(
      `select sum(abandoned_carts) as abandons from analytics_series($1::timestamptz, $2::timestamptz, 'day', 60)`, [...fenetre],
    );
    expect(Number(r.rows[0].abandons)).toBe(2);
  });
});

describe('conservation des données', () => {
  it('supprime les événements reçus il y a plus de 400 jours, garde les récents', async () => {
    const ancien = new Date(Date.now() - 500 * 86400_000).toISOString();
    await ajouter({ name: 'page_view', visitor_id: V1, occurred_at: ancien, received_at: ancien, path: '/' });
    const avant = await db.query<{ n: unknown }>(`select count(*) as n from analytics_events where received_at < now() - interval '400 days'`);
    expect(Number(avant.rows[0].n)).toBeGreaterThan(0);
    const supprimes = await db.query<{ analytics_purge: unknown }>('select analytics_purge(400) as analytics_purge');
    expect(Number(supprimes.rows[0].analytics_purge)).toBeGreaterThan(0);
    const apres = await db.query<{ n: unknown }>(`select count(*) as n from analytics_events where received_at < now() - interval '400 days'`);
    expect(Number(apres.rows[0].n)).toBe(0);
    const recents = await db.query<{ n: unknown }>('select count(*) as n from analytics_events');
    expect(Number(recents.rows[0].n)).toBeGreaterThan(0);
  });

  it('refuse une conservation inférieure à 30 jours', async () => {
    await expect(db.query('select analytics_purge(10)')).rejects.toThrow();
  });
});
