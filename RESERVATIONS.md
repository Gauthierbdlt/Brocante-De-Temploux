# Les réservations de stands

Une demande faite sur le site reçoit un numéro, arrive dans un tableau et part au comité avec son PDF. Le comité suit tout dans `comite.html` et l'exporte vers Excel.

**État actuel : un essai.** Depuis le 29 décembre 2026, les demandes du site en ligne vont dans le Google Sheet du comité. Baserow reste en réserve. Un avis le dit au-dessus du formulaire tant que `mode_projet` est à `true` dans `reglages/site.yml`.

Pour tout couper, videz `serveur` dans `reglages/reservations.yml` (`serveur: ""`) : rien n'est enregistré, le formulaire marche sans numéro et `comite.html` montre des demandes inventées.

## Pour le comité

- **Le numéro** : `261227-001` est la première demande du 27 décembre 2026. Il figure sur le PDF et dans l'objet de l'e-mail. Un numéro effacé n'est jamais redonné.
- **Le type** : Riverain, Ancien même place, Ancien autre place, Nouveau. Il est choisi sur le formulaire et peut être corrigé par le comité. La priorité est calculée selon le type et la date de réception : P1/P2 jusqu’au 31 mars ; P3/P4/P5 à partir du 15 avril. Les cas non couverts sont signalés « À arbitrer ».
- **La vue d'ensemble** s'ouvre en premier : ce qu'il reste à faire, l'argent, les places par zone, les dernières demandes et la date de la dernière sauvegarde. Un clic sur une ligne « À faire » ouvre la bonne liste.
- **La page** : le menu à gauche range les demandes par étape (place à choisir, paiement à demander, paiement attendu, place à confirmer, terminées). La liste est au milieu, la demande ouverte à droite, avec son avancement et le bouton de la prochaine étape. Sur un téléphone, la demande prend tout l'écran. L'étape se déduit toute seule de la place, du statut et du paiement.
- **Le statut** : Reçu, Incomplet, À payer, Payé, Placé, Annulé. Les boutons le changent. Pour le corriger à la main : ouvrez la demande, puis « Modifier la demande ». Le changer n’envoie aucun e-mail. Avant « À payer », attribuez une zone, au moins un code valide et un montant ; le serveur contrôle le type, les dimensions, les conflits et les règles de jour.
- **Demander le paiement** : le bouton montre toujours l'e-mail avant l'envoi. Avec le Google Sheet, « Envoyer » le fait partir. Avec Baserow, tant que Brevo n’est pas réglé, « Ouvrir dans ma messagerie » copie le message, télécharge le PDF et ouvre la messagerie : collez, joignez le PDF, envoyez, puis cliquez sur « C'est envoyé ».
- **Le PDF est une demande de paiement, pas une facture.** Il porte le numéro de la demande de stand. Une vraie facture a son propre numéro et des mentions légales : voyez avec le comptable.
- **Retrouver un paiement** : copiez la communication du relevé bancaire dans « Chercher », ouvrez la demande, vérifiez le montant, puis cliquez sur « Noter le paiement reçu ». Avec le Google Sheet, l'onglet Paiements lit aussi le relevé de la banque (CSV). Le site ne voit pas les virements arriver tout seul.
- **Places vendues** : toutes les places données, avec l'exposant, le prix et le paiement, les totaux et un export Excel. Une place compte comme vendue dès qu'elle est attribuée.
- **Bénévoles** (Google Sheet seulement) : les personnes, leurs coordonnées, leurs disponibilités, et les tâches avec le jour, les heures, le lieu et le nombre de personnes. Le formulaire « Devenir bénévole » du site y ajoute les nouvelles personnes, « À contacter ». La page signale une personne inscrite à deux tâches en même temps. « Lui écrire son horaire » prépare l'e-mail dans votre messagerie.
- **Excel** : au-dessus de la liste, « Filtrer, exporter » exporte les demandes affichées. Choisissez une étape ou un type pour n'en exporter qu'une partie.
- Les titres des types, statuts et bornes de priorité se changent dans `reglages/reservations.yml`.

## Emplacements, priorités et prix

Une place n'est pas une adresse : c'est une place dans une **zone**, et une zone est une rue avec un nombre de places. Avec le Google Sheet, chaque zone a sa ligne dans l'onglet **Paramètres** : « Zone A : la rue » dans la première colonne, le nombre de places dans la deuxième. Pour ajouter une zone, ajoutez une ligne « Zone K : la rue » ; elle n'apparaît sur le plan que si `reglages/plan_fond.json` connaît sa position. Tant qu'un nombre manque, la page le signale et ne limite pas cette zone.

