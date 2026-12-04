'use client';

// Tableau de bord e-commerce (administration). Toutes les données viennent de
// /api/admin/analytics, réservée aux administrateurs connectés. Rien n'est stocké
// dans le navigateur, et aucune donnée personnelle n'est affichée.

import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Bilan } from '@/lib/analytics/bilan';

type Granularite = 'day' | 'week' | 'month';
type Mesure = 'visiteurs' | 'ajoutsPanier' | 'paniersAbandonnes' | 'paiementsCommences' | 'commandes' | 'montantChf';

const GRANULARITES: { cle: Granularite; libelle: string }[] = [
  { cle: 'day', libelle: 'Jour' },
  { cle: 'week', libelle: 'Semaine' },
  { cle: 'month', libelle: 'Mois' },
];

const MESURES: { cle: Mesure; libelle: string }[] = [
  { cle: 'visiteurs', libelle: 'Visiteurs' },
  { cle: 'ajoutsPanier', libelle: 'Ajouts au panier' },
  { cle: 'paniersAbandonnes', libelle: 'Paniers abandonnés' },
  { cle: 'paiementsCommences', libelle: 'Paiements commencés' },
  { cle: 'commandes', libelle: 'Commandes confirmées' },
  { cle: 'montantChf', libelle: 'Montant encaissé (CHF)' },
];

