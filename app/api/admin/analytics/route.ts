// Tableau de bord e-commerce : lecture réservée aux administrateurs connectés.
import { isAdmin } from '@/lib/adminAuth';
import { analyticsConfigure, appelerFonction } from '@/lib/analytics/store';
import { parserPeriode } from '@/lib/analytics/periodes';
import {
  construireBilan,
  type AbandonBrut,
  type AjoutBrut,
  type ConversionBrute,
  type ProduitBrut,
  type SerieBrute,
} from '@/lib/analytics/bilan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TAILLE_PAGE = 50;
// Un panier est « abandonné » s'il est resté inchangé au moins 60 minutes sans achat
const DELAI_PANIER_MIN = 60;

const json = (corps: unknown, statut = 200) =>
  Response.json(corps, { status: statut, headers: { 'Cache-Control': 'no-store' } });

function numeroPage(brut: string | null): number | null {
  if (brut === null) return 1;
  const n = Number(brut);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : null;
}

export async function GET(req: Request): Promise<Response> {
  if (!(await isAdmin())) return json({ error: 'unauthorized' }, 401);
  if (!analyticsConfigure()) {
    return json({ error: 'config', message: 'Suivi indisponible : base de données non configurée.' }, 503);
  }

  const params = new URL(req.url).searchParams;
  const periode = parserPeriode(params, new Date());
  if ('erreur' in periode) return json({ error: 'periode', message: periode.erreur }, 400);
  const pageAjouts = numeroPage(params.get('pageAjouts'));
  const pageAbandons = numeroPage(params.get('pageAbandons'));
  if (pageAjouts === null || pageAbandons === null) {
    return json({ error: 'page', message: 'Numéro de page invalide.' }, 400);
  }

  const p_from = periode.debut.toISOString();
  const p_to = periode.fin.toISOString();
  try {
    const [serie, conversion, produits, ajouts, abandons] = await Promise.all([
      appelerFonction<SerieBrute>('analytics_series', {
        p_from, p_to, p_granularity: periode.granularite, p_delay_min: DELAI_PANIER_MIN,
      }),
      appelerFonction<ConversionBrute>('analytics_conversion', { p_from, p_to }),
      appelerFonction<ProduitBrut>('analytics_products', { p_from, p_to }),
      appelerFonction<AjoutBrut>('analytics_adds', {
        p_from, p_to, p_limit: TAILLE_PAGE, p_offset: (pageAjouts - 1) * TAILLE_PAGE,
      }),
      appelerFonction<AbandonBrut>('analytics_abandoned_list', {
        p_from, p_to, p_delay_min: DELAI_PANIER_MIN, p_limit: TAILLE_PAGE, p_offset: (pageAbandons - 1) * TAILLE_PAGE,
      }),
    ]);
    return json(
      construireBilan({
        periode,
        genere: new Date(),
        serie,
        conversion,
        produits,
        ajouts,
        abandons,
        page: { ajouts: pageAjouts, abandons: pageAbandons },
        taille: TAILLE_PAGE,
      }),
    );
  } catch (e) {
    console.error('[analytics] lecture impossible', e instanceof Error ? e.message : String(e));
    return json({ error: 'lecture', message: 'Lecture impossible pour le moment.' }, 502);
  }
}
