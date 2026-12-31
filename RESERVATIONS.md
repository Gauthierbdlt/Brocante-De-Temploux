# Les réservations de stands

L'exposant remplit le formulaire « Demander un stand ». Le comité suit tout dans `comite.html`. Les données sont dans le Baserow de la brocante, sur le serveur du comité : https://baserow-brocante.srv2194779.hstgr.cloud

## Pour le comité

### Une année, étape par étape

1. **La demande arrive.** Elle reçoit un numéro, `261231-001` : la première du 31 décembre 2026. L'exposant et l'équipe des réservations reçoivent chacun un e-mail. À une permanence, le bouton « Ajouter » de la page Demandes fait la même chose.
2. **Qui est-ce ?** La page compare le nom, le prénom et l'e-mail avec les profils connus. Choisissez le bon profil, cochez les données à mettre à jour, ou créez un nouveau profil.
3. **Le comité choisit les places** : par numéro, ou dans la liste d'un circuit. La page montre leur état et calcule le prix. Elle ne propose rien et refuse seulement une place déjà prise, pas disponible, ou réservée aux deux jours.
4. **« Attribuer ces places »** montre l'e-mail, puis l'envoie. Aucun paiement n'est demandé. Si vous voulez l'accord de l'exposant avant, choisissez « Demander d'abord l'accord de l'exposant ».
5. **Fin mai, page Paiements** : « Demander les paiements » écrit à tout le monde en une fois. Les personnes sans prix ou sans e-mail sont dans une liste à part.
6. **Quand l'argent arrive**, « Noter le paiement ». Les retards ont leur bouton de rappel.

Pour vous exercer, ouvrez `comite.html?essai` : les personnes sont inventées et rien n'est enregistré.

### États d'une place

| État | Ce que cela veut dire |
|---|---|
| Libre | personne ne l'a |
| Proposée | l'exposant doit encore dire oui |
| Réservée | elle est donnée, le paiement n'est pas encore demandé |
| À payer | le paiement est demandé |
| Payée | l'argent est arrivé |
| Pas disponible, Commercial | le comité ne la loue pas ; cela se règle sur la fiche de la place |

L'état se calcule d'après les réservations, pour chaque jour : une place peut être donnée le samedi à une personne et le dimanche à une autre.

### Changer le texte des e-mails

Dans Baserow, tableau **Modèles d'e-mails**. Gardez les mots entre accolades : `{prenom}`, `{nom}`, `{numero}`, `{annee}`, `{date}` et `{donnees}`, seul sur sa ligne, qui devient le tableau des données. Un texte vide reprend celui du site.

### Donner accès à une personne

Dans Baserow, invitez-la dans l'espace de la brocante. Elle ouvre `comite.html` avec son e-mail et son mot de passe Baserow. Retirée de l'espace, elle n'entre plus : une session déjà ouverte dure 4 heures au plus.

## Installer

1. **La clé du site.** Dans Baserow : votre nom en haut à gauche, « Mes réglages », « Jetons de base de données », créez un jeton pour l'espace de la brocante, avec tous les droits. Copiez-le.
2. **Dans Cloudflare** : le projet du site, « Settings », « Variables and secrets », ajoutez le secret `BASEROW_JETON`. Il y en a un pour l'aperçu (Preview) et un pour le site en ligne (Production). Jamais dans un e-mail ni dans ce dépôt.
3. **Ouvrez `comite.html`.** Si la base « Brocante » n'existe pas, la page propose de la créer, avec le compte d'un administrateur de l'espace. Elle ne touche à aucune autre base.
4. **Importez la liste des places** : page Emplacements, « Importer un CSV », le fichier exporté de l'ancienne application. La page montre d'abord ce qui va changer. Rien n'est jamais effacé.
5. **Les e-mails** : bouton « Préparer Baserow » en bas du menu, case « Activer l'envoi des e-mails ». Dès ce moment, les e-mails partent vraiment, y compris ceux qui attendent. Avant cela, ils restent dans le tableau « E-mails ».

« Préparer Baserow » peut être relancé sans risque : il ajoute seulement ce qui manque.

### Comment partent les e-mails

Le site ajoute une ligne au tableau **E-mails**, avec le statut « À envoyer ». Dans Baserow, l'automatisation « Envoi des e-mails » en prend vingt toutes les deux minutes et les envoie avec la boîte réglée sur le serveur (SMTP). Un e-mail resté « Envoi en cours » a été refusé : la vue d'ensemble le montre, avec un bouton pour réessayer.

Ne changez pas le nom des colonnes dans Baserow sans le changer aussi dans `cloudflare/_worker.js/tableaux.js`.

## Le paiement

