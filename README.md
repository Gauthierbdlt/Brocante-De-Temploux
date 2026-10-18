# Brocante de Temploux

Site responsive pour la Brocante de Temploux avec espace brocanteur, staff et organisation. La vitrine publique reste dans `index.html`; l’espace connecté est servi par `espace.html`.

## Développement local

1. Utiliser Node.js 20.19+ ou 22.12+.
2. Copier `.env.example` vers `.env.local`, puis remplacer les deux valeurs d’exemple par l’URL du projet et la clé publishable fournie.
3. Lancer `npm install`, puis `npm run dev`.
4. Avant la première connexion, appliquer `supabase/migrations/202610180001_init_temploux.sql` depuis l’éditeur SQL du projet Supabase.
5. Dans Supabase > Authentication > URL Configuration, autoriser `http://localhost:5173/espace.html` comme URL de redirection. Ajouter le domaine Cloudflare quand il sera créé.

Le projet URL et la clé `sb_publishable_…` sont des valeurs de configuration destinées au navigateur. La sécurité des données repose sur les politiques RLS de la migration. Ne jamais ajouter une clé `service_role` ou une clé `sb_secret_…` au frontend, à une variable `VITE_…` ou au dépôt.

## Comptes et rôles

Les nouveaux comptes deviennent brocanteurs et doivent fournir prénom, nom, e-mail et téléphone. Après inscription et confirmation de l’adresse, le code brocanteur est généré automatiquement.

Les rôles staff et admin sont attribués par l’organisation, jamais par le formulaire public. Pour créer le premier administrateur :

1. Crée ton compte depuis l’espace du site et confirme l’adresse e-mail si Supabase le demande.
2. Dans Supabase, ouvre **SQL Editor** et exécute la requête ci-dessous en remplaçant l’adresse par celle du compte créé :

```sql
update public.profiles
set role = 'admin'
where lower(email) = lower('adresse-admin@example.be')
returning id, email, role;
```

La requête doit renvoyer une ligne avec le rôle `admin`. Si elle ne renvoie rien, vérifie que l’inscription est terminée, que la migration a été appliquée et que l’adresse correspond à celle du compte. Déconnecte-toi puis reconnecte-toi sur le site pour afficher l’espace d’administration.

Pour accorder le rôle staff, remplacer `admin` par `staff`. Les politiques de lignes RLS limitent les profils, réservations et affectations visibles selon le rôle. Ne modifie pas le rôle à partir du formulaire public : seul l’éditeur SQL Supabase ou un administrateur existant doit l’attribuer.

## Réservations

La migration prépare l’édition 2027, fermée par défaut. L’administrateur ajoute d’abord les zones, leurs adresses et les tarifs confirmés, identifie le circuit réservé aux réservations d’un seul jour, puis peut ouvrir les inscriptions depuis l’espace Zones & stands. Les demandes sont sauvegardées par une fonction SQL atomique qui contrôle la capacité avant insertion. Le stand précis peut ensuite être attribué par l’organisation. Les priorités riverains/anciens exposants ne sont pas automatisées dans cette version; l’équipe doit les appliquer lors de l’examen des demandes.

Le paiement n’est pas activé. Les réservations restent au statut « demande envoyée » jusqu’à mise à jour par un administrateur. Aucune confirmation de paiement automatique n’est configurée.

Le plan affiché par la vitrine est encore schématique. Importer le plan officiel et renseigner les positions des stands avant d’annoncer une carte interactive comme exacte.

## Rapports

- Export CSV des inscriptions avec code brocanteur et coordonnées, réservé à l’administration.
- Export CSV des missions et bénévoles, réservé à l’administration.
- Impression navigateur vers PDF pour une première version des rapports.
- Prévision des recettes calculée depuis les réservations actives; les dépenses de l’événement ne sont pas encore modélisées.

## Cloudflare

Quand le compte Cloudflare sera prêt, connecter le dépôt à Cloudflare Pages : commande de build `npm run build`, répertoire de sortie `dist`. Ajouter `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` aux variables de build du projet. Les clés publiques Supabase peuvent être visibles par les navigateurs; les clés secrètes doivent rester côté serveur.
