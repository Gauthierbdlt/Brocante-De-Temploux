# Les réservations de stands

L'exposant remplit le formulaire « Demander un stand ». Le comité suit tout dans `comite.html`. Les données sont dans le Baserow de la brocante, sur le serveur du comité : https://baserow-brocante.srv2194779.hstgr.cloud

## Pour le comité

### Voir où en est chaque personne

La première page, **Suivi**, montre une ligne par personne, avec un statut en couleur : « À valider » (elle attend une place), « Attente paiement » (elle a une place), « Payé » ou « Annulé ». Les grands onglets du haut comptent les personnes et ne gardent que ce statut. Dessous, de petits onglets montrent ce qui demande votre attention : pas encore prévenus, paiement en retard, e-mail pas parti. Une recherche regarde partout, quel que soit l'onglet.

Les quatre ronds disent où en est la personne : demande reçue, placé, place et paiement envoyés, payé. Un rond vert est fait. L'enveloppe dit si l'e-mail de l'étape est envoyé (vert), en route (bleu) ou pas parti (rouge). « Pas parti » veut dire : bloqué depuis 30 minutes, ou en attente depuis une heure.

Un clic sur une ligne ouvre la fiche à droite, sans quitter la liste. Elle montre les infos de l'exposant, les notes du comité, le fil de tout ce qui s'est passé et les actions. Les flèches `‹` et `›`, ou les touches ← et →, passent à la personne précédente ou suivante de la liste. La croix ou la touche Échap ferme la fiche. Un e-mail pas parti s'y relance avec « Réessayer ».

**Aller plus vite.** Ctrl + K (⌘ + K sur Mac) cherche partout : un nom, un e-mail, un téléphone, une place (« a12 » trouve A012) ou une page. Dans une fiche, → et ← passent à la suivante ou à la précédente, V va au bouton de l'étape et Entrée confirme, N ouvre les notes, Échap ferme. La touche ? montre toute la liste. Aucune lettre ne fait une action seule.

### Une année, étape par étape

1. **La demande arrive.** Baserow lui donne sa référence, `2026-12-31_Nom_Prénom`. L'exposant reçoit un accusé de réception. L'avis au comité part si vous l'avez activé dans « Préparer Baserow ». À une permanence, le bouton « Ajouter une demande » du suivi fait la même chose.
2. **Qui est-ce ?** La page compare le nom, le prénom et l'e-mail avec les profils connus. Choisissez le bon profil. S'il est différent de la demande, l'ancien et le nouveau s'affichent côte à côte et vous gardez ce que vous voulez, ligne par ligne. Sinon, créez un nouveau profil.
   Deux profils qui se ressemblent apparaissent dans Brocanteurs, « Doublons possibles » : réunissez-les, ou cliquez sur « Ce sont deux personnes différentes ». Ils quittent alors la liste pour tout le comité (tableau « Réglages », ligne `differents`).
3. **Le comité choisit les places** : par numéro, ou dans la rue dessinée, les impairs d'un côté et les pairs de l'autre. La page montre leur état et calcule le prix. Elle ne propose rien et refuse seulement une place déjà prise, pas disponible, ou réservée aux deux jours. Il y a un plan par jour, samedi et dimanche. Dans le circuit J, un ou deux jours au choix. Dans une autre rue, un seul jour demande de cocher « Le comité accepte un seul jour hors du circuit J » ; l'historique le garde.
   Le **plan des places** a les mêmes couleurs partout : vert = libre, orange = réservée mais pas payée, rouge = payée, gris = pas disponible, bleu = celle que vous avez choisie. En haut, chaque rue dit combien de places et de mètres restent. Un clic sur une place ouvre sa fiche à droite : qui l'occupe chaque jour, ou « Donner cette place à… » si elle est libre. La fiche de la personne s'ouvre alors avec la place déjà choisie ; rien n'est enregistré avant « Attribuer ces places ».
4. **« Attribuer ces places »** enregistre les places. Aucun e-mail ne part. En cas de doute, écrivez vous-même à la personne.
5. **Quand tout est décidé, page Paiements** : un seul e-mail par personne, avec sa place et le paiement, pour tout le monde en une fois. Les personnes sans prix ou sans e-mail sont dans une liste à part.
6. **Quand l'argent arrive**, importez le relevé de la banque, ou « Valider le paiement ». « Payé en cash » pour un paiement de la main à la main. Si le montant est complet, la confirmation part toute seule. Les retards ont leur bouton de rappel.