La page propose une place par 2 m de façade, arrondi vers le haut (5 m : 3 places), et le comité peut changer ce nombre. Les 2 m se règlent dans **Paramètres**, ligne « Façade d'une place (m) », clé `facade_place` ; sans cette ligne, c'est 2 m. Une même place peut servir le samedi à un exposant et le dimanche à un autre. Le serveur et le script refusent une zone complète, même si deux membres prennent la dernière place en même temps. Le même calcul sert au serveur et à la page : `cloudflare/_worker.js/zones.js` ; le script a le sien, `complet_`.

La page propose une zone à chaque demande de l'étape « Place à choisir », par priorité officielle puis par date de réception. Les zones souhaitées passent d'abord. « Plan des zones » montre les places libres et permet de choisir une autre zone ou plusieurs places.

Une réservation d’un jour en circuit est limitée à la zone J. Le chapiteau est une zone à part, `CH`, place Jacques Madelin. Il est réservé aux collectionneurs ; le tarif d’un jour publié couvre le samedi. Les règles ne donnent pas de tarif chapiteau pour le dimanche : le système le signale sans inventer de montant.

Le prix circuit est calculé ainsi, puis arrondi au centime : façade × profondeur × 5,50 €/m² pour un jour ; façade × profondeur × 9,50 €/m² pour deux jours. Le prix circuit ne dépend pas de la zone. Le chapiteau est calculé en mètres de table : 10 €/m pour le samedi seul, 18 €/m pour deux jours.

Dans une demande, `zone` contient la lettre et `emplacement` le nombre, comme « 2 places ». Un ancien code comme « A-07 » reste valable et compte pour une place. L'onglet `Emplacements` du classeur ne sert plus qu'à dire quelle zone est sous chapiteau (colonne Type). Avec Baserow, il n'y a pas de réglage : chaque ligne active du tableau `Emplacements` compte pour une place de sa zone.

Le tableau `Tarifs` conserve les quatre tarifs officiels. Le site et le comité calculent à partir de `reglages/site.yml`, qui est la source de calcul. Si un tarif change, mettez à jour ce fichier et la référence `Tarifs` ensemble.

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
| `style/comite-benevoles.js`, `style/comite.css` | bénévoles, et aspect de la page du comité | non |
| `style/comite-regles.js` | priorités, tarifs, étape de chaque demande | non |
| `reglages/paiement.yml`, `style/paiement.js`, `style/payer.js` | paiement par QR code | non |
| `style/payer.js` | page de paiement : QR code et PDF à télécharger | non |
| `style/pdf-paiement.js`, `modeles/mail-paiement.njk` | PDF et e-mail de la demande de paiement | non |
| `style/reservations-exemples.js` | demandes inventées | non |
| `cloudflare/_worker.js/index.js` | aiguillage, et adresses en `.html` | non |
| `cloudflare/_worker.js/reservations.js` | adresses et vérification des réponses | non |
| `cloudflare/_worker.js/base.js` | seul fichier qui connaît Baserow | oui |
| `cloudflare/_worker.js/base-sheet.js` | la version Google Sheet, éteinte par défaut | non |
| `google-sheet/tresorerie-brocante.gs` | le script à coller dans le Google Sheet | non |
| `cloudflare/_worker.js/courrier.js` | e-mails, par Brevo | selon le service d'envoi |
| `supabase/` | l'ancienne version, gardée en secours | à supprimer quand Baserow est adopté |

## Mettre Baserow en route

1. **Les tableaux.** Dans un espace réservé à la brocante, une base « Réservations » contient `demandes`, `numeros`, `Emplacements` et `Tarifs`. Ne changez ni les noms des tableaux, ni ceux des colonnes, ni les mots des listes (`recu`, `a_payer`…) : le programme les cherche tels quels. Vous pouvez ajouter des colonnes et des vues.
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
| `contiguite_confirmee` | booléen |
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

- **Nouvelle demande** part seul : il prévient le comité et confirme son numéro à l'exposant, dans sa langue.
- **Décision du comité** attend votre choix. Dans `demandes`, ouvrez la vue « Décisions du comité » et choisissez une action dans `action_comite`, une demande à la fois.

