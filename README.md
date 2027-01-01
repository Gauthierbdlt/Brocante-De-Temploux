# Site de la Brocante de Temploux

**Le plus simple : la page `administration.html`.** On voit le site comme un visiteur, et on clique sur un texte ou une photo pour le changer. Voir [ADMINISTRATION.md](ADMINISTRATION.md).

Le site se modifie aussi en changeant des fichiers texte, comme expliqué ci-dessous. Pas besoin de savoir programmer.

## Je veux changer…

| Quoi | Quel fichier |
|---|---|
| **Les dates et le numéro de l'édition** | `reglages/edition.yml` |
| Les évènements de l'agenda | `reglages/evenements.yml` |
| L'annonce en haut des pages | `reglages/annonce.yml` |
| Les actualités (trois sur l'accueil) | `reglages/actualites.yml` |
| Le programme heure par heure | `reglages/horaires.yml` |
| Le texte d'une page en français | `contenu/fr/` puis le fichier de la page |
| La même page en anglais ou en néerlandais | `contenu/en/` ou `contenu/nl/` |
| L'adresse, le téléphone, les e-mails | `reglages/site.yml` |
| **Les prix** | la page du comité, « Règles et prix » : le site et Baserow changent ensemble |
| Le logo de la brocante | `contenu/images/logo/`, en SVG (net à toutes les tailles) et en PNG |
| Les partenaires et leurs logos | `reglages/partenaires.yml` |
| Les dessinateurs du Festival BD | `reglages/dessinateurs.yml` |
| Les photos, les affiches, les vidéos | `reglages/photos.yml`, `affiches.yml`, `videos.yml` |
| Le menu | `reglages/navigation.yml` |
| Les questions d'un formulaire, l'objet et le texte de son e-mail | `reglages/formulaires.yml` |
| Les newsletters | `contenu/newsletters/` |
| **Le compte bancaire** | la page du comité, « Règles et prix » |
| Les textes de la page de paiement | `reglages/paiement.yml` |
| Les types et les statuts des réservations | `reglages/reservations.yml`, voir [RESERVATIONS.md](RESERVATIONS.md) |
| Les boutons et petits textes répétés | `reglages/textes.yml` |
| Les étapes, les documents et les règles pour exposer | `contenu/fr/reservations.md` |
| Les mentions légales (numéro d'entreprise, hébergeur) | `reglages/site.yml` |
| Les photos par catégorie | `categorie:` dans `reglages/photos.yml` |
| Qui relit quelle page, et quand | [SUIVI-DES-PAGES.md](SUIVI-DES-PAGES.md) |
| Les stands de nourriture | `contenu/fr/manger-et-boire.md`, partie `fiches:` |
| Les couleurs | le début de `style/site.css` |

Le nom du fichier est l'adresse de la page : `contenu/fr/camping.md` donne `camping.html`.

## Modifier un texte depuis GitHub, sans rien installer

1. Ouvrez le fichier sur GitHub, par exemple `contenu/fr/camping.md`.
2. Cliquez sur le crayon, en haut à droite du fichier.
3. Changez le texte, puis cliquez sur **Commit changes**.
4. Attendez une minute : le site se met à jour tout seul.

Une croix rouge à côté de votre modification signifie qu'il y a une erreur. Le site en ligne n'est pas touché. Cliquez sur la croix : le message dit quel fichier corriger.

### Le site ne change pas après une publication

Attendez trois minutes et rechargez la page. Si rien ne change, l'hébergeur n'a pas reçu le signal de GitHub. N'importe quelle nouvelle modification enregistrée dans la version principale relance la publication, avec tout ce qui attendait.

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

La ligne `image:` est facultative : mieux vaut pas d'image qu'une image inventée. Les quatre Volkswagen de Coxa Nostra sont dessinées (`contenu/images/dessins`), en attendant des photos. Le grand dessin du village se change à la ligne `image_accueil:` des pages d'accueil, et à `image_pied:` dans `reglages/site.yml` pour le bas des pages.

### Les deux guides

« Le guide du promeneur » (`je-suis-chineur.md`) et « Le guide du brocanteur » (`je-suis-brocanteur.md`) commencent par quatre informations clés (`essentiel:`), et finissent par une liste à cocher (`cocher:`). Une photo seule sur sa ligne se place à droite du texte sur un grand écran. Chaque guide est aussi un PDF composé avec LaTeX, avec le logo de la brocante (`contenu/documents/guide-du-brocanteur.pdf`, etc.).

Ne changez pas les PDF vous-même : changez le texte de la page, les dates, le programme, les prix ou le plan. GitHub refait alors les PDF tout seul, en quelques minutes (onglet **Actions**, « Refaire les guides en PDF »). La photo de couverture est à la ligne `guide_photo:` de la page.

Pour un informaticien : `guides-latex/composer.mjs` écrit un fichier `.tex` par guide à partir du site, et `guides-latex/guide.sty` fait la mise en page. Sur un ordinateur : installez XeLaTeX (la liste des paquets est dans `.github/workflows/guides.yml`), puis `npm run guides`.

### Ajouter une photo

1. Ouvrez `contenu/images/photos` sur GitHub, puis **Add file**, **Upload files**. Restez sous 2 Mo par photo : le site en fait tout seul des copies plus légères.
2. Ajoutez une ligne dans `reglages/photos.yml` en copiant la précédente.

Pour un PDF, déposez-le dans `contenu/documents` et faites un lien vers `documents/nom-du-fichier.pdf`.

### Préparer une newsletter

1. Changez le texte dans `contenu/newsletters/`, comme pour une page. Il y a un message pour les exposants et un pour les visiteurs, en trois langues.
2. Ouvrez `newsletters.html` sur le site. Cette page n'est pas dans le menu, mais elle est publique : n'y mettez aucune adresse.
3. Relisez la liste « À vérifier », puis copiez le message dans votre messagerie ou téléchargez-le pour un service d'envoi.

Sous les réglages du haut de chaque page, `{adresse_reservation}` et `{adresse_general}` donnent les deux adresses e-mail de `reglages/site.yml`. Dans une newsletter, `{dates}`, `{jours}`, `{annee}`, `{numero}`, `{vendredi}`, `{samedi}` et `{dimanche}` sont remplacés par ceux de `reglages/edition.yml`. Un lien en gras, seul sur sa ligne, devient un bouton : `**[Voir le programme](programme.html)**`.

La grande photo se choisit en haut du fichier, à la ligne `photo:`, par exemple `photo: photos/32.jpg`. `photo_texte:` dit ce qu'on y voit. Celle de la demande de paiement est `contenu/images/newsletter/village.jpg`. Prenez de vraies photos de la brocante, en largeur, de 1000 pixels ou plus.

### Trier les e-mails reçus

L'objet des e-mails préparés par le site commence toujours par une étiquette et l'année :

| Étiquette | Vient de |
|---|---|
| `[STAND 2027]` | Demander un stand, seulement si l'enregistrement est en panne : recopiez-la dans la page du comité avec « Ajouter » |
| `[PARTENAIRE 2027]` | Partenaires |
| `[BÉNÉVOLE 2027]` | Devenir bénévole |
| `[QUESTION 2027]` | Y aller et contact |
| `[NEWSLETTER 2027]` | Recevoir la newsletter : ajoutez la personne à la liste et gardez son e-mail, il prouve son accord |
| `[DÉSINSCRIPTION]` | Le lien en bas des newsletters |

Dans votre messagerie, créez un filtre sur le mot de l'étiquette pour ranger chaque demande dans son dossier. `(NL)` ou `(EN)` à la fin indique la langue de la personne.

### Déplacer un lieu ou une zone sur le plan

Les toilettes, parkings, bars et textes des zones sont dans `reglages/plan.yml`. Pour déplacer un lieu, faites un clic droit au bon endroit dans Google Maps, copiez les deux nombres et remplacez ceux du fichier.

## Chaque année

Juste après la brocante, pour ouvrir l'édition suivante sans rien perdre :

1. `administration.html`, « Dates et éditions », **Passer à l'année suivante**, puis « Publier ».
2. `comite.html` : un bandeau propose **Préparer Baserow**. Les vues de la nouvelle année s'ajoutent, et les places redeviennent libres.
3. `comite.html`, page Bénévoles : **Reprendre l'équipe** de l'an passé, si vous voulez.

Le menu « Édition » de `comite.html` montre toujours les années passées. Les détails sont dans [RESERVATIONS.md](RESERVATIONS.md), « Passer à l'année suivante ».

Ensuite, les textes du site :

1. `reglages/edition.yml` : le numéro et les deux dates sont déjà changés par l'étape ci-dessus. Mettez `programme_confirme: true` quand le programme est connu.
2. `reservations.md`, `booking.md`, `boeking.md` : prix, dates, formulaires PDF.
3. Le nouveau formulaire papier : déposez le PDF dans `contenu/documents`, puis changez son nom à la ligne `papier` de `reglages/formulaires.yml`.
4. `je-suis-brocanteur.md`, `je-suis-chineur.md` et leurs traductions : les horaires et les accès au circuit. `camping.md` : les périodes d'ouverture.
5. `reglages/dessinateurs.yml` et les pages du programme.
6. `reglages/affiches.yml` : la nouvelle affiche.
7. `contenu/newsletters/` : relire les horaires, les règles et le programme.
8. `plan.md` : le nouveau plan, et `reglages/plan.yml` : les lieux.

### Archiver l'année passée

1. Copiez `edition-2026.md` (et ses versions en anglais et en néerlandais) sous le nom de la nouvelle année, avec une nouvelle `cle`.
2. Ajoutez cette clé dans `reglages/navigation.yml`, à « Galerie ».
3. Mettez à jour `reglages/horaires.yml`, les prix et les documents de `reservations.md`.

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
- Les demandes de stand et les inscriptions de bénévoles vont dans le Baserow du comité, voir [RESERVATIONS.md](RESERVATIONS.md). Les autres formulaires préparent un e-mail dans la messagerie du visiteur. Tout se passe dans `style/site.js`, partie « Formulaires ».
- La demande de paiement en PDF se fait dans le navigateur avec [pdf-lib](https://pdf-lib.js.org/) (licence MIT).
- Le plan est un dessin SVG construit à partir de `reglages/plan_fond.json` (rues et bâtiments OpenStreetMap, licence ODbL : gardez la mention sous le plan). Le tracé des zones y est, en mètres.
- Les numéros de maison (`reglages/maisons.json`) viennent de la liste officielle BeST Address, publiée par le SPF BOSA sur opendata.bosa.be : gardez la mention sous la carte des adresses. Ils sont en mètres, comme le plan, et ne contiennent aucun nom.
- Polices Bricolage Grotesque et Figtree (licence OFL), hébergées avec le site. Aucun cookie, aucun traceur.

Les points à faire confirmer par le comité sont dans [A-VERIFIER.md](A-VERIFIER.md).