const formatEntier = new Intl.NumberFormat('fr-CH');
const formatMontant = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatDateHeure = new Intl.DateTimeFormat('fr-CH', {
  timeZone: 'Europe/Zurich',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const formatJour = new Intl.DateTimeFormat('fr-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'long', year: 'numeric' });
const libelleJour = (iso: string) => formatJour.format(new Date(`${iso}T12:00:00Z`));
const chf = (v: number) => `${formatMontant.format(v)} CHF`;
const entier = (v: number) => formatEntier.format(v);

interface Etat {
  bilan: Bilan | null;
  erreur: string | null;
  chargement: boolean;
}

const carte = 'bg-white border border-neutral-200 rounded-lg p-4 shadow-sm';
const titre = 'text-[11px] font-semibold uppercase tracking-[0.15em] text-neutral-500 mb-3';
const bouton = (actif: boolean) =>
  `px-3 py-2 text-[12px] font-semibold uppercase tracking-wider rounded border transition-colors ${
    actif ? 'bg-black text-white border-black' : 'bg-white text-neutral-600 border-neutral-200 hover:border-black hover:text-black'
  }`;

export function StatistiquesPanel() {
  const [granularite, setGranularite] = useState<Granularite>('day');
  const [saisieDu, setSaisieDu] = useState('');
  const [saisieAu, setSaisieAu] = useState('');
  const [periode, setPeriode] = useState({ du: '', au: '' });
  const [pageAjouts, setPageAjouts] = useState(1);
  const [pageAbandons, setPageAbandons] = useState(1);
  const [mesure, setMesure] = useState<Mesure>('visiteurs');
  const [actualisations, setActualisations] = useState(0);
  const [etat, setEtat] = useState<Etat>({ bilan: null, erreur: null, chargement: true });
  const [miseAJour, setMiseAJour] = useState<string | null>(null);

  // Chargement des données : seulement dans des rappels asynchrones (pas de setState synchrone)
  useEffect(() => {
    let vivant = true;
    const params = new URLSearchParams({
      granularite,
      pageAjouts: String(pageAjouts),
      pageAbandons: String(pageAbandons),
    });
    if (periode.du) params.set('du', periode.du);
    if (periode.au) params.set('au', periode.au);
    fetch(`/api/admin/analytics?${params.toString()}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!vivant) return;
        if (res.ok) {
          setEtat({ bilan: data as unknown as Bilan, erreur: null, chargement: false });
          setMiseAJour(new Date().toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Zurich' }));
        } else {
          const message =
            typeof data.message === 'string'
              ? data.message
              : res.status === 401
                ? 'Session expirée : rechargez la page pour vous reconnecter.'
                : 'Lecture impossible pour le moment.';
          setEtat({ bilan: null, erreur: message, chargement: false });
        }
      })
      .catch(() => {
        if (vivant) setEtat({ bilan: null, erreur: 'Erreur de connexion.', chargement: false });
      });
    return () => {
      vivant = false;
    };
  }, [granularite, periode, pageAjouts, pageAbandons, actualisations]);

  // Mise à jour automatique toutes les 30 secondes, sans effacer l'écran
  useEffect(() => {
    const minuterie = setInterval(() => setActualisations((n) => n + 1), 30_000);
    return () => clearInterval(minuterie);
  }, []);

  const enChargement = () => setEtat((e) => ({ ...e, chargement: true }));

  const changerGranularite = (g: Granularite) => {
    setGranularite(g);
    setPageAjouts(1);
    setPageAbandons(1);
    enChargement();
  };

  const appliquerPeriode = (e: FormEvent) => {
    e.preventDefault();
    setPeriode({ du: saisieDu, au: saisieAu });
    setPageAjouts(1);
    setPageAbandons(1);
    enChargement();
  };

  const reinitialiserPeriode = () => {
    setSaisieDu('');
    setSaisieAu('');
    setPeriode({ du: '', au: '' });
    setPageAjouts(1);
    setPageAbandons(1);
    enChargement();
  };

  const actualiser = () => {
    enChargement();
    setActualisations((n) => n + 1);
  };

  const { bilan, erreur, chargement } = etat;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold" style={{ fontFamily: 'var(--font-pdp-inter-tight, system-ui, sans-serif)' }}>
            Tableau de bord e-commerce
          </h1>
          {bilan && (
            <p className="text-sm text-neutral-500">
              Du {libelleJour(bilan.periode.du)} au {libelleJour(bilan.periode.au)} · heure de Suisse
            </p>
          )}
          {miseAJour && (
            <p className="text-xs text-neutral-400">Mis à jour à {miseAJour} · actualisation automatique toutes les 30 s</p>
          )}
        </div>
        <button onClick={actualiser} className={`${bouton(false)} flex items-center gap-1.5`} disabled={chargement}>
          <RefreshCw className="w-3.5 h-3.5" /> Actualiser
        </button>
      </header>

      {/* Filtres : jour, semaine, mois, et plage de dates */}
      <section className={carte} aria-label="Filtres">
        <div className="flex flex-wrap items-end gap-6">
          <div>
            <p className={titre}>Regrouper par</p>
            <div className="flex gap-2">
              {GRANULARITES.map((g) => (
                <button key={g.cle} onClick={() => changerGranularite(g.cle)} className={bouton(granularite === g.cle)} aria-pressed={granularite === g.cle}>
                  {g.libelle}
                </button>
              ))}
            </div>
          </div>
          <form onSubmit={appliquerPeriode} className="flex flex-wrap items-end gap-3">
            <label className="text-[12px] text-neutral-600">
              Du
              <input type="date" value={saisieDu} onChange={(e) => setSaisieDu(e.target.value)} className="block mt-1 border border-neutral-200 px-2 py-1.5 text-sm" />
            </label>
            <label className="text-[12px] text-neutral-600">
              Au
              <input type="date" value={saisieAu} onChange={(e) => setSaisieAu(e.target.value)} className="block mt-1 border border-neutral-200 px-2 py-1.5 text-sm" />
            </label>
            <button type="submit" className={bouton(false)}>Appliquer</button>
            {(periode.du || periode.au) && (
              <button type="button" onClick={reinitialiserPeriode} className={bouton(false)}>
                Période par défaut
              </button>
            )}
          </form>
        </div>
        <p className="text-[12px] text-neutral-500 mt-4">
          Par défaut : 30 derniers jours (jour), 12 dernières semaines (semaine), 12 derniers mois (mois). Au maximum 400 jours.
        </p>
      </section>

      {erreur && <div className="border border-red-200 bg-red-50 text-red-700 text-sm p-4 rounded-lg">{erreur}</div>}
      {!bilan && chargement && !erreur && <p className="text-sm text-neutral-500">Chargement…</p>}

      {bilan && (
        <div className={chargement ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {/* Indicateurs */}
          <section className="grid grid-cols-2 md:grid-cols-4 gap-3" aria-label="Indicateurs">
            <Indicateur libelle="Visiteurs" valeur={entier(bilan.resume.visiteurs)} detail={`${entier(bilan.resume.pagesVues)} pages vues`} />
            <Indicateur libelle="Ajouts au panier" valeur={entier(bilan.resume.ajoutsPanier)} />
            <Indicateur libelle="Paniers abandonnés" valeur={entier(bilan.resume.paniersAbandonnes)} />
            <Indicateur libelle="Paiements commencés" valeur={entier(bilan.resume.paiementsCommences)} />
            <Indicateur libelle="Commandes confirmées" valeur={entier(bilan.resume.commandes)} detail={`${entier(bilan.resume.acheteurs)} visiteur(s) suivi(s) ayant acheté`} />
            <Indicateur libelle="Montant encaissé" valeur={chf(bilan.resume.montantChf)} />
            <Indicateur
              libelle="Taux de conversion"
              valeur={bilan.resume.tauxConversion === null ? '—' : `${formatMontant.format(bilan.resume.tauxConversion)} %`}
              detail="Visiteurs ayant acheté ÷ visiteurs"
            />
          </section>

          {/* Graphique */}
          <section className={`${carte} mt-6`} aria-label="Évolution">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className={titre + ' mb-0'}>Évolution</p>
              <select value={mesure} onChange={(e) => setMesure(e.target.value as Mesure)} className="border border-neutral-200 px-2 py-1.5 text-sm bg-white" aria-label="Indicateur affiché">
                {MESURES.map((m) => (
                  <option key={m.cle} value={m.cle}>{m.libelle}</option>
                ))}
              </select>
            </div>
            <Barres serie={bilan.serie} mesure={mesure} />
          </section>

          {/* Détail par période */}
          <section className={`${carte} mt-6 overflow-x-auto`} aria-label="Détail par période">
            <p className={titre}>Détail par période</p>
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-neutral-500">
                <tr>
                  <th className="py-2 pr-3">Période</th>
                  <th className="py-2 pr-3 text-right">Visiteurs</th>
                  <th className="py-2 pr-3 text-right">Pages</th>
                  <th className="py-2 pr-3 text-right">Ajouts</th>
                  <th className="py-2 pr-3 text-right">Abandons</th>
                  <th className="py-2 pr-3 text-right">Paiements</th>
                  <th className="py-2 pr-3 text-right">Commandes</th>
                  <th className="py-2 text-right">Montant</th>
                </tr>
              </thead>
              <tbody>
                {bilan.serie.map((l) => (
                  <tr key={l.debut} className="border-t border-neutral-100">
                    <td className="py-2 pr-3 whitespace-nowrap">{l.libelle}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{entier(l.visiteurs)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{entier(l.pagesVues)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{entier(l.ajoutsPanier)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{entier(l.paniersAbandonnes)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{entier(l.paiementsCommences)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{entier(l.commandes)}</td>
                    <td className="py-2 text-right tabular-nums">{chf(l.montantChf)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Produits ajoutés au panier */}
          <section className={`${carte} mt-6 overflow-x-auto`} aria-label="Produits ajoutés au panier">
            <p className={titre}>Produits ajoutés au panier</p>
            {bilan.produits.length === 0 ? (
              <p className="text-sm text-neutral-500">Aucun ajout au panier sur cette période.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="py-2 pr-3">Produit</th>
                    <th className="py-2 pr-3">Variante</th>
                    <th className="py-2 pr-3 text-right">Ajouts</th>
                    <th className="py-2 pr-3 text-right">Quantité</th>
                    <th className="py-2 pr-3 text-right">Prix moyen</th>
                    <th className="py-2 text-right">Valeur</th>
                  </tr>
                </thead>
                <tbody>
                  {bilan.produits.map((p, i) => (
                    <tr key={`${p.produitId}-${p.variante}-${i}`} className="border-t border-neutral-100">
                      <td className="py-2 pr-3">{p.nom}</td>
                      <td className="py-2 pr-3 text-neutral-500">{p.variante ?? '—'}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{entier(p.ajouts)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{entier(p.quantite)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{chf(p.prixMoyenChf)}</td>
                      <td className="py-2 text-right tabular-nums">{chf(p.valeurChf)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Ajouts au panier, avec date et heure */}
          <section className={`${carte} mt-6 overflow-x-auto`} aria-label="Ajouts au panier">
            <p className={titre}>Ajouts au panier, date et heure</p>
            {bilan.ajouts.lignes.length === 0 ? (
              <p className="text-sm text-neutral-500">Aucun ajout sur cette page.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="py-2 pr-3">Date et heure</th>
                    <th className="py-2 pr-3">Produit</th>
                    <th className="py-2 pr-3">Variante</th>
                    <th className="py-2 pr-3 text-right">Quantité</th>
                    <th className="py-2 pr-3 text-right">Prix unitaire</th>
                    <th className="py-2 text-right">Valeur</th>
                  </tr>
                </thead>
                <tbody>
                  {bilan.ajouts.lignes.map((a, i) => (
                    <tr key={`${a.quand}-${i}`} className="border-t border-neutral-100">
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDateHeure.format(new Date(a.quand))}</td>
                      <td className="py-2 pr-3">{a.nom}</td>
                      <td className="py-2 pr-3 text-neutral-500">{a.variante ?? '—'}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{entier(a.quantite)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{chf(a.prixUnitaireChf)}</td>
                      <td className="py-2 text-right tabular-nums">{chf(a.valeurChf)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Pagination
              page={bilan.ajouts.page}
              aSuivante={bilan.ajouts.aSuivante}
              surChangement={(p) => {
                setPageAjouts(p);
                enChargement();
              }}
            />
          </section>

          {/* Paniers abandonnés (sans identifiant visiteur) */}
          <section className={`${carte} mt-6 overflow-x-auto`} aria-label="Paniers abandonnés">
            <p className={titre}>Paniers abandonnés</p>
            <p className="text-[12px] text-neutral-500 mb-3">Panier non vide, sans changement depuis 60 minutes, sans achat ensuite.</p>
            {bilan.abandons.lignes.length === 0 ? (
              <p className="text-sm text-neutral-500">Aucun panier abandonné sur cette page.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="py-2 pr-3">Dernière action</th>
                    <th className="py-2 pr-3">Articles</th>
                    <th className="py-2 text-right">Valeur</th>
                  </tr>
                </thead>
                <tbody>
                  {bilan.abandons.lignes.map((p, i) => (
                    <tr key={`${p.derniereAction}-${i}`} className="border-t border-neutral-100 align-top">
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDateHeure.format(new Date(p.derniereAction))}</td>
                      <td className="py-2 pr-3">
                        {p.articles.map((a, j) => (
                          <div key={j}>
                            {a.quantite} × {a.nom}
                            {a.variante ? ` (${a.variante})` : ''}
                          </div>
                        ))}
                      </td>
                      <td className="py-2 text-right tabular-nums">{chf(p.valeurChf)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Pagination
              page={bilan.abandons.page}
              aSuivante={bilan.abandons.aSuivante}
              surChangement={(p) => {
                setPageAbandons(p);
                enChargement();
              }}
            />
          </section>

          {/* Notes de lecture */}
          <section className="mt-6 text-[12px] text-neutral-500 space-y-1" aria-label="Notes">
            {bilan.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
            <p>Données calculées à {formatDateHeure.format(new Date(bilan.genere))}.</p>
          </section>
        </div>
      )}
    </div>
  );
}

function Indicateur({ libelle, valeur, detail }: { libelle: string; valeur: string; detail?: string }) {
  return (
    <div className={carte}>
      <p className="text-[11px] uppercase tracking-wider text-neutral-500">{libelle}</p>
      <p className="text-2xl font-semibold tabular-nums mt-1">{valeur}</p>
      {detail && <p className="text-[12px] text-neutral-500 mt-1">{detail}</p>}
    </div>
  );
}

// Graphique en barres : une barre par période, la hauteur suit la valeur de l'indicateur choisi
function Barres({ serie, mesure }: { serie: Bilan['serie']; mesure: Mesure }) {
  const valeurs = serie.map((l) => Number(l[mesure]) || 0);
  const max = Math.max(1, ...valeurs);
  const formater = (v: number) => (mesure === 'montantChf' ? chf(v) : entier(v));
  if (serie.length === 0) return <p className="text-sm text-neutral-500">Aucune donnée sur la période.</p>;
  return (
    <div className="flex items-end gap-[3px] h-40" role="img" aria-label={`${MESURES.find((m) => m.cle === mesure)?.libelle} par période`}>
      {serie.map((l, i) => (
        <div key={l.debut} className="flex-1 h-full flex flex-col justify-end" title={`${l.libelle} : ${formater(valeurs[i])}`}>
          <div className="w-full max-w-[32px] mx-auto bg-black/80 hover:bg-black rounded-t-sm" style={{ height: `${(valeurs[i] / max) * 100}%`, minHeight: valeurs[i] > 0 ? 2 : 0 }} />
        </div>
      ))}
    </div>
  );
}

function Pagination({ page, aSuivante, surChangement }: { page: number; aSuivante: boolean; surChangement: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between mt-4 text-[12px]">
      <button type="button" onClick={() => surChangement(page - 1)} disabled={page <= 1} className={`${bouton(false)} disabled:opacity-40`}>
        Plus récents
      </button>
      <span className="text-neutral-500">Page {page}</span>
      <button type="button" onClick={() => surChangement(page + 1)} disabled={!aSuivante} className={`${bouton(false)} disabled:opacity-40`}>
        Plus anciens
      </button>
    </div>
  );
}
