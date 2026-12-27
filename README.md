# Site de la Brocante de Temploux

Le site se modifie en changeant des fichiers texte. Pas besoin de savoir programmer.

## Je veux changer…

| Quoi | Quel fichier |
|---|---|
| **Les dates et le numéro de l'édition** | `reglages/edition.yml` |
| Le texte d'une page en français | `contenu/fr/` puis le fichier de la page |
| La même page en anglais ou en néerlandais | `contenu/en/` ou `contenu/nl/` |
| L'adresse, le téléphone, les e-mails, les prix du calculateur | `reglages/site.yml` |
| Les partenaires et leurs logos | `reglages/partenaires.yml` |
| Les dessinateurs du Festival BD | `reglages/dessinateurs.yml` |
| Les photos, les affiches, les vidéos | `reglages/photos.yml`, `affiches.yml`, `videos.yml` |
| Le menu | `reglages/navigation.yml` |
| Les questions d'un formulaire | `reglages/formulaires.yml` |
| Les boutons et petits textes répétés | `reglages/textes.yml` |
| Les stands de nourriture | `contenu/fr/manger-et-boire.md`, partie `fiches:` |
| Les couleurs | le début de `style/site.css` |

Le nom du fichier est l'adresse de la page : `contenu/fr/camping.md` donne `camping.html`.

## Modifier un texte depuis GitHub, sans rien installer

1. Ouvrez le fichier sur GitHub, par exemple `contenu/fr/camping.md`.
2. Cliquez sur le crayon, en haut à droite du fichier.
3. Changez le texte, puis cliquez sur **Commit changes**.
4. Attendez une minute : le site se met à jour tout seul.

Une croix rouge à côté de votre modification signifie qu'il y a une erreur. Le site en ligne n'est pas touché. Cliquez sur la croix : le message dit quel fichier corriger.

### Écrire dans une page

En haut du fichier, entre les deux lignes `---`, se trouvent le titre et l'introduction. En dessous, le texte :

```
## Un sous-titre

Un paragraphe avec du **gras** et un [lien vers une page](camping.html).

- une liste
- à puces

![Ce qu'on voit sur la photo](images/camping.jpg)
```

Trois pièges à éviter :

- gardez les espaces au début des lignes dans les fichiers `.yml` et dans le haut des pages ;
- si un texte du haut de page contient `:` ou `#`, mettez-le entre guillemets `"…"` ;
- ne changez pas la ligne `cle:`, elle relie les trois langues.

### Présenter un stand, une voiture ou un camping

Les pages « Manger et boire », « Coxa Nostra », « Camping » et « Les Aviateurs » affichent des fiches. Elles sont en haut du fichier de la page, sous `fiches:`. Pour en ajouter une, copiez ces quatre lignes et changez les textes :

```
  - titre: Le stand du village
    note: Rue Saint-Antoine
    texte: "Frites, saucisses et boissons, le samedi et le dimanche."
    image: photos/65.jpg
```

Une vraie photo remplace un dessin sans rien changer d'autre. Les dessins sont dans `contenu/images/dessins`.

### Les deux manuels

« Je suis chineur » et « Je suis brocanteur » ont un bouton d'impression. Le PDF est fait par le navigateur à partir de la page : il est donc toujours à jour.

### Ajouter une photo

1. Ouvrez `contenu/images/photos` sur GitHub, puis **Add file**, **Upload files**. Restez sous 500 Ko par photo.
2. Ajoutez une ligne dans `reglages/photos.yml` en copiant la précédente.

Pour un PDF, déposez-le dans `contenu/documents` et faites un lien vers `documents/nom-du-fichier.pdf`.

### Déplacer un lieu ou une zone sur le plan

Les toilettes, parkings, bars et textes des zones sont dans `reglages/plan.yml`. Pour déplacer un lieu, faites un clic droit au bon endroit dans Google Maps, copiez les deux nombres et remplacez ceux du fichier.

## Chaque année

1. `reglages/edition.yml` : le numéro, les deux dates, et `programme_confirme: true` quand le programme est connu.
2. `reservations.md`, `booking.md`, `boeking.md` : prix, dates, formulaires PDF.
3. Le nouveau formulaire PDF : déposez-le dans `contenu/documents`, puis changez son nom dans `reglages/formulaire_pdf.yml`. Si la mise en page du PDF a bougé, les positions des réponses sont dans ce même fichier.
4. `je-suis-brocanteur.md`, `je-suis-chineur.md` et leurs traductions : les horaires et les accès au circuit. `camping.md` : les périodes d'ouverture.
5. `reglages/dessinateurs.yml` et les pages du programme.
6. `reglages/affiches.yml` : la nouvelle affiche.
7. `plan.md` : le nouveau plan, et `reglages/plan.yml` : les lieux.

## Le jour de la mise en ligne officielle

Dans `reglages/site.yml`, mettez `mode_projet: false`. Le bandeau « Projet de refonte » disparaît et Google peut trouver le site.

## Pour l'informaticien

Site statique généré par [Eleventy](https://www.11ty.dev/). Node.js 20.19 ou plus récent.

```
npm install
npm run voir     # aperçu sur http://localhost:8080
npm run build    # site complet dans dist/
```

- Hébergement : n'importe quel serveur de fichiers. Le dossier `cloudflare/` ne sert que chez Cloudflare Pages, pour garder « .html » dans les adresses. Avec Cloudflare Pages : commande `npm run build`, dossier `dist`. On peut aussi copier `dist/` par FTP dans `/brocante/`.
- Toutes les adresses sont à plat (`index.html`, `xxx.html`) et reprennent celles de l'ancien site, y compris en anglais et en néerlandais.
- `modeles/` contient la mise en page (Nunjucks), `modeles/blocs/` les éléments réutilisables qu'une page appelle avec `blocs: [galerie]`.
- La construction s'arrête si une image, une page ou un document lié n'existe pas.
- Les formulaires préparent un e-mail dans la messagerie du visiteur, sans serveur. Pour brancher un service d'envoi, tout se passe dans `style/site.js`, partie « Formulaires ».
- La demande de stand remplit le PDF officiel dans le navigateur avec [pdf-lib](https://pdf-lib.js.org/) (licence MIT). Cela demande un serveur : `npm run voir` suffit, un double-clic sur la page non.
- Le plan est un dessin SVG construit à partir de `reglages/plan_fond.json` (rues et bâtiments OpenStreetMap, licence ODbL : gardez la mention sous le plan). Le tracé des zones y est, en mètres.
- Polices Bricolage Grotesque et Figtree (licence OFL), hébergées avec le site. Aucun cookie, aucun traceur.

Les points à faire confirmer par le comité sont dans [A-VERIFIER.md](A-VERIFIER.md).
