# Modifier le site depuis `administration.html`

Une page pour le comité : dates, évènements, annonce, contact et prix, textes, affiches, images, galerie, partenaires, dessinateurs, vidéos, points de vente et zones du plan. Personne n'a besoin d'ouvrir les fichiers.

## S'en servir

1. Ouvrez `administration.html`, ou **Modifier le site** dans la page du comité. La connexion est la même : l'e-mail et le mot de passe de votre compte Baserow de la brocante.
2. Le site s'affiche comme pour un visiteur. Choisissez la page et la langue en haut, puis **cliquez sur un texte ou une photo** pour le changer.
3. Appuyez sur **Publier**, en bas. Le site change en une ou deux minutes, et la page vous le dit.

Sur la page, vous pouvez aussi :

- **Ajouter** : une phrase, un titre, une liste, une photo, un PDF, une date de brocante, un évènement, une actualité, une affiche, une annonce, ou un **stand de nourriture** (cliquez à son endroit sur le plan).
- Déplacer, retirer ou compléter un élément : la petite barre qui s'ouvre près de lui.
- Ajouter au bon endroit : **+ Ajouter** au bout de chaque liste (brocantes, évènements, photos, stands, questions…).
- Changer la taille d'une image : cliquez dessus, puis tirez le rond bleu, ou appuyez sur **Plus petite** et **Plus grande**.
- **Cacher cette page**, puis **Remettre cette page**. Toutes les pages sont aussi dans l'onglet **Pages visibles**, avec une case à cocher. Une page cachée quitte les menus, la recherche et les liens, dans les trois langues.
- **Annuler**, en haut, défait le dernier changement, avant de publier.

Les mêmes réglages existent en listes dans le menu de gauche.

Une erreur ? **Modifications publiées**, puis **Annuler** : cette partie du site redevient comme avant.

Bon à savoir :

- Chaque langue a son texte. Si une traduction manque pour un évènement, une annonce ou un lieu, le site montre le français. Les textes des pages sont séparés : changez les trois.
- Cacher une page n'est pas un secret : son texte reste lisible dans le dépôt GitHub, qui est public. N'y écrivez rien de confidentiel.
- Les questions du formulaire de réservation ne se changent pas depuis cette page.
- Les photos sont réduites toutes seules. Les fichiers retirés du site restent sur GitHub.
- Les places se règlent dans la page du comité, sous Emplacements. Le compte en banque aussi, sous Règles et prix. Les prix par m² se changent ici ou là-bas : c'est le même tarif, et toutes les places de Baserow suivent. Le texte des e-mails est dans Baserow, tableau « Modèles d'e-mails ».
- La page refuse de publier un lien cassé, une date impossible ou un titre vide, et dit où corriger.

## Mettre la page en service

Sans clé GitHub, la page s'ouvre en **essai** : on peut tout toucher, rien n'est enregistré. Pour publier vraiment, il faut une clé, une seule fois.

1. Connectez-vous à GitHub avec **le compte à qui appartient le dépôt**. La clé d'un simple collaborateur ne marche pas.
2. Ouvrez <https://github.com/settings/personal-access-tokens/new>.
3. **Token name** : `Site de la brocante`. **Expiration** : la plus longue proposée ; notez la date, il faudra refaire la clé ce jour-là.
4. **Repository access** : **Only select repositories**, puis le dépôt du site.
5. **Permissions**, **Repository permissions** : **Contents** sur **Read and write**. Rien d'autre.
6. **Generate token**, puis copiez la clé. Elle ne s'affiche qu'une fois. Ne l'envoyez à personne.
7. Dans Cloudflare, ouvrez le projet, **Settings**, **Variables and Secrets**, et ajoutez-la chiffrée sous le nom `GITHUB_JETON`, pour **Production**.
8. **Deployments**, puis **Retry deployment** sur la dernière publication : la clé sert à partir de la publication suivante.

La clé peut modifier tous les fichiers du dépôt : gardez-la seulement dans Cloudflare. Pour l'annuler, supprimez-la sur GitHub.

## Pour l'informaticien

```
administration.html ── /api/site (cloudflare/_worker.js/site.js) ── GitHub ── Cloudflare Pages reconstruit le site
```

- Les fichiers du dépôt restent la seule source : `reglages/*.yml`, `contenu/**/*.md`, `reglages/plan_fond.json`. On peut toujours les changer à la main.
- `cloudflare/_worker.js/fichiers.js` liste ce que la page a le droit de changer. Le compte bancaire, les modèles et le programme n'y sont pas.
- Chaque publication est un seul « commit », dont le message commence par `Site : `. Elle va sur la branche qui a servi à construire le site : `main` pour le site en ligne, sa propre branche pour un aperçu.
- L'éditeur sur la page (`style/administration-page.js`) montre les vrais modèles : `style/administration-rendu.js` les fait tourner dans le navigateur avec Nunjucks, et `style/filtres.js` sert à la fois à la construction et à l'éditeur. Un nouveau filtre de modèle va donc dans `style/filtres.js`.
- Une page cachée porte `cachee: true` en haut de ses trois fichiers. La taille des images est dans `tailles`, au même endroit : `50` (pour cent de la place), `50 centre` ou `120x80` (pixels).
- La construction écrit `version.json` (version en ligne, branche, dépôt) et `administration.json` (les textes publiés et les modèles). Le dépôt est dans `reglages/site.yml`, ligne `depot`.
- Si quelqu'un a changé le même fichier entre-temps, la publication est refusée. Rien n'est écrasé.
- L'accès est celui de la page du comité : le compte Baserow de la brocante.
- Si une construction échoue, le site en ligne ne change pas. La page le signale après huit minutes.

| Adresse | Reçoit | Répond |
|---|---|---|
| `GET /api/site/pret` | | `{ pret }` : la clé GitHub est-elle là |
| `GET /api/site/etat?depuis=…` | une version | ce qui a été publié depuis |
| `POST /api/site/fichier` | `{ contenu }` en base64 : JPEG, PNG ou PDF | `{ sha }` |
| `POST /api/site/publier` | `{ resume, fichiers: [{ chemin, texte, avant } ou { chemin, sha }] }` | `{ commit, sha }` |
| `GET /api/site/historique` | | les 30 dernières publications |
| `POST /api/site/annuler` | `{ commit }` | `{ commit }` |