Pour vous exercer, ouvrez `comite.html?essai` : les personnes sont inventées et rien n'est enregistré.

### Passer à l'année suivante

Il n'y a qu'une seule base pour toutes les années. Baserow ne relie pas deux bases entre elles : avec une base par année, un brocanteur perdrait son historique.

| Ce qui reste d'une année à l'autre | Ce qui appartient à une année |
|---|---|
| Brocanteurs, Emplacements (tailles, prix, adresses), Réglages, Modèles d'e-mails | Demandes, Réservations, Bénévoles, Tâches |

Les quatre tableaux de droite ont une colonne `EDITION` (ou `Édition`) et une vue par année dans Baserow : « Demandes 2027 », « Réservations 2027 »…

1. Juste après la brocante : `administration.html`, « Dates et éditions », « Passer à l'année suivante », puis « Publier ».
2. Quelques minutes plus tard, `comite.html` montre un bandeau : cliquez sur **Préparer Baserow**. Les vues de la nouvelle année s'ajoutent à côté des anciennes, les nouvelles lignes prennent la nouvelle année, et l'état des places suit les réservations de la nouvelle année. Une place notée « Réservé » à la main, sans réservation, reste comme elle est.
3. Page Bénévoles : **Reprendre l'équipe** recopie les personnes, « À contacter », et les tâches aux mêmes jours de la semaine, sans inscrits.
4. À vérifier à la main : `DISPONIBILITE` des places, les prix et les règles.

Rien n'est effacé. Le menu « Édition » revient à n'importe quelle année. Dans les très longs tableaux « E-mails » et « Historique », la page ne lit que les 8 000 dernières lignes ; Baserow garde le reste.

### Importer le relevé de la banque

Dans le site de la banque, exportez les opérations au format CSV. Page Paiements, « Importer le relevé de la banque ». La page lit les titres de colonnes des banques belges ; si elle ne les reconnaît pas, elle demande où sont la date, le montant, le nom et la communication.

- **La page cherche, le comité valide.** « Sûr » : la communication ou la référence est exacte. « À vérifier » : le nom, la place ou le montant correspondent. Rien ne compte et aucun e-mail ne part avant « Valider ». Un montant complet envoie alors la confirmation.
- **« À qui est-ce ? »** : « Attribuer à quelqu'un », ou « Retirer de la liste » si le paiement ne concerne pas la brocante.
- **Une erreur** : « Paiements déjà traités », puis « Remettre dans la liste ». Un montant validé est alors enlevé de la réservation.
- Un relevé importé deux fois n'ajoute rien, et une ligne retirée ne revient pas. Les dépenses et les numéros de compte ne sont pas enregistrés.

Il faut le tableau « Relevé bancaire » : « Préparer Baserow » l'ajoute, avec la colonne `MODE_PAIEMENT` des réservations.

### Le compte bancaire

Il s'écrit dans `comite.html`, page **Règles et prix**, avec votre mot de passe Baserow. Il sert aussitôt dans l'e-mail, le QR code et le PDF, et le changement est noté dans l'historique. Tant qu'il manque, aucune demande de paiement ni aucun rappel ne part, et la page de paiement ne montre aucun compte.

Pour essayer, écrivez `BE00 0000 0000 0000` : les e-mails partent vraiment, avec « ESSAI, NE PAS PAYER » dans l'objet, le message, la page de paiement et le PDF.

Celui de `reglages/paiement.yml` est un compte d'attente (`provisoire: true`) : le site ne le montre pas et refuse qu'on l'écrive à la place de celui de la brocante.

### Les prix et les règles

Même page, **Règles et prix**.

- **Les prix viennent du tableau Emplacements** : le prix d'une réservation est la somme de `PRIX_1_JOUR` ou `PRIX_2_JOURS` de ses places, moins la réduction de la personne. Une taille changée dans Baserow change donc le prix.
- **Un seul tarif.** « Modifier les prix » remplace les prix au m² dans les deux formules de Baserow, donc pour toutes les places, puis dans `reglages/site.yml`, d'où viennent le formulaire, la page des prix et la FAQ. Les changer dans « Modifier le site » (Contact et prix) fait la même chose. Il faut le mot de passe d'un membre qui peut changer les tableaux.
- **Une réservation déjà faite garde son prix.** Si le tableau donne un autre prix, la page Paiements la signale, avec un bouton pour le prendre. Dès que le paiement est demandé, le prix ne change plus.
- Une formule changée à la main dans Baserow ne change pas le site : « Règles et prix » le signale, et enregistrer les prix remet les mêmes partout.
- Les règles sont un aide-mémoire : changer leur texte ne change pas ce que la page permet.

