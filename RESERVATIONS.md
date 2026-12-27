# Les réservations de stands

Une demande faite sur le site reçoit un numéro, arrive dans un tableau et part au comité avec son PDF. Le comité suit tout dans `comite.html` et l'exporte vers Excel.

**État actuel : un test.** Les demandes vont dans un projet Supabase d'essai, destiné à disparaître. Un avis le dit au-dessus du formulaire tant que `mode_projet` est à `true` dans `reglages/site.yml`. Pour reprendre ce travail avec un autre serveur, lisez « Passer au serveur de temploux.be ».

Pour tout couper, videz `serveur` dans `reglages/reservations.yml` (`serveur: ""`) : rien n'est enregistré, le formulaire marche sans numéro et `comite.html` montre des demandes inventées.

## Pour le comité

- **Le numéro** : `261227-001` est la première demande du 27 décembre 2026. Il figure sur le PDF et dans l'objet de l'e-mail. Un numéro effacé n'est jamais redonné.
- **Le type** : Habitant, Ancien même place, Ancien autre place, Nouveau. L'exposant le choisit, le comité peut le corriger. Il donne l'ordre de priorité, d'après le calendrier de la page « Règles et prix ».
- **Le statut** : Reçu, Incomplet, À payer, Payé, Placé, Annulé. Le changer n'envoie aucun e-mail.
- **Demander le paiement** : indiquez le montant, choisissez « À payer », enregistrez. Cliquez sur « Préparer l'e-mail » : votre messagerie s'ouvre avec le texte déjà écrit, dans la langue de l'exposant, et le PDF avec QR code se télécharge. Joignez-le, envoyez, puis notez l'envoi. Une version illustrée de l'e-mail peut se copier et se coller à la place du texte. Une fois Brevo réglé, un seul bouton « Envoyer » fait tout.
- **Le PDF est une demande de paiement, pas une facture.** Il porte le numéro de la demande de stand. Une vraie facture a son propre numéro et des mentions légales : voyez avec le comptable.
- **Retrouver un paiement** : copiez la communication du relevé bancaire dans « Chercher », vérifiez le montant, puis cliquez sur « Paiement reçu ». Le site ne voit pas les virements arriver. Au-dessus de la liste, « À recevoir » et « Reçu » additionnent les demandes affichées.
- **Excel** : le bouton exporte les demandes affichées. Choisissez un statut ou un type pour n'en exporter qu'une partie.
- Les titres des types et des statuts se changent dans `reglages/reservations.yml`.

## Le paiement par QR code

- Le compte, le bénéficiaire et les textes de l'e-mail et du PDF sont dans `reglages/paiement.yml`. L'habillage de l'e-mail est dans `modeles/mail-paiement.njk`, celui du PDF dans `style/pdf-paiement.js`. **Le compte actuel est inventé**, et la page le dit. Un vrai compte mal recopié arrête la construction du site.
- La communication structurée vient du numéro : `261227-001` donne `+++261/2270/00155+++`. Ce sont la date, l'ordre du jour sur quatre chiffres, puis le reste de la division par 97 (97 si le reste est 0).
- Le QR code suit la norme européenne EPC069-12. Il contient le compte, le bénéficiaire, le montant et la communication. Il n'y a ni prestataire ni commission.
- L'adresse de la page est `payer.html#demande=261227-001&montant=85.50`, aussi en `pay.html` et `betalen.html`. Elle ne contient aucun nom. Quelqu'un peut y changer le montant : comparez toujours le montant reçu avec celui de la demande.
- **Migration** : la base garde seulement `montant`, `statut`, `paiement_demande_le` et `paye_le`. Le QR code, le PDF et l'e-mail se créent dans le navigateur. Un nouveau serveur doit seulement garder ces champs et, s'il envoie les e-mails, répondre à `POST /demandes/{numero}/paiement`.
- **Avant d'utiliser le vrai compte** : scannez un QR code avec plusieurs applications bancaires et vérifiez que la communication est reprise telle quelle.

## Comment c'est rangé

```
Formulaire du site ─┐
                    ├─ style/reservations-serveur.js ── serveur ── base de données
comite.html ────────┘                                     └─ e-mails
```

| Fichier | Rôle | À refaire en quittant Supabase |
|---|---|---|
| `reglages/reservations.yml` | adresse du serveur, types, statuts | changer `serveur` |
| `style/reservations-serveur.js` | seul fichier du site qui parle au serveur | non |
| `style/pdf-stand.js`, `style/pdf-outils.js` | remplit le PDF officiel | non |
| `contenu/comite.njk`, `style/comite.js` | page du comité, export Excel | non |
| `reglages/paiement.yml`, `style/paiement.js`, `style/payer.js` | paiement par QR code | non |
| `style/pdf-paiement.js`, `modeles/mail-paiement.njk` | PDF et e-mail de la demande de paiement | non |
| `style/reservations-exemples.js` | demandes inventées | non |
| `supabase/migrations/` | tables, en SQL courant | adapter à la nouvelle base |
| `supabase/functions/reservations/index.ts` | adresses et vérification des réponses | oui, ou reprendre tel quel avec Deno |
| `supabase/functions/reservations/base.ts` | seul fichier serveur qui connaît Supabase | oui |
| `supabase/functions/reservations/courrier.ts` | e-mails, par Brevo | selon le service d'envoi |

## Passer au serveur de temploux.be

Le site ne connaît ni la base ni son type : il appelle huit adresses. Il suffit qu'un serveur (PHP, Node ou autre, avec MySQL ou autre) réponde de la même façon.

