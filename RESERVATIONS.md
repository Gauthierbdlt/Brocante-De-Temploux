# Les réservations de stands

Une demande faite sur le site reçoit un numéro, arrive dans un tableau et part au comité avec son PDF. Le comité suit tout dans `comite.html` et l'exporte vers Excel.

**État actuel : un essai.** Les demandes vont dans Baserow, un tableur en ligne. Un avis le dit au-dessus du formulaire tant que `mode_projet` est à `true` dans `reglages/site.yml`.

Pour tout couper, videz `serveur` dans `reglages/reservations.yml` (`serveur: ""`) : rien n'est enregistré, le formulaire marche sans numéro et `comite.html` montre des demandes inventées.

## Pour le comité

- **Le numéro** : `261227-001` est la première demande du 27 décembre 2026. Il figure sur le PDF et dans l'objet de l'e-mail. Un numéro effacé n'est jamais redonné.
- **Le type** : Habitant, Ancien même place, Ancien autre place, Nouveau. L'exposant le choisit, le comité peut le corriger. Il donne l'ordre de priorité, d'après le calendrier de la page « Règles et prix ».
- **Le statut** : Reçu, Incomplet, À payer, Payé, Placé, Annulé. Le changer n'envoie aucun e-mail. Pour passer une demande à « À payer », renseignez d’abord une zone, un code d’emplacement et un montant. Le serveur bloque aussi l’envoi du paiement si l’emplacement manque. La page conserve un emplacement par demande, selon les champs actuels de la base.
- **Demander le paiement** : attribuez la zone et le code d’emplacement, indiquez le montant, choisissez « À payer », enregistrez. Cliquez sur « Préparer l'e-mail » : l'e-mail mis en forme est copié, dans la langue de l'exposant, le PDF avec QR code se télécharge et votre messagerie s'ouvre. Collez l'e-mail, joignez le PDF, envoyez, puis notez l'envoi. Une fois Brevo réglé, un seul bouton « Envoyer » fait tout.
- **Le PDF est une demande de paiement, pas une facture.** Il porte le numéro de la demande de stand. Une vraie facture a son propre numéro et des mentions légales : voyez avec le comptable.
- **Retrouver un paiement** : copiez la communication du relevé bancaire dans « Chercher », vérifiez le montant, puis cliquez sur « Paiement reçu ». Le site ne voit pas les virements arriver. Au-dessus de la liste, « À recevoir » et « Reçu » additionnent les demandes affichées.
- **Excel** : le bouton exporte les demandes affichées. Choisissez un statut ou un type pour n'en exporter qu'une partie.
- Les titres des types et des statuts se changent dans `reglages/reservations.yml`.

## Le paiement par QR code

- Le compte, le bénéficiaire et les textes de l'e-mail et du PDF sont dans `reglages/paiement.yml`. L'habillage de l'e-mail est dans `modeles/mail-paiement.njk`, celui du PDF dans `style/pdf-paiement.js`. **Le compte actuel est inventé**, et la page le dit. Un vrai compte mal recopié arrête la construction du site.
- La communication structurée vient du numéro : `261227-001` donne `+++261/2270/00155+++`. Ce sont la date, l'ordre du jour sur quatre chiffres, puis le reste de la division par 97 (97 si le reste est 0).
- Le QR code suit la norme européenne EPC069-12. Il contient le compte, le bénéficiaire, le montant et la communication. Il n'y a ni prestataire ni commission.
- L'adresse de la page est `payer.html#demande=261227-001&montant=85.50`, aussi en `pay.html` et `betalen.html`. Elle porte aussi le nom de l'exposant et son stand, pour le PDF. Ce qui suit « # » reste dans le navigateur et n'est pas envoyé au serveur, mais toute personne qui a le lien peut le lire et le changer, montant compris : comparez toujours le montant reçu avec celui de la demande.
- **Migration** : la base garde seulement `montant`, `statut`, `paiement_demande_le` et `paye_le`. Le QR code, le PDF et l'e-mail se créent dans le navigateur. Un nouveau serveur doit seulement garder ces champs et, s'il envoie les e-mails, répondre à `POST /demandes/{numero}/paiement`.
- **Avant d'utiliser le vrai compte** : scannez un QR code avec plusieurs applications bancaires et vérifiez que la communication est reprise telle quelle.

## Comment c'est rangé

```
Formulaire du site ─┐
                    ├─ style/reservations-serveur.js ── petit programme ── Baserow
comite.html ────────┘                                    (Cloudflare)  └─ e-mails
```

Le petit programme garde la clé de Baserow. Dans une page du site, n'importe qui pourrait la copier et lire les adresses des exposants.