Le compte et les règles sont dans le tableau « Réglages », ajouté par « Préparer Baserow ».

### Les références

| Quoi | Référence | Qui l'écrit |
|---|---|---|
| Une demande | `AAAA-MM-JJ_Nom_Prénom`, colonne `REF_DEMANDE` | la formule de Baserow |
| Un profil | `Nom_Prénom_adresse-mail`, colonne `REF_BROCANTEUR` | la formule de Baserow |
| Une réservation | celle de sa demande, colonne `Nom`. La seconde du même jour finit par `_2` | le site |

L'objet de chaque e-mail commence par la référence de la demande entre crochets, `[AAAA-MM-JJ_Nom_Prénom]`, ajoutée toute seule. L'e-mail, le PDF et le calendrier montrent les deux : « Votre référence », celle du profil, et « Référence de la demande ».

La **communication du paiement** reste un numéro, parce qu'une banque n'accepte que des chiffres dans une communication structurée. Elle est dans la fiche de la réservation, la page Paiements et leurs fichiers Excel. Tapez-la dans la recherche du suivi pour retrouver la personne.

### Deux profils pour une personne

Ouvrez un des deux profils, puis « Comparer et réunir » ou « Réunir avec un autre profil ». Pour chaque information différente, choisissez celle de l'ancien ou du nouveau. Les réservations, les demandes et l'historique se retrouvent dans un seul profil.

### États d'une place

| État | Ce que cela veut dire |
|---|---|
| Libre | personne ne l'a |
| Proposée | l'exposant doit encore dire oui |
| Réservée | elle est donnée, le paiement n'est pas encore demandé |
| À payer | le paiement est demandé |
| Payée | l'argent est arrivé |
| Pas disponible, Commercial | elle n'existe pas cette année ou n'est pas à louer ; cela se règle sur la fiche de la place |

L'état se calcule d'après les réservations, pour chaque jour : une place peut être donnée le samedi à une personne et le dimanche à une autre.

### Donner une adresse aux places

« Plan des places », puis « Adresses sur la carte ». Pour chaque zone : cliquez du côté pair de la rue, puis pointez les places demandées : la première, une toutes les 50 et la dernière, de chaque côté. Les deux côtés se calculent séparément, leurs numéros ne sont pas face à face. Chaque point s'enregistre, vous pouvez continuer un autre jour. Les places entre deux points se placent avec leur colonne LONGUEUR : s'il reste de l'espace (garages, passages), il est réparti entre elles. Si une place est mal placée, écrivez son numéro, cliquez sur « Pointer » et montrez-la.

L'adresse est celle de la maison la plus proche dans la rue. Plus loin que 70 mètres, seulement la rue. « Écrire dans Baserow » remplit ADRESSE et LIEN_GOOGLE_MAPS, qui donne le point exact. Si vous changez un point, les adresses écrites par cette page se corrigent au clic suivant. Une adresse écrite à la main ne change que si vous cochez « Remplacer ».

L'exposant reçoit l'adresse et un lien Google Maps avec sa place : e-mail de paiement, rappel, confirmation, PDF et calendrier. Sous une adresse calculée, une phrase dit qu'elle peut être un peu décalée (`adresse_calculee` dans `reglages/confirmation.yml`). Une place sans adresse n'affiche rien de plus.

Quand les points d'une rue sont posés, le plan des places montre ses maisons, et chaque place à sa vraie hauteur dans la rue, à dix mètres près.

### Changer le texte des e-mails

Dans `comite.html`, page **E-mails** : le titre, la photo, l'objet et le texte de chaque e-mail, en trois langues, avec le résultat à côté. « M'envoyer un essai » l'envoie à votre adresse avec une personne inventée. Un changement enregistré sert dès le prochain envoi, sans toucher aux workflows.

