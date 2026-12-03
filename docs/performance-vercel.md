# Réduire le temps de calcul Vercel (plan Hobby)

## Pourquoi

Le projet a dépassé la limite « Fluid Active CPU » du plan gratuit (pause du 2 décembre 2026).
Le calcul était dépensé à recalculer les pages à chaque visite, et à lancer le proxy pour chaque
fichier statique (photos du catalogue, PDF, flux).

## Ce qui a changé

| Fichier | Changement |
|---|---|
| `app/layout.tsx` | La mise en page ne lit plus les cookies : la plupart des pages sont pré-générées (19 pages de contenu, 78 fiches produits, collections et ensembles). |
| `lib/currency.tsx` | La devise est lue dans le navigateur, après le chargement (cookie `mss-currency`). Le premier rendu affiche le CHF (`DEVISE_AVANT_LECTURE`). |
| `proxy.ts` | Le proxy ne s'exécute plus sur `api/`, `catalog/`, `docs/`, `robots.txt`, `sitemap.xml`, `feed.xml`. |
| `app/products/[id]/page.tsx` | Une fiche pré-générée par produit (`generateStaticParams`). |
| `app/collections/[slug]/collection-grid.tsx` | Le filtre `?g=` est lu après le rendu, pour rester pré-généré. |
| `app/products/[id]/product-client.tsx` | La date de livraison estimée est calculée dans le navigateur (elle était figée au build). |

## Compromis à connaître

- **Devise au premier affichage** : tout le monde voit d'abord le CHF, puis le navigateur passe
  en EUR pour les visiteurs hors Suisse. Le changement dure une fraction de seconde. Pour
  passer le premier affichage en EUR, modifier `DEVISE_AVANT_LECTURE` dans `lib/currency.tsx`.
- **Visiteur sans cookie** (cookies refusés) : EUR, comme avant.
- Le proxy s'exécute toujours sur chaque page visitée (il pose le cookie).

## Vérifier l'effet après la mise en ligne

1. Vercel → Usage : comparer « Fluid Active CPU » et « Image Optimization » sur une semaine.
2. Local : `npm run build`, puis `npx next start -p 3125`. Les pages de contenu et les fiches
   doivent apparaître comme pré-générées dans le résumé du build (○ et ●).