| Action choisie | Ce qu'il faut avant | Ce que le workflow fait |
|---|---|---|
| Demander un complément | écrire dans `message_exposant` ce qui manque | écrit à l'exposant, passe la demande à `incomplet` |
| Refuser la demande | une demande ni payée ni placée ; un mot dans `message_exposant` si vous voulez | écrit à l'exposant, passe la demande à `annule` |
| Demander le paiement | statut `a_payer`, zone, emplacement et montant | envoie le lien de paiement (QR code et PDF), note `paiement_demande_le` |
| Rappeler le paiement | un paiement déjà demandé, statut `a_payer` | renvoie le lien, note `rappel_le` |
| Confirmer le paiement | vérifier le virement et noter sa date dans `paye_le` | confirme le paiement et la place, passe la demande à `paye`, note `confirmation_envoyee_le` |

Ensuite, `action_comite` affiche « Fait », ou « Impossible » si rien n'est parti : `resultat_action` dit ce qui manque. « En cours » qui reste affiché veut dire que l'e-mail n'est pas parti. Pour recommencer, choisissez de nouveau l'action.

Le workflow ne vérifie pas qu'une place est libre. Attribuez-la et passez à « À payer » dans `comite.html`, qui le contrôle.

Trois vues aident à suivre : « Paiements en attente » (demandés il y a plus de 14 jours), « Paiements reçus, à confirmer » et « Actions bloquées ».

**Réglages.** Il y a trois étapes d'envoi : deux dans « Nouvelle demande », une dans « Décision du comité ». Dans chacune, choisissez l'intégration SMTP (serveur, port, identifiant et mot de passe de la boîte) et l'adresse d'envoi. Après un changement dans un workflow, publiez-le de nouveau. Baserow ne peut pas joindre de fichier. N'activez pas aussi Brevo pour les mêmes e-mails : l'exposant les recevrait deux fois.

**La limite.** La formule gratuite donne 2 000 crédits d'automatisation par mois. Une nouvelle demande en prend 2, une décision du comité 3.

**Les textes.** Les e-mails à l'exposant sont écrits dans les formules `mail_objet`, `mail_titre`, `mail_texte` et `mail_html`, en français, anglais et néerlandais. `controle_action` décide si une action est possible. Les colonnes `communication`, `montant_texte`, `estimation`, `statut_lisible`, `type_lisible`, `stand`, `bonjour`, `lien_paiement` et `message_html` sont aussi des formules. Ne renommez aucune de ces colonnes. `estimation` reprend les prix du circuit de `reglages/site.yml` : changez-la en même temps. `lien_paiement` et `mail_html` contiennent l'adresse du site : changez-les si le site déménage.

### Changer les deux adresses e-mail

Il y a deux adresses : `adresse_reservation` pour les stands, `adresse_general` pour le reste. Chacune se change à deux endroits :

1. **Le site** : `reglages/site.yml`. Pages, formulaires, newsletters et PDF suivent.
2. **Baserow** : dans `demandes`, modifiez la formule de la colonne du même nom, en gardant les apostrophes : `'nouvelle@adresse.be'`. Les e-mails suivent, sans republier les workflows.

L'adresse d'envoi du SMTP est à part : elle dépend de la boîte mail et se règle dans les étapes d'envoi. Avec Brevo, `EMAIL_COMITE` et `EMAIL_EXPEDITEUR` se changent dans Cloudflare.

### Envoyer les e-mails avec Brevo