Les mêmes textes se changent aussi dans Baserow, tableau **Modèles d'e-mails**. Une photo y est un nom (`village.jpg`) ou une adresse en `https://` ; une case vide veut dire « sans photo ». Gardez les mots entre accolades : `{prenom}`, `{nom}`, `{reference}`, `{numero}`, `{annee}`, `{date}` et `{donnees}`, seul sur sa ligne, qui devient le tableau des données. `**mot**` met en gras. Un texte vide reprend celui du site.

### Donner accès à une personne

Dans Baserow, invitez-la dans l'espace de la brocante. Elle ouvre `comite.html` avec son e-mail et son mot de passe Baserow. Retirée de l'espace, elle n'entre plus : une session déjà ouverte dure 4 heures au plus.

## Installer

1. **La clé du site.** Dans Baserow : votre nom en haut à gauche, « Mes réglages », « Jetons de base de données », créez un jeton pour l'espace de la brocante, avec tous les droits. Copiez-le.
2. **Dans Cloudflare** : le projet du site, « Settings », « Variables and secrets », ajoutez le secret `BASEROW_JETON`. Il y en a un pour l'aperçu (Preview) et un pour le site en ligne (Production). Jamais dans un e-mail ni dans ce dépôt.
3. **Ouvrez `comite.html`.** S'il manque des colonnes ou des tableaux, la page en montre d'abord la liste, avec le compte d'un administrateur de l'espace. Un second clic les ajoute. Vos tableaux et leurs données ne changent pas.
4. **Bouton « Préparer Baserow »**, en bas du menu. Il crée les workflows « VF », arrête ceux que le site avait faits avant, et montre les anciens workflows encore actifs, qui envoient un second e-mail ou recréent un profil juste après une fusion : laissez-les cochés pour les arrêter. Ils restent dans Baserow.
5. **Les e-mails** : au même endroit, une case par e-mail. Une case cochée publie son workflow et de vrais e-mails partent, y compris ceux qui attendent : la page en montre la liste avant, avec une case pour ne pas les envoyer. Ils prennent alors le statut « Annulé ». Toutes les cases sont cochées au départ. Pour l'avis au comité, seuls ceux des dernières 24 heures partent.

« Préparer Baserow » peut être relancé autant de fois que vous voulez, pour changer les cases.

### Les tableaux du comité

Le site utilise les tableaux que le comité avait déjà. Il n'en change ni les colonnes ni les noms, il ajoute seulement ce qui manque.

| Tableau | Ce que le site y fait |
|---|---|
| Demandes | ajoute une ligne par demande. Une ligne écrite à la main ou venue du formulaire de Baserow apparaît aussi dans la page du comité. |
| Brocanteurs | un profil par personne. `REDUCTION` est en pour cent. |
| Emplacements | lit les places, écrit `STATUT_RESERVATION_SAMEDI` et `STATUT_RESERVATION_DIMANCHE` |
| Réservations | une ligne par exposant et par année, liée au profil et aux places |
| Réglages, Relevé bancaire, E-mails, Modèles d'e-mails, Bénévoles, Tâches, Historique | ajoutés par le site |

- **`DISPONIBILITE` dit seulement si la place existe cette année**, par exemple « Pas disponible » s'il y a un échafaudage. Donner une place ne la change jamais.
- Une place marquée « Réservé » à la main dans Baserow, sans réservation, n'est pas donnée par la page.
- « Deux jours » ou « samedi seulement » dans les remarques d'une place limite ses jours.
- `TELEPHONE` et `NUMERO_TVA` sont des nombres dans Baserow : le premier zéro et « BE » n'y sont pas visibles, la page du comité les remet. Un numéro de TVA étranger va dans les remarques.

### Comment partent les e-mails

Le site écrit l'e-mail mis en forme dans une ligne du tableau **E-mails**, avec le statut « À envoyer ». Dans Baserow, l'automatisation « E-mails de la brocante VF » contient un workflow par e-mail. Vous pouvez la renommer : le site reconnaît chaque workflow à son début, « VF 1 » à « VF 6 ».

| Workflow | Ce qui le déclenche |
|---|---|
| VF 1. Demande reçue, accusé à l'exposant | le formulaire du site |
| VF 2. Demande reçue, avis au comité | le formulaire du site |
| VF 3. Demande refusée | « Refuser » dans la page du comité |
| VF 4. Place attribuée et paiement | « Envoyer les places et les paiements », page Paiements |
| VF 5. Rappel de paiement | « Envoyer un rappel » |
| VF 6. Paiement reçu | un paiement complet noté |