| Fichier | Rôle | À refaire en quittant Baserow |
|---|---|---|
| `reglages/reservations.yml` | adresse du programme, types, statuts | non |
| `style/reservations-serveur.js` | seul fichier du site qui parle au programme | non |
| `style/pdf-stand.js`, `style/pdf-outils.js` | remplit le PDF officiel | non |
| `contenu/comite.njk`, `style/comite.js` | page du comité, export Excel | non |
| `reglages/paiement.yml`, `style/paiement.js`, `style/payer.js` | paiement par QR code | non |
| `style/payer.js` | page de paiement : QR code et PDF à télécharger | non |
| `style/pdf-paiement.js`, `modeles/mail-paiement.njk` | PDF et e-mail de la demande de paiement | non |
| `style/reservations-exemples.js` | demandes inventées | non |
| `cloudflare/_worker.js/index.js` | aiguillage, et adresses en `.html` | non |
| `cloudflare/_worker.js/reservations.js` | adresses et vérification des réponses | non |
| `cloudflare/_worker.js/base.js` | seul fichier qui connaît Baserow | oui |
| `cloudflare/_worker.js/courrier.js` | e-mails, par Brevo | selon le service d'envoi |
| `supabase/` | l'ancienne version, gardée en secours | à supprimer quand Baserow est adopté |

## Mettre Baserow en route

1. **Les tableaux.** Dans un espace réservé à la brocante, une base « Réservations » contient `demandes` et `numeros`. Ne changez ni les noms des tableaux, ni ceux des colonnes, ni les mots des listes (`recu`, `a_payer`…) : le programme les cherche tels quels. Vous pouvez ajouter des colonnes et des vues.
2. **Pas de doublon.** Trois colonnes ont la contrainte « Unique with empty » : `numero` et `reference` dans `demandes`, `numero` dans `numeros`. Sans elle, le programme refuse les demandes et l'exposant envoie son PDF lui-même.
3. **La clé.** Dans Baserow, créez un « database token » limité à cet espace, avec les quatre droits. Dans Cloudflare, ouvrez le projet, **Settings**, **Variables and Secrets**, et ajoutez-la chiffrée sous le nom `BASEROW_JETON`, pour **Production** et **Preview**. Une nouvelle clé sert à partir de la publication suivante.
4. Faites une demande d'essai, retrouvez-la dans `comite.html`, puis effacez-la.

Avec un Baserow installé sur votre propre serveur, ajoutez aussi `BASEROW_ADRESSE`, par exemple `https://baserow.exemple.be`.

| Colonnes de `demandes` | Type |
|---|---|
| `langue`, `situation`, `genre`, `jours`, `statut` | liste à choix unique |
| `facade`, `profondeur`, `montant` | nombre, 2 décimales |
| `edition`, `laissez_passer`, `envois` | nombre entier |
| `recue_le`, `modifiee_le` | date avec heure |
| `paiement_demande_le`, `paye_le` | date |
| `remarque`, `note` | texte long |
| toutes les autres | texte. Un nombre perdrait le « 0 » ou le « + » du début |

`numeros` n'a que la colonne `numero`. Elle retient les numéros donnés aujourd'hui, pour ne jamais redonner celui d'une demande effacée. Le programme efface lui-même ceux des jours passés.

### Donner l'accès au comité

Dans Baserow, invitez la personne comme membre de l'espace, avec le rôle simple et pas administrateur. Elle crée son compte avec une adresse et un mot de passe, puis s'en sert dans `comite.html`.

- Une personne invitée peut aussi ouvrir et changer les tableaux dans Baserow. N'invitez que le comité.
- Pour retirer l'accès, retirez la personne de l'espace. Si elle est connectée à `comite.html`, elle y reste 4 heures au plus. Changer la clé et republier le site déconnecte tout le monde tout de suite.
- Un compte créé avec Google, ou protégé par un second code, ne marche pas dans `comite.html`. La personne ouvre alors les tableaux dans Baserow.

### Les limites

- La formule gratuite accepte 3 000 lignes dans l'espace, soit trois à quatre éditions. Exportez les anciennes années en Excel, puis effacez-les.
- Le site accepte 400 demandes par jour, pour qu'un robot ne remplisse pas le tableau. Le nombre se change en haut de `base.js`.

### Donner Baserow au comité

Invitez le compte du comité comme administrateur de l'espace, puis quittez l'espace. Le comité crée sa propre clé et la met dans Cloudflare à la place de l'ancienne, qui est à supprimer.

### Envoyer les e-mails depuis Baserow

L'automatisation « E-mails de la brocante » contient deux workflows, à publier une fois la boîte d'envoi réglée :

- **Nouvelle demande** : prévient le comité et confirme son numéro à l'exposant, dans sa langue.
- **Demande de paiement** : quand vous cochez `envoyer_paiement` sur une demande au statut `a_payer` avec un montant, l'exposant reçoit le lien vers la page de paiement (QR code et PDF à télécharger). Baserow note la date et décoche la case. Si la demande n'est pas prête, la case se décoche et rien ne part.

Dans chaque étape d'envoi, choisissez l'intégration SMTP (serveur, port, identifiant et mot de passe de la boîte) et l'adresse d'envoi. Après un changement, publiez de nouveau. Baserow ne peut pas joindre de fichier. N'activez pas aussi Brevo pour les mêmes e-mails : l'exposant les recevrait deux fois.

