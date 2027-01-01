# Modifier le site depuis `administration.html`

Une page pour le comité : dates, évènements, annonce, contact et prix, textes, affiches, images, galerie, partenaires, dessinateurs, vidéos, points de vente et zones du plan. Personne n'a besoin d'ouvrir les fichiers.

## S'en servir

1. Ouvrez `administration.html`, ou **Modifier le site** dans la page du comité. La connexion est la même : l'adresse e-mail, puis le code à 6 chiffres.
2. Choisissez ce que vous voulez changer et remplissez les champs. Rien ne part encore.
3. Appuyez sur **Publier**, en bas. Le site change en une ou deux minutes, et la page vous le dit.

Une erreur ? **Modifications publiées**, puis **Annuler** : cette partie du site redevient comme avant.

Bon à savoir :

- Chaque langue a son texte. Si une traduction manque pour un évènement, une annonce ou un lieu, le site montre le français. Les textes des pages sont séparés : changez les trois.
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
- La construction écrit `version.json` (version en ligne, branche, dépôt) et `administration.json` (les textes publiés). Le dépôt est dans `reglages/site.yml`, ligne `depot`.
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