| Appel | Envoie | Répond |
|---|---|---|
| `POST /demandes` | les réponses et `reference` | `{ "numero": "261227-001" }` |
| `POST /demandes/{numero}/envoi` | `reference`, `pdf` (base64) | `{ "envoye": true }`, ou `false` si l'exposant doit envoyer son PDF lui-même |
| `POST /connexion` | `email`, `mot_de_passe` | `{ "jeton": "…" }` |
| `POST /mot-de-passe` | jeton reçu par invitation, `mot_de_passe` | `{ "enregistre": true }` |
| `GET /demandes` | jeton | la liste de toutes les demandes |
| `PATCH /demandes/{numero}` | jeton, champs changés parmi `situation`, `statut`, `zone`, `emplacement`, `montant`, `paiement_demande_le`, `paye_le`, `note` | `{ "numero": "…" }` |
| `POST /demandes/{numero}/paiement` | jeton, `objet`, `html`, `pdf` (base64) | `{ "envoye": true }` : l'e-mail est parti chez l'exposant et `paiement_demande_le` est noté |
| `DELETE /demandes/{numero}` | jeton | `{ "numero": "…" }` |

- Tout est en JSON. Les noms des champs sont ceux des colonnes de la table `demandes`. `edition`, `facade`, `profondeur`, `laissez_passer` et `montant` sont renvoyés comme des nombres, les dates au format ISO (`2027-05-28` pour les deux dates de paiement, ou `null`).
- Le jeton voyage dans l'en-tête `Authorization: Bearer …`. Sans jeton valable, répondre 401.
- Le lien d'une invitation mène à `comite.html#access_token=…&type=invite`, ou `type=recovery` pour un mot de passe oublié. Un autre format se change dans `lireInvitation`, dans `style/reservations-serveur.js`.
- Une erreur répond avec un code 4xx ou 5xx et `{ "erreur": "message" }`.
- `reference` est un secret tiré au hasard par la page de l'exposant. Même référence dans les 24 heures et statut encore « reçu » : la demande est corrigée et garde son numéro.
- Si le serveur est sur un autre domaine que le site, il doit accepter les appels venus du site (CORS).

Étapes : exporter la table `demandes` et `compteurs` depuis Supabase, les importer, mettre la nouvelle adresse dans `serveur`, essayer une demande, puis supprimer le projet Supabase et le dossier `supabase/`.

## Mettre Supabase en route

1. Créez un projet réservé à la brocante, dans une région européenne.
2. **SQL Editor** : collez et exécutez les fichiers de `supabase/migrations/`, dans l'ordre.
3. Installez la fonction : `npx supabase functions deploy reservations --project-ref VOTRE_PROJET`.
4. **Authentication**, **URL Configuration**, **Site URL** : mettez l'adresse complète de la page du comité, par exemple `https://brocante-de-temploux.pages.dev/comite.html`. Sans cela, les invitations mènent à `localhost:3000`, une adresse qui n'existe pas.
   Dans **Authentication**, **Sign In / Providers**, coupez aussi **Allow new users to sign up** : les invitations marchent toujours, et personne ne crée de compte sans vous.
5. Dans `reglages/reservations.yml` : `serveur: https://VOTRE_PROJET.supabase.co/functions/v1/reservations`.
6. Une fois les e-mails automatiques en route, dans `reserver-un-stand.md`, `book-a-stand.md` et `stand-reserveren.md`, changez l'introduction : elle dit encore d'envoyer le PDF soi-même.

### Inviter une personne du comité

**Authentication**, **Users**, **Add user**, **Send invitation** : la personne reçoit un e-mail, clique, choisit son mot de passe et voit les demandes. N'invitez que des membres du comité : l'invitation donne l'accès à toutes les demandes.

- Le lien ne sert qu'une fois. S'il est périmé, effacez la personne dans **Users** et invitez-la de nouveau.
- Mot de passe oublié : dans **Users**, ouvrez la personne et choisissez **Send password recovery**.
- Pour retirer l'accès, effacez la personne dans **Users**.
- Sans service d'envoi à vous (**Authentication**, **Emails**, **SMTP**), Supabase n'envoie que quelques e-mails par heure.
- Un compte créé avec **Create new user** n'a pas l'accès d'office. Donnez-le dans SQL Editor :
  ```sql
  insert into comite select id from auth.users where email = 'membre@exemple.be';
  ```

### Envoyer les e-mails des demandes

Pour que les e-mails partent seuls avec le PDF, créez un compte [Brevo](https://www.brevo.com/fr/), validez l'adresse d'envoi, puis ajoutez dans **Edge Functions**, **Secrets** :

| Nom | Valeur |
|---|---|
| `BREVO_CLE` | la clé API de Brevo |
| `EMAIL_EXPEDITEUR` | l'adresse validée |
| `EMAIL_COMITE` | qui reçoit les demandes. Pendant les essais, mettez la vôtre |

Mettez ensuite `envoi_automatique: true` dans `reglages/reservations.yml` : la page du comité montre alors le bouton qui envoie la demande de paiement.

Le comité reçoit le PDF en pièce jointe. L'exposant reçoit une confirmation avec son numéro, sans pièce jointe : il a déjà téléchargé son PDF, et le site ne peut ainsi pas servir à envoyer un fichier à un inconnu.

## Données personnelles

- Le navigateur ne lit jamais les tables : seule la fonction y a accès, et seules les personnes de la table `comite` voient les demandes.
- Le comité doit décider combien de temps il garde les demandes. « Effacer la demande » l'efface pour toujours du tableau, pas des e-mails ni des fichiers Excel déjà exportés.
- Un fichier Excel exporté contient des adresses et des numéros de téléphone : ne le publiez pas.