Chaque workflow regarde le tableau toutes les deux minutes et envoie jusqu'à vingt e-mails de son type avec la boîte réglée sur le serveur (SMTP). Un e-mail resté « Envoi en cours » a été refusé : la vue d'ensemble le montre, avec un bouton pour réessayer.

Vous pouvez effacer toutes les autres automatisations : rien ne les recrée. Vous pouvez aussi changer le nom des workflows VF, mais gardez le début, « VF 1. » : le site s'en sert pour les retrouver.

Ne changez pas le nom des colonnes dans Baserow sans le changer aussi dans `cloudflare/_worker.js/tableaux.js`.

## Le paiement

- Le compte et le bénéficiaire s'écrivent dans la page du comité, « Règles et prix ». La page `payer.html` les demande au programme à chaque ouverture.
- L'e-mail contient un lien vers `payer.html`, avec le QR code et la demande de paiement en PDF. Ce n'est pas une facture.
- L'e-mail « paiement reçu » contient un bouton qui télécharge la confirmation en PDF, à garder pour le jour J. Baserow ne sait pas joindre un fichier à un e-mail. Les phrases, les heures et les contacts du PDF sont dans `reglages/confirmation.yml` ; le reste vient de Baserow au moment du téléchargement. Le lien est signé avec la clé du site : si vous changez la clé, renvoyez cet e-mail.
- Deux liens du même e-mail ajoutent la brocante au calendrier (Apple et Outlook, ou Google) : dates de l'exposant, adresse de sa première place, réservation et lien vers le PDF. Les heures sont sous `agenda:` dans `reglages/confirmation.yml`. L'installation du vendredi soir est un second événement (`agenda_vendredi:`), sauf pour les exposants du dimanche seulement. Google n'accepte qu'un événement par lien : le vendredi a le sien.
- Chaque e-mail a un objet unique, avec « (2) » au second envoi : sinon Gmail les réunit et replie derrière « ••• » ce qui se répète.
- Les prix sont dans les formules du tableau Emplacements. La réduction d'une personne est dans son profil.

## Pour l'informaticien

| Fichier | Rôle | Connaît Baserow |
|---|---|---|
| `cloudflare/_worker.js/tableaux.js` | noms des tableaux, des colonnes et des choix | oui |
| `cloudflare/_worker.js/base.js` | lire et écrire dans Baserow, connexion du comité | oui |
| `cloudflare/_worker.js/installation.js` | ajoute ce qui manque dans Baserow et les workflows des e-mails | oui |
| `cloudflare/_worker.js/application.js` | toutes les actions : demandes, réservations, places, profils | non |
| `cloudflare/_worker.js/regles.js` | priorités, états, prix, doublons | non |
| `cloudflare/_worker.js/courrier.js`, `modeles-courrier.js` | écrit les e-mails | non |
| `cloudflare/_worker.js/reservations.js` | relie l'application, Baserow et les réglages | oui |
| `contenu/reglages-serveur.njk` | donne au programme les réglages de `reglages/*.yml` | non |
| `style/comite*.js`, `contenu/comite.njk` | la page du comité, un fichier par partie. `comite-suivi` : le tableau ; `comite-tiroir` et `comite-fiche` : le panneau de droite ; `comite-statut` : les statuts et leurs couleurs ; `comite-commande` : la recherche et le clavier. `comite-colonnes` : le suivi en colonnes ; `comite-glisser` : le glisser-déposer, qui ouvre toujours une confirmation et n'enregistre rien seul. Seul `reservations-serveur.js` parle au serveur | non |
| `style/comite-rue.js` | les maisons et les places le long de la rue | non |
| `style/places-carte.js` | calcule où est chaque place et son adresse | non |
| `style/exemples.js` | la page d'essai, avec des personnes inventées | non |
| `style/reservations-serveur.js` | le seul fichier du site qui appelle le programme | non |

Le programme n'utilise que des fonctions standard (`fetch`, `Request`, `crypto.subtle`) : il marche aussi avec Node 20, il suffit de lui passer les requêtes de `/api/reservations`.

Réglages, dans les secrets de l'hébergeur : `BASEROW_JETON` (obligatoire), `BASEROW_ADRESSE` et `BASEROW_ESPACE` si le serveur ou l'espace changent.

