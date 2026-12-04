// Collecte des événements de parcours (navigateur). Route publique, en écriture seule :
// aucune lecture possible, aucune réponse ne contient de donnée. Le navigateur n'envoie
// rien sans consentement (voir lib/analytics-collecte.ts).
import { lotValide, MAX_OCTETS_PAR_LOT } from '@/lib/analytics/evenements';
import { analyticsConfigure, insererEvenements } from '@/lib/analytics/store';
import { cleClient, creerLimiteur, memeOrigine } from '@/lib/limiteur';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Au plus 120 requêtes par minute et par client (un lot part toutes les quelques secondes)
const limiteur = creerLimiteur({ fenetreMs: 60_000 });
const MAX_REQUETES_PAR_MINUTE = 120;

const vide = (statut: number) => new Response(null, { status: statut, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req: Request): Promise<Response> {
  // Même site uniquement : un autre site ne doit pas pouvoir remplir la base
  if (!memeOrigine(req)) return vide(403);
  if (limiteur.compter(cleClient(req)) > MAX_REQUETES_PAR_MINUTE) return vide(429);

  const texte = await req.text();
  if (Buffer.byteLength(texte, 'utf8') > MAX_OCTETS_PAR_LOT) return vide(413);
  let corps: unknown;
  try {
    corps = JSON.parse(texte);
  } catch {
    return vide(400);
  }

  const lignes = lotValide(corps, Date.now());
  if (lignes === null) return vide(400);

  if (lignes.length > 0 && analyticsConfigure()) {
    try {
      await insererEvenements(lignes);
    } catch (e) {
      // Le suivi ne doit jamais gêner la visite : erreur journalisée, réponse neutre
      console.error('[analytics] enregistrement impossible', e instanceof Error ? e.message : String(e));
    }
  }
  return vide(204);
}
