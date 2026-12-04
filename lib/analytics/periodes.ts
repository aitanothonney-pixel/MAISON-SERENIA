// ============================================================================
// Suivi e-commerce — périodes du tableau de bord : jour, semaine, mois.
//
// Calendrier de Zurich (heure d'été et d'hiver). Module PUR.
// Les bornes sont envoyées à la base sous forme d'instants (UTC) : la base
// regroupe les événements dans le même fuseau, donc les jours ne se décalent pas.
// ============================================================================

export type Granularite = 'day' | 'week' | 'month';
export const GRANULARITES: readonly Granularite[] = ['day', 'week', 'month'];
export const FUSEAU = 'Europe/Zurich';
export const JOURS_MAX = 400;

export interface Periode {
  granularite: Granularite;
  du: string; // premier jour inclus, AAAA-MM-JJ (heure de Zurich)
  au: string; // dernier jour inclus, AAAA-MM-JJ
  debut: Date; // instant de début (00 h 00 à Zurich le jour « du »)
  fin: Date; // instant de fin, exclu (00 h 00 à Zurich le lendemain de « au »)
}

export interface ErreurPeriode {
  erreur: string;
}

const REGEX_DATE = /^\d{4}-\d{2}-\d{2}$/;

const formatteurZurich = new Intl.DateTimeFormat('en-GB', {
  timeZone: FUSEAU,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface PartiesZurich {
  annee: number;
  mois: number;
  jour: number;
  heure: number;
  minute: number;
  seconde: number;
}

export function partiesZurich(instant: Date): PartiesZurich {
  const p: Record<string, string> = {};
  for (const x of formatteurZurich.formatToParts(instant)) p[x.type] = x.value;
  return {
    annee: Number(p.year),
    mois: Number(p.month),
    jour: Number(p.day),
    heure: Number(p.hour) % 24,
    minute: Number(p.minute),
    seconde: Number(p.second),
  };
}

// Décalage de Zurich par rapport à UTC, en minutes (60 l'hiver, 120 l'été)
function decalageMinutes(instant: Date): number {
  const p = partiesZurich(instant);
  const localMs = Date.UTC(p.annee, p.mois - 1, p.jour, p.heure, p.minute, p.seconde);
  const ms = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((localMs - ms) / 60_000);
}

// Instant de 00 h 00 à Zurich pour une date donnée (tient compte du passage d'heure)
export function instantZurich(annee: number, mois: number, jour: number): Date {
  const utc = Date.UTC(annee, mois - 1, jour);
  const premier = utc - decalageMinutes(new Date(utc)) * 60_000;
  return new Date(utc - decalageMinutes(new Date(premier)) * 60_000);
}

// Début du bucket (jour, semaine ISO commençant le lundi, ou mois) qui contient l'instant
export function debutBucket(instant: Date, granularite: Granularite): Date {
  const p = partiesZurich(instant);
  if (granularite === 'month') return instantZurich(p.annee, p.mois, 1);
  if (granularite === 'day') return instantZurich(p.annee, p.mois, p.jour);
  const decalageLundi = (new Date(Date.UTC(p.annee, p.mois - 1, p.jour)).getUTCDay() + 6) % 7;
  return instantZurich(p.annee, p.mois, p.jour - decalageLundi);
}

// Bucket suivant
export function bucketSuivant(debut: Date, granularite: Granularite): Date {
  const p = partiesZurich(debut);
  if (granularite === 'month') return instantZurich(p.annee, p.mois + 1, 1);
  if (granularite === 'week') return instantZurich(p.annee, p.mois, p.jour + 7);
  return instantZurich(p.annee, p.mois, p.jour + 1);
}

// Liste des débuts de bucket couvrant [debut, fin[ (garde-fou : 1 000 buckets au plus)
export function clesBuckets(debut: Date, fin: Date, granularite: Granularite): Date[] {
  const cles: Date[] = [];
  let courant = debutBucket(debut, granularite);
  while (courant.getTime() < fin.getTime() && cles.length < 1000) {
    cles.push(courant);
    courant = bucketSuivant(courant, granularite);
  }
  return cles;
}

// ── Dates au format AAAA-MM-JJ ──────────────────────────────────────────────

export function dateValide(iso: string): boolean {
  if (!REGEX_DATE.test(iso)) return false;
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

export function ajouterJours(iso: string, n: number): string {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j + n));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function isoZurich(instant: Date): string {
  const p = partiesZurich(instant);
  return `${p.annee}-${String(p.mois).padStart(2, '0')}-${String(p.jour).padStart(2, '0')}`;
}

const versTuple = (iso: string): [number, number, number] => {
  const [a, m, j] = iso.split('-').map(Number);
  return [a, m, j];
};

// Période par défaut selon la granularité : 30 jours, 12 semaines, 12 mois
function dateDebutParDefaut(au: string, granularite: Granularite): string {
  if (granularite === 'day') return ajouterJours(au, -29);
  if (granularite === 'week') {
    const lundi = isoZurich(debutBucket(instantZurich(...versTuple(au)), 'week'));
    return ajouterJours(lundi, -77);
  }
  const p = partiesZurich(instantZurich(...versTuple(au)));
  const total = p.annee * 12 + (p.mois - 1) - 11;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

const formatteurJour = new Intl.DateTimeFormat('fr-CH', { timeZone: FUSEAU, weekday: 'short', day: 'numeric', month: 'short' });
const formatteurSemaine = new Intl.DateTimeFormat('fr-CH', { timeZone: FUSEAU, day: 'numeric', month: 'short' });
const formatteurMois = new Intl.DateTimeFormat('fr-CH', { timeZone: FUSEAU, month: 'long', year: 'numeric' });

// Libellé court d'un bucket, en français
export function libelleBucket(debut: Date, granularite: Granularite): string {
  if (granularite === 'month') return formatteurMois.format(debut);
  if (granularite === 'week') return `Semaine du ${formatteurSemaine.format(debut)}`;
  return formatteurJour.format(debut);
}

// Lit les paramètres d'URL (granularite, du, au) et renvoie la période, ou une erreur.
export function parserPeriode(params: URLSearchParams, maintenant: Date): Periode | ErreurPeriode {
  const brute = params.get('granularite') ?? 'day';
  if (!(GRANULARITES as readonly string[]).includes(brute)) return { erreur: 'granularité inconnue' };
  const granularite = brute as Granularite;

  const au = params.get('au') ?? isoZurich(maintenant);
  if (!dateValide(au)) return { erreur: 'date de fin invalide' };
  const duBrut = params.get('du');
  if (duBrut !== null && !dateValide(duBrut)) return { erreur: 'date de début invalide' };
  const du = duBrut ?? dateDebutParDefaut(au, granularite);
  if (du > au) return { erreur: 'la date de début est après la date de fin' };

  const debut = instantZurich(...versTuple(du));
  const fin = instantZurich(...versTuple(ajouterJours(au, 1)));
  const jours = (fin.getTime() - debut.getTime()) / 86_400_000;
  if (jours > JOURS_MAX) return { erreur: `période limitée à ${JOURS_MAX} jours` };

  return { granularite, du, au, debut, fin };
}
