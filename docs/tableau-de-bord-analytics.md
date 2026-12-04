# Tableau de bord e-commerce (suivi interne)

Un suivi de parcours d'achat hébergé chez vous, dans votre base Supabase, sans Shopify.
Il s'ajoute à Google Analytics 4 (qui reste inchangé) et ne modifie ni le design de la boutique
ni le fonctionnement du paiement.

Page : **/gestion/statistiques** (réservée aux administrateurs, onglet « Statistiques »).

## Ce qui est mesuré

| Indicateur | Définition |
|---|---|
| Visiteurs | Identifiants distincts ayant accepté le suivi et consulté une page |
| Pages vues | Nombre de pages consultées par les visiteurs suivis |
| Ajouts au panier | Chaque ajout : produit, variante, prix unitaire, quantité, date et heure |
| Produits ajoutés | Regroupement par produit et variante : nombre d'ajouts, quantité, prix moyen, valeur |
| Paniers abandonnés | Panier non vide, sans changement depuis 60 minutes, sans achat ensuite |
| Paiements commencés | Nombre de fois où le paiement a été lancé (demande de session Stripe) |
| Commandes confirmées | Paiements confirmés par Stripe, une seule fois par commande |
| Montant encaissé | Somme des commandes confirmées (CHF) |
| Taux de conversion | Visiteurs suivis ayant acheté ÷ visiteurs suivis, sur la période |

Regroupement : **jour**, **semaine** (à partir du lundi) ou **mois**, dans le fuseau **Europe/Zurich**.
Par défaut : 30 derniers jours, 12 dernières semaines, 12 derniers mois. Plage personnalisée
possible, 400 jours au maximum.

## Comment les données circulent

1. Le visiteur accepte le suivi (bandeau cookies). Son navigateur reçoit un identifiant aléatoire.
2. Les pages vues, ajouts, retraits, contenus de panier et débuts de paiement sont envoyés par lots
   à `/api/analytics/collect`, puis écrits dans la table `analytics_events`.
3. Quand Stripe confirme un paiement, le webhook enregistre l'achat (une seule fois, grâce à la
   clé de session Stripe). Un échec du suivi n'empêche jamais la commande.
4. Le tableau de bord lit ces données via des fonctions SQL (`analytics_series`, `analytics_products`,
   `analytics_adds`, `analytics_abandoned_list`, `analytics_conversion`), réservées au serveur.

## Mise en place (une seule fois)

1. **Base** : dans Supabase, ouvrez le SQL Editor, collez le contenu de
   `supabase/migrations/0005_analytics.sql` et exécutez-le. Cette migration crée une table et des
   fonctions ; elle ne modifie aucune table existante.
2. **Variables Vercel** (Settings → Environment Variables), pour Production et Preview :
   - `ADMIN_PASSWORD` : mot de passe de connexion à la gestion (déjà utilisé par l'espace gestion) ;
   - `ADMIN_SESSION_SECRET` : chaîne aléatoire d'au moins 32 caractères, différente du mot de passe
     (si absente, le mot de passe sert de clé de signature, ce qui est moins solide) ;
   - `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` : déjà nécessaires pour les commandes.
3. **Redéploiement** du projet.
4. **Conservation** (recommandé) : planifier la purge des événements de plus de 400 jours, par exemple
   avec `pg_cron`, une fois par semaine :
   `select cron.schedule('purge-analytics', '0 3 * * 0', $$select analytics_purge(400)$$);`

Sans les variables Supabase, le suivi reste silencieux : rien n'est écrit et le tableau de bord
affiche un message clair (« base non configurée »). Rien n'est inventé.

## Vie privée

- **Collecté** : identifiant visiteur aléatoire ; chemin de la page (sans paramètres d'adresse) ;
  produits, variantes, quantités et prix ; date et heure ; montant des commandes ; identifiant
  de session Stripe pour dédoublonner les achats.
- **Jamais collecté** : nom, e-mail, adresse, téléphone, adresse IP (seule une empreinte salée est
  gardée en mémoire, le temps de limiter les tentatives), ni contenu de formulaire.
- **Consentement** : rien n'est envoyé sans acceptation du bandeau cookies. Si le visiteur refuse
  ou retire son accord, son identifiant est effacé du navigateur et les envois en attente sont annulés.
- **Identifiant visiteur** : valable 13 mois. Il est joint à la commande (métadonnée Stripe
  `ms_visiteur`) seulement si le visiteur a accepté le suivi. Il ne contient aucune information
  sur la personne, mais il relie une commande à une visite : à mentionner dans la politique de
  confidentialité (page /confidentialite), qui n'a pas été modifiée ici.
- **Conservation** : 400 jours (`analytics_purge`).
- **Accès** : seuls les administrateurs connectés voient le tableau de bord. Les clients ne voient
  jamais les données des autres.

## Sécurité

- **Tableau de bord** : session signée (cookie httpOnly, secure, sameSite lax, 7 jours). Sans
  session, l'API répond 401. Les réponses ne sont jamais mises en cache. Les pages sont exclues
  des moteurs de recherche.
- **Connexion** : 8 échecs au plus par client sur 15 minutes, puis refus temporaire.
- **Collecte** : seules les requêtes venant du même site sont acceptées ; un lot fait 25 événements
  au plus et 16 Ko au plus ; chaque champ est vérifié et borné ; 120 requêtes par minute et par
  client au maximum. La collecte ne renvoie aucune donnée.
- **Base** : RLS activée sur la table, aucun droit pour les rôles publics (`anon`, `authenticated`),
  fonctions réservées à `service_role`. La clé `service_role` n'est lue que côté serveur.
- **Paiement** : le checkout ajoute une seule métadonnée, et seulement si l'identifiant est valide ;
  le webhook enregistre l'achat après son propre traitement, avec un délai maximal de 4 secondes.

## Limites connues

- Les visiteurs comptés sont ceux qui ont accepté le suivi : le trafic réel est plus élevé.
- Le taux de conversion ne porte que sur les visiteurs suivis. Une commande faite sans acceptation
  compte dans le montant encaissé mais n'est pas rattachée à un visiteur.
- Un visiteur qui change d'appareil ou efface son stockage local est compté à nouveau.
- Les remboursements ne sont pas déduits des montants (le suivi enregistre les paiements confirmés).
- Le consentement est vérifié dans le navigateur : le serveur ne peut pas lire le bandeau. Un client
  modifié pourrait envoyer des événements ; ils sont validés et ne contiennent rien de personnel.
- La limite de débit est tenue en mémoire par instance serveur : elle freine sans être parfaite.
  Pour un blocage strict, ajoutez une règle au pare-feu Vercel.

## Vérifications réalisées

- **SQL** (`tests/analytics-sql.test.ts`, PostgreSQL en mémoire) : contraintes, sécurité (RLS,
  droits), fuseau de Zurich, passage à l'heure d'été, agrégats par jour, semaine et mois, taux de
  conversion, paniers abandonnés, achats dédoublonnés, purge.
- **Logique et routes** (`tests/analytics-*.test.ts`, `tests/limiteur.test.ts`,
  `tests/paiement-suivi.test.ts`) : validation des événements, périodes, bilan, collecte, lecture
  admin, connexion, paiement et webhook (signature, achat unique, panne du suivi).
- **Navigateur** : parcours complet sur un serveur de développement (consentement, identifiant,
  envois, ajout au panier, paiement simulé, refus, connexion, filtres, pagination, limite de
  tentatives).
- **Non testé d'ici** : votre projet Supabase réel, un paiement Stripe en mode test, et le
  déploiement Vercel de production. À vérifier après la mise en place.