Pour que les e-mails partent seuls avec le PDF, créez un compte [Brevo](https://www.brevo.com/fr/), validez l'adresse d'envoi, puis ajoutez dans Cloudflare, au même endroit que la clé :

| Nom | Valeur |
|---|---|
| `BREVO_CLE` | la clé API de Brevo |
| `EMAIL_EXPEDITEUR` | l'adresse validée |
| `EMAIL_COMITE` | qui reçoit les demandes. Pendant les essais, mettez la vôtre |

Mettez ensuite `envoi_automatique: true` dans `reglages/reservations.yml` : la page du comité montre alors le bouton qui envoie la demande de paiement. Changez aussi l'introduction de `reserver-un-stand.md`, `book-a-stand.md` et `stand-reserveren.md`, qui dit encore d'envoyer le PDF soi-même.

Le comité reçoit le PDF en pièce jointe. L'exposant reçoit une confirmation avec son numéro, sans pièce jointe : il a déjà téléchargé son PDF, et le site ne peut ainsi pas servir à envoyer un fichier à un inconnu.

## Utiliser un Google Sheet à la place de Baserow

**Allumé sur le site en ligne depuis le 29 décembre 2026**, par les réglages de Cloudflare. Sans le réglage `BASE_DONNEES`, le site écrit dans Baserow et rien ne change. Avec `BASE_DONNEES` à `sheet`, il écrit dans le Google Sheet.

```
Formulaire du site ── petit programme (Cloudflare) ── script du classeur (Apps Script) ── onglet Demandes
                      vérifie, garde la clé           donne le numéro, écrit, envoie les e-mails
```

1. Dans le classeur, **Extensions > Apps Script** : collez `google-sheet/tresorerie-brocante.gs` et enregistrez.
2. Rechargez le classeur, puis **Brocante > Relier le site** : il donne la clé.
3. Dans Apps Script, **Déployer > Nouveau déploiement > Application Web**. Exécuter en tant que : **Moi**. Qui a accès : **Tout le monde**. Copiez l'adresse qui finit par `/exec`.
4. Dans Cloudflare, **Settings > Variables and Secrets**, d'abord pour **Preview** seulement : `BASE_DONNEES` = `sheet`, `SHEET_ADRESSE` = l'adresse, `SHEET_CLE` = la clé, chiffrée. Republiez la branche d'essai.
5. Faites une demande sur l'adresse d'essai : elle doit arriver dans l'onglet Demandes.
6. Pour basculer le vrai site : **Brocante > Récupérer les demandes de Baserow** une dernière fois, mettez les trois réglages dans **Production**, republiez, puis récupérez encore une fois pour les demandes arrivées entre-temps. Pour revenir en arrière, retirez `BASE_DONNEES` et republiez.

À savoir :

- « Tout le monde » permet à n'importe qui d'appeler l'adresse du script, mais sans la clé il refuse. La clé ouvre tout ce que la page du comité peut faire : gardez-la seulement dans Cloudflare. Si elle a circulé, refaites-la dans **Brocante > Relier le site** et remplacez `SHEET_CLE`. Tous les membres sont alors déconnectés.
- Après chaque changement du script : **Déployer > Gérer les déploiements > modifier > Nouvelle version**. Sinon le site garde l'ancienne. L'adresse reste la même.
- Les e-mails partent du compte Google qui a déployé le script : 100 destinataires par jour avec Gmail gratuit, 1 500 avec Google Workspace. Quand la limite est atteinte, la demande est enregistrée et le site demande à l'exposant d'envoyer son PDF lui-même. L'accusé part le lendemain si **E-mails automatiques** est activé.
- Pendant les essais, laissez « Prévenir le comité » à « Non » dans Paramètres, ou mettez votre adresse dans `adresse_reservation`.
- Pas de colonne à renommer, à déplacer ni à insérer dans l'onglet Demandes.

### La page du comité avec le Google Sheet

`comite.html` lit et écrit le classeur. Le comité n'a plus besoin de l'ouvrir pour le travail courant.

- **Qui entre** : le propriétaire du classeur, et les adresses du réglage « Adresses du comité » dans Paramètres. Chacun reçoit un code à 6 chiffres par e-mail, valable 10 minutes, puis reste connecté 12 heures. Retirer une adresse coupe l'accès tout de suite.
- **Paiement reçu** : ajoute une ligne au Journal. Quand le relevé de la banque arrive, le script retrouve cette ligne au lieu de compter l'argent deux fois. En espèces, la ligne va dans la caisse.
- **Relevé de la banque** : onglet Paiements. Les virements douteux s'affichent dans la page, qui demande à quelle demande ils correspondent.
- **E-mails** : demande, rappel et confirmation partent du compte Google du classeur, avec les textes de l'onglet Modèles e-mails, après un aperçu. Demandes et rappels restent bloqués tant que l'IBAN n'est pas valable. Le réglage « Brouillon » ne concerne que le menu du classeur.
- **Ce qui reste dans le classeur** : les réglages (IBAN, adresses du comité), les textes des e-mails, les zones avec leur nombre de places, et les dépenses.

### Les dossiers Google Drive et les sauvegardes

Le script range un dossier par demande dans Drive : `Brocante de Temploux, demandes de stand / 2027 / 261229-001 Prénom Nom`. Il y met en PDF le formulaire reçu, chaque demande de paiement et rappel vraiment partis, avec le QR code, et la confirmation. Ces trois derniers PDF sont aussi joints à l'e-mail de l'exposant. La demande de paiement est la même que sur le site : `style/pdf-paiement.js` et `document_` dans le script se changent ensemble.

- **Activer, dans cet ordre.** Collez le script dans Apps Script et enregistrez. Rechargez le classeur, puis **Brocante > Dossiers Drive et sauvegardes** : Google demande l'autorisation, puis les dossiers se créent et la première sauvegarde se fait. À refaire à chaque nouvelle version du script : ce menu complète ce qui manque, sans rien doubler. Ensuite seulement, **Déployer > Gérer les déploiements > crayon > Nouvelle version**. Publier avant d'autoriser couperait les réservations du site.
- **L'autorisation** que Google affiche couvre tout le Drive. Le script ne touche qu'au dossier choisi et à ceux qu'il y crée.
- **Partage** : le dossier est au propriétaire du classeur, à lui seul. Il contient des données personnelles : partagez-le avec des adresses précises, jamais « à toute personne qui a le lien ».
- **L'onglet Dossiers** retient ce qui est déjà rangé. Ne le modifiez pas. Vous pouvez ajouter vos propres fichiers dans les dossiers.
- **Si Drive ne répond pas**, la réservation et l'e-mail passent quand même. Le document manquant est refait à l'heure suivante si les e-mails automatiques sont activés, ou avec le menu. Un formulaire manquant se rajoute depuis la page du comité.
- **Sauvegardes** : chaque nuit vers 3 h, le sous-dossier `Sauvegardes` reçoit une copie complète du classeur et un PDF avec toutes les demandes, l'argent, les bénévoles et les tâches. Les 30 derniers jours sont gardés, puis la première sauvegarde de chaque mois, sans limite. La page du comité prévient si la dernière a plus de deux jours, et Google écrit au propriétaire du classeur quand elle échoue.
- **Revenir en arrière** : pour une erreur récente, le plus simple est **Fichier > Historique des versions** dans le classeur. Sinon, ouvrez la copie du bon jour et recopiez les lignes perdues.
- **Repartir d'une copie**, si le classeur a disparu : ouvrez-la, puis **Brocante > Relier le site** pour créer une clé. Dans Apps Script, **Déployer > Nouveau déploiement > Application Web**. Mettez la nouvelle adresse et la nouvelle clé dans Cloudflare (`SHEET_ADRESSE`, `SHEET_CLE`) et republiez. Refaites ensuite **Dossiers Drive et sauvegardes** et **E-mails automatiques**.
- **Ce qui n'est pas couvert** : tout est dans un seul compte Google. S'il est perdu ou bloqué, les copies le sont aussi. Une fois par mois, téléchargez la dernière copie du classeur sur un ordinateur.
- **Google ne répond pas pendant une demande** : la page du site réessaie deux fois. Si la panne dure, l'exposant garde son PDF et la page lui demande de l'envoyer par e-mail à l'adresse des réservations.
- **Effacer une demande pour toujours** met son dossier à la corbeille de Drive, où il reste 30 jours.

## Changer de serveur

Le site ne connaît ni la base ni son type : il appelle les adresses ci-dessous, à la suite de celle de `serveur`. Il suffit qu'un serveur (PHP, Node ou autre, avec MySQL ou autre) réponde de la même façon.

| Appel | Envoie | Répond |
|---|---|---|
| `POST /demandes` | les réponses et `reference` | `{ "numero": "261227-001" }` |
| `POST /demandes/{numero}/envoi` | `reference`, `pdf` (base64) | `{ "envoye": true }`, ou `false` si l'exposant doit envoyer son PDF lui-même |
| `GET /acces` | rien | `{ "connexion": "mot_de_passe" }`, ou `code` si le membre reçoit un code par e-mail. Sans réponse à cette adresse (404), la page demande un mot de passe |
| `POST /code` | `email` | `{ "envoye": true }`, même pour une adresse inconnue. Google Sheet seulement |
| `POST /connexion` | `email`, `mot_de_passe` (ou `code`) | `{ "jeton": "…" }` |
| `POST /mot-de-passe` | jeton reçu par invitation, `mot_de_passe` | `{ "enregistre": true }`. Seulement avec Supabase |
| `GET /demandes?page=1` | jeton | `{ "demandes": […], "suite": 2 }` : `suite` est la page suivante, ou `null`. Une simple liste de toutes les demandes est acceptée aussi |
| `PATCH /demandes/{numero}` | jeton, champs changés parmi `situation`, `statut`, `zone`, `emplacement`, `montant`, `paiement_demande_le`, `paye_le`, `note` | `{ "numero": "…" }` |
| `POST /demandes/{numero}/paiement` | jeton, `objet`, `html`, `pdf` (base64) | `{ "envoye": true }` : l'e-mail est parti chez l'exposant et `paiement_demande_le` est noté |
| `DELETE /demandes/{numero}` | jeton | `{ "numero": "…" }` |
| `GET /emplacements` | jeton | la liste des places, que la page regroupe par zone. Inutile si `GET /demandes` donne déjà `zones` |

Avec le Google Sheet, `GET /demandes` donne aussi `zones` (`zone`, `rue`, `type`, `places` ou `null`), `emplacements`, `a_classer` et `reglages`, et chaque demande a `recu`, `reste`, `paiement` et `courriers`. La présence de `reglages` fait apparaître dans la page ce qui suit. Chaque réponse contient `etat`, la liste à jour.

| Appel | Envoie |
|---|---|
| `POST /demandes/{numero}/courrier` | `type` (`demande`, `rappel`, `confirmation`), `apercu` pour voir l'e-mail sans l'envoyer |
| `POST /demandes/{numero}/recu` | `montant`, `date`, `moyen` (`virement`, `especes`) |
| `POST /demandes/{numero}/annuler-recu` | rien |
| `POST /demandes/{numero}/dossier` | `pdf` (base64) : crée ou complète son dossier Drive |
| `POST /releve` | `texte` du fichier CSV, `fichier` (son nom) |
| `POST /classer` | `id` de l'opération, `numero` de la demande |
| `POST /benevole` | `prenom`, `nom`, `email`, `gsm`, `disponible`, `statut`, `souhait`, `note`, et `id` pour corriger une personne |
| `POST /tache` | `titre`, `jour`, `debut`, `fin`, `lieu`, `besoin`, `responsable`, `detail`, `inscrits` (liste d'`id`), et `id` pour corriger une tâche |
| `POST /benevole-effacer`, `POST /tache-effacer` | `id` |

`GET /demandes` donne alors aussi `benevoles` et `taches`. `POST /benevoles`, sans jeton, sert au formulaire « Devenir bénévole » : `reference`, `nom`, `email`, `gsm`, `disponible`, `souhait`.


- Tout est en JSON. Les noms des champs sont ceux des colonnes de la table `demandes`. `edition`, `facade`, `profondeur`, `laissez_passer` et `montant` sont renvoyés comme des nombres, les dates au format ISO (`2027-05-28` pour les deux dates de paiement, ou `null`).
- Le jeton voyage dans l'en-tête `Authorization: Bearer …`. Sans jeton valable, répondre 401.
- Le lien d'une invitation mène à `comite.html#access_token=…&type=invite`, ou `type=recovery` pour un mot de passe oublié. Un autre format se change dans `lireInvitation`, dans `style/reservations-serveur.js`.
- Une erreur répond avec un code 4xx ou 5xx et `{ "erreur": "message" }`.
- `reference` est un secret tiré au hasard par la page de l'exposant. Même référence dans les 24 heures et statut encore « reçu » : la demande est corrigée et garde son numéro. Si les réponses changent après un envoi, la page demande d'abord : « nouvelle demande » (nouvelle référence, nouveau numéro) ou « corriger ».
- Si le serveur est sur un autre domaine que le site, il doit accepter les appels venus du site (CORS).

Étapes : exporter `demandes` et les numéros du jour, les importer dans la nouvelle base, mettre la nouvelle adresse dans `serveur`, essayer une demande, puis supprimer l'espace Baserow et sa clé.

### Revenir à la version Supabase

Le dossier `supabase/` contient les tables et la fonction de l'ancienne version. Remettez `serveur: https://jqqmyapqswiwizyppimw.supabase.co/functions/v1/reservations` et publiez. Les demandes reçues dans Baserow n'y seront pas. Quand Baserow est adopté, supprimez ce dossier, le projet Supabase et cette section.

## Données personnelles

- Avec le Google Sheet, laissez le partage du classeur sur « Limité » : un lien public montrerait toutes les coordonnées.
- Le navigateur ne lit jamais Baserow : seul le petit programme a la clé, et seuls les membres de l'espace voient les demandes.
- Le comité doit décider combien de temps il garde les demandes. « Effacer pour toujours » la met dans la corbeille de Baserow, qui se vide seule après trois jours ; dans un Google Sheet, elle reste dans l'historique des versions et dans les sauvegardes. Les bénévoles aussi. Les e-mails et les fichiers Excel déjà exportés restent.
- Un fichier Excel exporté contient des adresses et des numéros de téléphone : ne le publiez pas.