- Le compte et le bénéficiaire sont dans `reglages/paiement.yml`. Un IBAN mal recopié arrête la construction du site.
- L'e-mail contient un lien vers `payer.html`, avec le QR code et la demande de paiement en PDF. Ce n'est pas une facture.
- Les prix par m² et par mètre de table sont dans `reglages/site.yml`. La réduction d'une personne est dans son profil.

## Pour l'informaticien

| Fichier | Rôle | Connaît Baserow |
|---|---|---|
| `cloudflare/_worker.js/tableaux.js` | noms des tableaux, des colonnes et des choix | oui |
| `cloudflare/_worker.js/base.js` | lire et écrire dans Baserow, connexion du comité | oui |
| `cloudflare/_worker.js/installation.js` | crée la base et l'automatisation des e-mails | oui |
| `cloudflare/_worker.js/application.js` | toutes les actions : demandes, réservations, places, profils | non |
| `cloudflare/_worker.js/regles.js` | priorités, états, prix, doublons | non |
| `cloudflare/_worker.js/courrier.js`, `modeles-courrier.js` | écrit les e-mails | non |
| `cloudflare/_worker.js/liste-places.js` | lit le CSV des places | non |
| `cloudflare/_worker.js/reservations.js` | relie l'application, Baserow et les réglages | oui |
| `contenu/reglages-serveur.njk` | donne au programme les réglages de `reglages/*.yml` | non |
| `style/comite*.js`, `contenu/comite.njk` | la page du comité, un fichier par partie | non |
| `style/exemples.js` | la page d'essai, avec des personnes inventées | non |
| `style/reservations-serveur.js` | le seul fichier du site qui appelle le programme | non |

Le programme n'utilise que des fonctions standard (`fetch`, `Request`, `crypto.subtle`) : il marche aussi avec Node 20, il suffit de lui passer les requêtes de `/api/reservations`.

Réglages, dans les secrets de l'hébergeur : `BASEROW_JETON` (obligatoire), `BASEROW_ADRESSE` et `BASEROW_ESPACE` si le serveur ou l'espace changent.

**Changer de base** : écrivez un autre `base.js` avec les mêmes fonctions (`style/exemples.js` en montre une version courte). **Tout couper** : `serveur: ""` dans `reglages/reservations.yml`. Le formulaire prépare alors un e-mail et `comite.html` montre des personnes inventées.

### Les adresses du programme

À la suite de `/api/reservations`. Tout est en JSON ; une erreur répond `{ "erreur": "message" }`. Sauf les quatre premières, elles demandent l'en-tête `Authorization: Bearer <jeton>`.

| Appel | Rôle |
|---|---|
| `GET /acces` | `{ "prete": true }` quand la base existe |
| `POST /connexion` | `email`, `mot_de_passe` → `{ "jeton" }` |
| `POST /demandes` | le formulaire, avec `reference` et `engagement` → `{ "numero", "confirmation" }` |
| `POST /benevoles` | le formulaire des bénévoles |
| `POST /installation` | `email`, `mot_de_passe`, `envoyer` → `{ "fini", "fait", "envoi" }`, à relancer tant que `fini` est faux |
| `GET /liste/{tableau}` | emplacements, brocanteurs, demandes, reservations, benevoles, taches |
| `POST`, `PATCH`, `DELETE /{tableau}[/{id}]` | ajouter, changer, effacer |
| `POST /demandes/{id}/traiter` | `brocanteur` et `champs` à mettre à jour, ou rien pour un nouveau profil |
| `POST /demandes/{id}/refuser` | `apercu` ou `sans_mail` |
| `POST /reservations/{id}/courrier` | `genre`, `date`, `apercu` |
| `POST /brocanteurs/{id}/fusionner` | `avec` : le profil qui disparaît |
| `POST /import` | `texte` du CSV, `apercu` |
| `GET /courriers`, `POST /courriers/{id}/renvoyer` | l'état des e-mails |
| `GET /historique/{numero}` | qui a fait quoi |

Les écritures répondent `{ "maj": { tableau: [lignes] }, "efface": { tableau: [ids] } }`.

`reference` est un secret tiré au hasard par la page de l'exposant : la même référence, dans les 24 heures et avant le traitement, corrige la demande et garde son numéro.

### Les anciennes versions

`google-sheet/` et `supabase/` ne servent plus à ce programme. Gardez-les tant que le comité n'a pas vérifié ses données, puis supprimez-les.

## Données personnelles

- Le navigateur ne lit jamais Baserow : seul le programme a la clé, et seuls les membres de l'espace entrent.
- Les remarques des places contiennent des noms de familles : elles restent dans Baserow et la page du comité, jamais sur le site ni dans ce dépôt.
- Le comité doit décider combien de temps il garde les demandes. Une ligne effacée reste trois jours dans la corbeille de Baserow.
- Un fichier Excel exporté contient des adresses et des numéros de téléphone : ne le publiez pas.