Dans `demandes`, les colonnes `communication`, `montant_texte`, `estimation`, `statut_lisible`, `type_lisible`, `stand`, `bonjour` et `lien_paiement` sont des formules : ne les renommez pas. `estimation` reprend les prix de `reglages/site.yml` : changez-la en même temps. `lien_paiement` contient l'adresse du site : changez-la si le site déménage.

### Envoyer les e-mails avec Brevo

Pour que les e-mails partent seuls avec le PDF, créez un compte [Brevo](https://www.brevo.com/fr/), validez l'adresse d'envoi, puis ajoutez dans Cloudflare, au même endroit que la clé :

| Nom | Valeur |
|---|---|
| `BREVO_CLE` | la clé API de Brevo |
| `EMAIL_EXPEDITEUR` | l'adresse validée |
| `EMAIL_COMITE` | qui reçoit les demandes. Pendant les essais, mettez la vôtre |

Mettez ensuite `envoi_automatique: true` dans `reglages/reservations.yml` : la page du comité montre alors le bouton qui envoie la demande de paiement. Changez aussi l'introduction de `reserver-un-stand.md`, `book-a-stand.md` et `stand-reserveren.md`, qui dit encore d'envoyer le PDF soi-même.

Le comité reçoit le PDF en pièce jointe. L'exposant reçoit une confirmation avec son numéro, sans pièce jointe : il a déjà téléchargé son PDF, et le site ne peut ainsi pas servir à envoyer un fichier à un inconnu.

## Changer de serveur

Le site ne connaît ni la base ni son type : il appelle les adresses ci-dessous, à la suite de celle de `serveur`. Il suffit qu'un serveur (PHP, Node ou autre, avec MySQL ou autre) réponde de la même façon.

| Appel | Envoie | Répond |
|---|---|---|
| `POST /demandes` | les réponses et `reference` | `{ "numero": "261227-001" }` |
| `POST /demandes/{numero}/envoi` | `reference`, `pdf` (base64) | `{ "envoye": true }`, ou `false` si l'exposant doit envoyer son PDF lui-même |
| `POST /connexion` | `email`, `mot_de_passe` | `{ "jeton": "…" }` |
| `POST /mot-de-passe` | jeton reçu par invitation, `mot_de_passe` | `{ "enregistre": true }`. Seulement avec Supabase |
| `GET /demandes?page=1` | jeton | `{ "demandes": […], "suite": 2 }` : `suite` est la page suivante, ou `null`. Une simple liste de toutes les demandes est acceptée aussi |
| `PATCH /demandes/{numero}` | jeton, champs changés parmi `situation`, `statut`, `zone`, `emplacement`, `montant`, `paiement_demande_le`, `paye_le`, `note` | `{ "numero": "…" }` |
| `POST /demandes/{numero}/paiement` | jeton, `objet`, `html`, `pdf` (base64) | `{ "envoye": true }` : l'e-mail est parti chez l'exposant et `paiement_demande_le` est noté |
| `DELETE /demandes/{numero}` | jeton | `{ "numero": "…" }` |

- Tout est en JSON. Les noms des champs sont ceux des colonnes de la table `demandes`. `edition`, `facade`, `profondeur`, `laissez_passer` et `montant` sont renvoyés comme des nombres, les dates au format ISO (`2027-05-28` pour les deux dates de paiement, ou `null`).
- Le jeton voyage dans l'en-tête `Authorization: Bearer …`. Sans jeton valable, répondre 401.
- Le lien d'une invitation mène à `comite.html#access_token=…&type=invite`, ou `type=recovery` pour un mot de passe oublié. Un autre format se change dans `lireInvitation`, dans `style/reservations-serveur.js`.
- Une erreur répond avec un code 4xx ou 5xx et `{ "erreur": "message" }`.
- `reference` est un secret tiré au hasard par la page de l'exposant. Même référence dans les 24 heures et statut encore « reçu » : la demande est corrigée et garde son numéro.
- Si le serveur est sur un autre domaine que le site, il doit accepter les appels venus du site (CORS).

Étapes : exporter `demandes` et les numéros du jour, les importer dans la nouvelle base, mettre la nouvelle adresse dans `serveur`, essayer une demande, puis supprimer l'espace Baserow et sa clé.

### Revenir à la version Supabase

Le dossier `supabase/` contient les tables et la fonction de l'ancienne version. Remettez `serveur: https://jqqmyapqswiwizyppimw.supabase.co/functions/v1/reservations` et publiez. Les demandes reçues dans Baserow n'y seront pas. Quand Baserow est adopté, supprimez ce dossier, le projet Supabase et cette section.

## Données personnelles

- Le navigateur ne lit jamais Baserow : seul le petit programme a la clé, et seuls les membres de l'espace voient les demandes.
- Le comité doit décider combien de temps il garde les demandes. « Effacer la demande » la met dans la corbeille de Baserow, qui se vide seule après trois jours. Les e-mails et les fichiers Excel déjà exportés restent.
- Un fichier Excel exporté contient des adresses et des numéros de téléphone : ne le publiez pas.
