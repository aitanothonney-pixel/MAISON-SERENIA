# Suivi e-commerce Google Analytics 4 (GA4)

## Ce qui est mesuré, et quand

| Événement | Déclenché quand | Envoyé par |
|---|---|---|
| `view_item` | une fiche produit s'ouvre | navigateur |
| `add_to_cart` | « Ajouter au panier » | navigateur |
| `remove_from_cart` | article supprimé, ou quantité diminuée | navigateur |
| `view_cart` | le tiroir panier s'ouvre (une fois par ouverture) | navigateur |
| `begin_checkout` | « Passer au paiement » | navigateur |
| `purchase` | Stripe confirme le paiement (webhook), une seule fois par commande | serveur |

- Montants en **CHF**, aux prix réels (taille choisie, remise Bubble −30 %, remise de bienvenue, livraison).
- `purchase` n'est **pas** envoyé depuis la page de retour : le serveur le mesure au moment où Stripe confirme le paiement. Une commande est donc comptée même si le client ferme la page, et jamais deux fois (marqueur posé sur le paiement Stripe).

## Consentement et confidentialité

- Rien n'est chargé ni envoyé sans « Tout accepter ». Sans consentement, aucune requête vers Google.
- « Refuser » après avoir accepté coupe la mesure dans la page et efface les cookies `_ga*`.
- Google Signals et la personnalisation publicitaire sont désactivés.
- Aucune donnée personnelle n'est envoyée : ni nom, ni e-mail, ni adresse, ni téléphone. Seuls partent les produits (identifiant, nom, catégorie, taille, prix), les montants et des identifiants techniques GA.
- Si le client a refusé la mesure, son achat n'est pas envoyé à GA4 (il reste bien sûr dans Stripe et dans vos commandes).
- Stripe reçoit l'identifiant GA du navigateur, en métadonnée de la session de paiement, seulement si le client a accepté. Il sert à rattacher la commande à la visite.

## Où renseigner les identifiants

| Variable | Valeur | Où la trouver | Où la mettre |
|---|---|---|---|
| `NEXT_PUBLIC_GA_ID` | `G-XXXXXXXXXX` (identifiant de mesure) | GA4 → Administration → Flux de données → votre flux Web | Vercel → Project → Settings → Environment Variables (Production, et Preview pour les tests) ; en local : `.env.local` |
| `GA4_API_SECRET` | secret API Measurement Protocol | GA4 → Administration → Flux de données → votre flux Web → « Secrets API Measurement Protocol » → Créer | Vercel, même endroit. **Jamais** préfixé par `NEXT_PUBLIC_` : c'est un secret serveur |
| `GA4_DEBUG` | `1` (facultatif) | — | Uniquement sur un environnement de test : les achats serveur apparaissent alors dans DebugView |

Après chaque modification de variable, **redéployez** le site : les variables `NEXT_PUBLIC_` sont intégrées au moment du build.

## Tester chaque événement dans DebugView

1. Dans GA4, ouvrez **Configurer → DebugView** (ou Administration selon l'interface).
2. Ouvrez le site avec `?ga_debug=1` ajouté à l'adresse (ex. `https://maison-serenia.com/products/129?ga_debug=1`), puis cliquez « Tout accepter ». Vous pouvez aussi utiliser l'extension Chrome « Google Analytics Debugger ».
3. Faites les actions suivantes et vérifiez l'événement dans la chronologie :

| Action | Événement attendu | À vérifier |
|---|---|---|
| Ouvrir la fiche de la lampe 129 | `view_item` | `item_variant` = « 1 lumière », `currency` = CHF, `value` = prix CHF |
| Cliquer « Ajouter au panier » | `add_to_cart` | `value` = prix unitaire × quantité |
| Cliquer l'icône panier | `view_cart` | un seul événement par ouverture |
| Cliquer « Diminuer » puis « Supprimer » | `remove_from_cart` | `quantity` = unités retirées |
| Cliquer « Passer au paiement » | `begin_checkout` | `value` = total affiché (livraison comprise) |
| Payer une commande de test | `purchase` | `transaction_id` = identifiant de session Stripe (`cs_test_…`), `value` = montant payé, `shipping` = livraison |

Le site affiche en euros pour les visiteurs hors Suisse : les événements restent en CHF, comme le compte GA4.

### Tester l'achat (`purchase`)

- Utilisez les clés Stripe **de test** (`sk_test_…`) sur un environnement Preview, avec `GA4_DEBUG=1`, et le webhook Stripe de cet environnement (événement `checkout.session.completed`). Carte de test : `4242 4242 4242 4242`, date future, CVC quelconque.
- L'achat apparaît dans DebugView. Si ce n'est pas le cas, il apparaît dans **Temps réel** après quelques minutes. Les logs Vercel affichent les lignes `[ga4]` en cas d'échec.
- Le mode DebugView pour les événements serveur (`debug_mode`) n'a pas pu être vérifié auprès de Google depuis l'environnement de développement : à confirmer au premier test.

## Limites à connaître

- Google Analytics ne compte que les commandes des clients qui ont accepté la mesure. Stripe et vos commandes restent complets.
- Si l'envoi à GA4 échoue au moment du paiement, l'erreur est journalisée (`[ga4]`) et la commande suit son cours. Elle n'est pas renvoyée automatiquement, sauf si Stripe rejoue l'événement.

## Texte à ajouter à la politique de confidentialité (à faire valider)

> **Mesure d'audience (Google Analytics 4).** Avec votre accord, nous utilisons Google Analytics 4 pour mesurer la fréquentation du site et le parcours d'achat (produits consultés, panier, commandes). Google Analytics ne reçoit aucune donnée permettant de vous identifier : ni nom, ni adresse e-mail, ni adresse postale. Les signaux Google et la personnalisation publicitaire sont désactivés. Vous pouvez refuser à tout moment via le bandeau cookies.
>
> **Paiement.** Stripe traite les paiements. Si vous avez accepté la mesure d'audience, Stripe reçoit aussi un identifiant de mesure Google Analytics, afin de rattacher votre commande à votre visite.
</content>
