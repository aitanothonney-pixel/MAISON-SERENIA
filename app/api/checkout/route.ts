import { products, nice99 } from '@/lib/products';
import { reserveStock, releaseReservation } from '@/lib/inventory';
import { isSoldOut } from '@/lib/soldout';
import { identifiantsGaValides } from '@/lib/ga-mp';
import { identifiantVisiteurValide } from '@/lib/analytics/evenements';
import { devisePour, centimesDevise } from '@/lib/devise';

// Runtime Node.js, jamais mis en cache
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STRIPE_API = 'https://api.stripe.com/v1';

// Pièces Bubble en promo -30%
const BUBBLE_IDS = [2, 6, 7, 8, 9, 10, 12, 13, 22];
const isBubble = (id: number) => BUBBLE_IDS.includes(id);

const BUNDLES = [
  { canape: 10, fauteuil: 2 },
  { canape: 13, fauteuil: 6 },
  { canape: 22, fauteuil: 8 },
];
const BUNDLE_PRICE = 2778;
const GIFT_TABLEAU_PRICE = 67; // tableau 50×70 offert avec un ensemble

const FREE_SHIPPING_THRESHOLD = 40;
const SHIPPING_FEE = 4.9;

// Appel direct à l'API Stripe via fetch (pas de SDK) — le plus robuste en serverless.
async function stripeRequest(path: string, key: string, params?: Record<string, string>) {
  const res = await fetch(`${STRIPE_API}${path}`, {
    method: params ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Stripe HTTP ${res.status}`);
  }
  return data;
}

// Vérifie que la clé est exploitable (pas de caractères non-ASCII issus d'un copier-coller tronqué).
function validateKey(raw: string | undefined): { key?: string; error?: string } {
  if (!raw) return { error: 'Clé Stripe absente.' };
  const key = raw.trim();
  // Une clé Stripe ne contient que des lettres, chiffres et « _ ». Tout autre caractère
  // (ex. « … » d'une clé copiée tronquée) est invalide.
  if (!/^[A-Za-z0-9_]+$/.test(key)) {
    return { error: 'La clé secrète Stripe contient des caractères invalides (elle a probablement été copiée tronquée avec « … »). Recopiez la clé complète depuis Stripe.' };
  }
  if (key.length < 100) {
    return { error: 'La clé secrète Stripe semble incomplète. Recopiez la clé complète depuis Stripe.' };
  }
  return { key };
}

// Diagnostic : teste la présence de la clé ET la connexion réelle à Stripe.
export async function GET() {
  const { key, error } = validateKey(process.env.STRIPE_SECRET_KEY);
  if (!key) return Response.json({ stripeConfigured: false, keyError: error });
  try {
    const bal = await stripeRequest('/balance', key);
    return Response.json({ stripeConfigured: true, ping: 'ok', livemode: bal.livemode });
  } catch (e) {
    return Response.json({ stripeConfigured: true, ping: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

export async function POST(req: Request) {
  const { key, error: keyError } = validateKey(process.env.STRIPE_SECRET_KEY);
  if (!key) return Response.json({ error: 'config', message: keyError }, { status: 500 });

  let body: { items?: { id: number; qty: number; size?: string }[]; promo?: boolean; ga?: unknown; visiteur?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Requête invalide' }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  const cart = rawItems
    .map((it) => {
      const product = products.find((p) => p.id === Number(it.id));
      if (!product) return null;
      const qty = Math.max(1, Math.min(20, Math.floor(Number(it.qty) || 1)));
      // Prix selon la taille choisie si le produit en propose, sinon prix de base (Bubble -30%)
      const sizeMatch = product.sizes && it.size ? product.sizes.find((s) => s.label === it.size) : undefined;
      const unit = sizeMatch ? sizeMatch.price : isBubble(product.id) ? nice99(Math.round(product.price * 0.7)) : product.price;
      const label = sizeMatch ? `${product.name} — ${sizeMatch.label}` : product.name;
      return { product, qty, unit, label, size: sizeMatch?.label };
    })
    .filter(Boolean) as { product: typeof products[0]; qty: number; unit: number; label: string; size?: string }[];

  // Identifiants GA4 : transmis seulement si le client a accepté la mesure (sinon null)
  const ga = identifiantsGaValides(body.ga);

  if (cart.length === 0) return Response.json({ error: 'Panier vide' }, { status: 400 });

  // Produits en rupture (liste dans lib/soldout.ts) : aucun paiement n'est lancé.
  const soldOutLines = cart.filter((x) => isSoldOut(x.product.id));
  if (soldOutLines.length > 0) {
    return Response.json(
      {
        error: 'out_of_stock',
        unavailable: soldOutLines.map((x) => ({
          legacy_id: x.product.id,
          size: null,
          sku: null,
          requested: x.qty,
          available: 0,
          name: x.product.name,
        })),
      },
      { status: 409 },
    );
  }

  // Jeton de réservation, transmis à Stripe (metadata) pour la Phase 5 (webhook).
  const reservationToken = `rsv_${globalThis.crypto.randomUUID()}`;

  try {
    // ── Réservation de stock AVANT paiement ──────────────────────────────────
    // Sans effet si le suivi de stock n'est pas activé (variante active = false
    // ou Supabase non configuré) : le checkout reste identique à aujourd'hui.
    const reservation = await reserveStock(
      rawItems.map((it) => ({
        legacy_id: Number(it.id),
        size: it.size ?? null,
        qty: Math.max(1, Math.min(20, Math.floor(Number(it.qty) || 1))),
      })),
      reservationToken,
    );
    if (!reservation.ok) {
      const unavailable = reservation.unavailable.map((u) => ({
        ...u,
        name: products.find((p) => p.id === u.legacy_id)?.name ?? null,
      }));
      return Response.json({ error: 'out_of_stock', unavailable }, { status: 409 });
    }

    // Recalcul sécurisé côté serveur
    const subtotal = cart.reduce((s, x) => s + x.unit * x.qty, 0);
    const qtyOf = (id: number) => cart.find((x) => x.product.id === id)?.qty ?? 0;
    const unitOf = (id: number) => cart.find((x) => x.product.id === id)?.unit ?? 0;
    let totalPacks = 0;
    const pairDiscount = BUNDLES.reduce((s, b) => {
      const packs = Math.min(qtyOf(b.canape), qtyOf(b.fauteuil));
      totalPacks += packs;
      if (packs === 0) return s;
      const pair = unitOf(b.canape) + unitOf(b.fauteuil);
      return s + packs * Math.max(0, pair - BUNDLE_PRICE);
    }, 0);
    // Tableau 50×70 offert : un par ensemble présent
    const giftQty = rawItems
      .filter((it) => {
        const p = products.find((pp) => pp.id === Number(it.id));
        return p?.name.includes('Tableau') && it.size === '50×70 cm';
      })
      .reduce((sum, it) => sum + Math.max(1, Math.min(20, Math.floor(Number(it.qty) || 1))), 0);
    const giftDiscount = Math.min(totalPacks, giftQty) * GIFT_TABLEAU_PRICE;
    const packDiscount = pairDiscount + giftDiscount;
    const afterPack = subtotal - packDiscount;
    const welcomeDiscount = body.promo && afterPack > 0 ? afterPack * 0.1 : 0;
    const merchandise = afterPack - welcomeDiscount;
    const shipping = merchandise > 0 && merchandise < FREE_SHIPPING_THRESHOLD ? SHIPPING_FEE : 0;

    // On répartit les remises (pack + membre) proportionnellement dans les prix
    const factor = subtotal > 0 ? merchandise / subtotal : 1;

    // Devise de paiement : euros hors Suisse, CHF en Suisse (même règle que l'affichage).
    const devise = devisePour(req.headers.get('cookie'));

    // Origine de la requête : sert aux URLs de retour ET à rendre les images
    // produit absolues (les images du catalogue sont servies en local /catalog/…,
    // or Stripe exige des URLs absolues).
    const origin = req.headers.get('origin') || process.env.NEXT_PUBLIC_SITE_URL || 'https://maison-serenia.com';
    const absImg = (src: string) => (src.startsWith('http') ? src : `${origin}${src}`);

    const params: Record<string, string> = {
      mode: 'payment',
      'phone_number_collection[enabled]': 'true',
      locale: 'fr',
      // Jeton de réservation : lu par le webhook (Phase 5) pour consommer/libérer le stock.
      'metadata[reservation_token]': reservationToken,
      'payment_intent_data[metadata][reservation_token]': reservationToken,
    };

    cart.forEach((x, i) => {
      params[`line_items[${i}][quantity]`] = String(x.qty);
      params[`line_items[${i}][price_data][currency]`] = devise.toLowerCase();
      params[`line_items[${i}][price_data][unit_amount]`] = String(centimesDevise(x.unit * factor, devise));
      params[`line_items[${i}][price_data][product_data][name]`] = x.label;
      const img = x.product.images[0];
      if (img) params[`line_items[${i}][price_data][product_data][images][0]`] = absImg(img);
    });

    // Frais de livraison en ligne séparée si applicable
    if (shipping > 0) {
      const i = cart.length;
      params[`line_items[${i}][quantity]`] = '1';
      params[`line_items[${i}][price_data][currency]`] = devise.toLowerCase();
      params[`line_items[${i}][price_data][unit_amount]`] = String(centimesDevise(shipping, devise));
      params[`line_items[${i}][price_data][product_data][name]`] = 'Frais de livraison';
    }

    ['CH', 'FR', 'DE', 'IT', 'AT', 'BE', 'LU'].forEach((c, i) => {
      params[`shipping_address_collection[allowed_countries][${i}]`] = c;
    });

    // Mesure GA4 du paiement (webhook Stripe) : uniquement si le client a accepté la mesure.
    // Les articles sont joints avec leur prix réellement facturé (remises comprises).
    if (ga) {
      params['metadata[ga_client_id]'] = ga.client_id;
      if (ga.session_id) params['metadata[ga_session_id]'] = ga.session_id;
      const articlesGa = JSON.stringify(
        cart.map((x) => ({ i: x.product.id, v: x.size ?? '', q: x.qty, p: centimesDevise(x.unit * factor, devise) })),
      );
      // Limite Stripe : 500 caractères par valeur de metadata
      if (articlesGa.length <= 480) params['metadata[ga_items]'] = articlesGa;
    }

    // Suivi interne (tableau de bord) : identifiant anonyme du visiteur, seulement s'il a accepté le suivi.
    // Métadonnée uniquement : le paiement lui-même est inchangé.
    const visiteur = identifiantVisiteurValide(body.visiteur);
    if (visiteur) params['metadata[ms_visiteur]'] = visiteur;

    // Pas d'identifiant de session dans l'URL de retour : elle ne sert plus à rien ici
    params['success_url'] = `${origin}/commande/succes`;
    params['cancel_url'] = `${origin}/?panier=annule`;

    const session = await stripeRequest('/checkout/sessions', key, params);
    return Response.json({ url: session.url });
  } catch (err) {
    // La création Stripe a échoué : on libère la réservation éventuelle (best-effort).
    await releaseReservation(reservationToken).catch(() => {});
    console.error('Stripe checkout error:', err);
    return Response.json({ error: 'checkout_failed', message: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