**Changer de base** : écrivez un autre `base.js` avec les mêmes fonctions (`style/exemples.js` en montre une version courte). **Tout couper** : `serveur: ""` dans `reglages/reservations.yml`. Le formulaire prépare alors un e-mail et `comite.html` montre des personnes inventées.

### Les adresses du programme

À la suite de `/api/reservations`. Tout est en JSON ; une erreur répond `{ "erreur": "message" }`. Sauf les adresses ouvertes aux exposants (`acces`, `compte`, `connexion`, `demandes`, `benevoles`) et `installation`, elles demandent l'en-tête `Authorization: Bearer <jeton>`.

| Appel | Rôle |
|---|---|
| `GET /acces` | `{ "prete": true }` quand il ne manque rien dans Baserow |
| `GET /compte` | où payer : `{ "ouvert", "compte", "beneficiaire" }`, pour `payer.html` |
| `GET /reglages` | comité : `{ "paiement", "tarifs", "regles" }`. `PATCH /reglages/compte`, `/tarifs` (avec `mot_de_passe`) ou `/regles` les change |
| `PATCH /reglages/carte` | une zone pointée sur la carte : `zone`, `pair`, `reperes` (mètres sur le plan) |
| `POST /emplacements/adresses` | `places` : `id`, `adresse`, `carte`, et `avant`, l'adresse vue à l'écran : une place changée entre-temps n'est pas touchée |
| `POST /connexion` | `email`, `mot_de_passe` → `{ "jeton" }` |
| `POST /demandes` | le formulaire, avec `reference` et `engagement` → `{ "numero", "confirmation" }` |
| `POST /benevoles` | le formulaire des bénévoles |
| `POST /benevoles/reprendre` | comité : `de`, l'année dont on recopie l'équipe |
| `POST /edition` | comité : l'état des places suit l'édition en préparation → `{ "maj", "edition_prete" }` |
| `POST /installation` | `email`, `mot_de_passe`, `envois`, `arreter`, `annuler`, `apercu` → `{ "fini", "fait", "autres", "envois" }`, à relancer tant que `fini` est faux. `apercu` montre ce qui manque sans rien ajouter |
| `GET /liste/{tableau}` | emplacements, brocanteurs, demandes, reservations, benevoles, taches, modeles |
| `POST`, `PATCH`, `DELETE /{tableau}[/{id}]` | ajouter, changer, effacer |
| `POST /demandes/{id}/traiter` | `brocanteur` et `champs` à mettre à jour, ou rien pour un nouveau profil |
| `POST /demandes/{id}/refuser` | `apercu` ou `sans_mail` |
| `POST /reservations/{id}/courrier` | `genre`, `date`, `apercu` |
| `POST /brocanteurs/{id}/fusionner` | `avec` : le profil qui disparaît, `choix` : pour chaque information, `ancien`, `nouveau` ou `deux` |
| `PATCH /modeles/{genre}`, `POST /modeles/{genre}/essai` | changer un e-mail ; l'envoyer à `a`, dans `langue`, avec une personne inventée |
| `POST /photos` | une photo JPEG, déposée dans Baserow → `{ "adresse" }` |
| `POST /releves` | `lignes` : `recu_le`, `montant`, `payeur`, `communication` → les nouvelles, et `connus` |
| `POST /releves/{id}/valider`, `/retirer`, `/remettre` | `reservation` pour valider |
| `GET /courriers`, `POST /courriers/{id}/renvoyer` | l'état des e-mails |
| `GET /historique/{references}` | qui a fait quoi ; plusieurs références se séparent par `\|` |

Les écritures répondent `{ "maj": { tableau: [lignes] }, "efface": { tableau: [ids] } }`.

`reference` est un secret tiré au hasard par la page de l'exposant : la même référence, dans les 48 heures et avant le traitement, corrige la demande au lieu d'en créer une autre.

### L'ancienne version

`supabase/` ne sert plus à ce programme. Gardez-le tant que le comité n'a pas vérifié ses données, puis supprimez-le.

## Données personnelles

- Le navigateur ne lit jamais Baserow : seul le programme a la clé, et seuls les membres de l'espace entrent.
- Les remarques des places contiennent des noms de familles : elles restent dans Baserow et la page du comité, jamais sur le site ni dans ce dépôt.
- Le comité doit décider combien de temps il garde les demandes. Une ligne effacée reste trois jours dans la corbeille de Baserow.
- Un fichier Excel exporté contient des adresses et des numéros de téléphone : ne le publiez pas.
