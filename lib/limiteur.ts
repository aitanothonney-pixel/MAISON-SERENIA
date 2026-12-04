// ============================================================================
// Limiteur de débit en mémoire (par instance serveur) et empreinte des clients.
//
// Sert à freiner les tentatives de connexion admin et les envois massifs sur la
// collecte. En mémoire : chaque instance a son propre compteur (limite connue,
// à compléter par une règle du pare-feu Vercel si besoin). Aucune adresse IP n'est
// conservée en clair : seule une empreinte salée est gardée, le temps de la fenêtre.
// ============================================================================

import { createHash, randomBytes } from 'node:crypto';

export interface Limiteur {
  // Ajoute une occurrence et renvoie le total de la fenêtre en cours
  compter(cle: string, maintenantMs?: number): number;
  // Total de la fenêtre en cours, sans l'augmenter
  total(cle: string, maintenantMs?: number): number;
  reinitialiser(cle: string): void;
}

export function creerLimiteur(options: { fenetreMs: number; maxCles?: number }): Limiteur {
  const maxCles = options.maxCles ?? 10_000;
  const compteurs = new Map<string, { debut: number; n: number }>();

  const lire = (cle: string, now: number) => {
    const c = compteurs.get(cle);
    return c && now - c.debut < options.fenetreMs ? c : undefined;
  };

  return {
    compter(cle, maintenantMs = Date.now()) {
      let c = lire(cle, maintenantMs);
      if (!c) {
        // Mémoire bornée : au-delà de maxCles, on repart d'une table vide
        if (compteurs.size >= maxCles) compteurs.clear();
        c = { debut: maintenantMs, n: 0 };
        compteurs.set(cle, c);
      }
      c.n += 1;
      return c.n;
    },
    total(cle, maintenantMs = Date.now()) {
      return lire(cle, maintenantMs)?.n ?? 0;
    },
    reinitialiser(cle) {
      compteurs.delete(cle);
    },
  };
}

const SEL = randomBytes(16).toString('hex');

// Empreinte salée de l'adresse du client (dernière adresse de x-forwarded-for, ajoutée
// par la plateforme). Ne permet pas de retrouver l'adresse ; valable pour ce processus.
export function cleClient(req: Request): string {
  const brut = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? '';
  const adresse = brut.split(',').map((s) => s.trim()).filter(Boolean).at(-1) ?? 'inconnu';
  return createHash('sha256').update(SEL + adresse).digest('hex').slice(0, 32);
}

// Vrai si la requête vient du même site (en-tête Origin = hôte appelé)
export function memeOrigine(req: Request): boolean {
  const origine = req.headers.get('origin');
  const hote = req.headers.get('host');
  if (!origine || !hote) return false;
  try {
    return new URL(origine).host === hote;
  } catch {
    return false;
  }
}
