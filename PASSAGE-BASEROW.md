# Passer les réservations à Baserow

Étude du 27 décembre 2026. Rien n'est migré et rien n'a encore été essayé sur un vrai Baserow : il faut d'abord un accès. À lire après `RESERVATIONS.md`.

## Ce que montre le site actuel

- `www.temploux.be/brocante/` est fait avec **Lauyan TOWeb 5.2.9**, un logiciel de création de sites. C'est écrit dans le code de ses pages, comme dans celles du portail `www.temploux.be`.
- Aucune des 250 adresses de `www.temploux.be` contrôlées ne mentionne Baserow. Le seul formulaire de ces pages est la recherche. Le formulaire de réservation est un PDF à renvoyer par e-mail ou par courrier.
- Le théâtre, `infos.temploux.be` et `salle.temploux.be` utilisent WordPress.
- Baserow est une base de données en ligne. Le comité peut très bien s'en servir en interne, pour la liste des exposants par exemple : cela ne se voit pas de l'extérieur.

## Questions au comité ou à son informaticien

1. Utilisez-vous Baserow, et pour quoi : exposants, bénévoles, autre chose ?
2. Est-ce la version en ligne (baserow.io) ou une version installée sur votre propre serveur ? Quelle formule, et à quel nom est le compte ?
3. Quels tableaux et quelles colonnes existent déjà ? Une copie vide, ou une capture des titres de colonnes, suffit. N'envoyez pas de données d'exposants.
4. Le nouveau site doit-il écrire dans ces tableaux ou dans un tableau à part ?
5. Qui publie le site TOWeb, et chez quel hébergeur ? Peut-on y installer un petit programme PHP ?
6. Le comité préfère-t-il suivre les demandes dans Baserow ou dans la page `comite.html` ?

## Ce que Baserow change

Baserow remplace la base de données, pas tout Supabase. Les pages du site et les six adresses décrites dans `RESERVATIONS.md` restent les mêmes.

```
Formulaire, comite.html ── petit serveur ── Baserow
                                └─ e-mails
```

**Le petit serveur reste obligatoire.** La clé de Baserow donne accès aux lignes des tableaux : placée dans une page du site, n'importe qui pourrait la copier et lire les adresses des exposants. Le serveur peut être un programme PHP chez l'hébergeur de temploux.be, s'il l'accepte, ou une fonction Cloudflare.

| Aujourd'hui dans Supabase | Avec Baserow |
|---|---|
| Table `demandes` | Un tableau `demandes`, mêmes colonnes |
| Numéro `261227-001` donné par la base | Donné par le petit serveur, avec un tableau `numeros` (voir plus bas) |
| Mots de passe du comité | À gérer dans le petit serveur, ou chacun son compte Baserow |
| Limite contre les envois en rafale | À gérer dans le petit serveur |
| E-mails par Brevo | Inchangé |
| Export Excel de `comite.html` | Inchangé. L'export Excel de Baserow lui-même est payant, le CSV est gratuit |

## Les tableaux à créer

**`demandes`** : gardez les noms de colonnes de la table actuelle.

| Colonnes | Type Baserow |
|---|---|
| `numero`, `reference` | Texte sur une ligne, avec la contrainte « Unique with empty » |
| `prenom`, `nom`, `rue`, `numero_maison`, `code_postal`, `localite`, `gsm`, `telephone`, `tva`, `circuits`, `collections`, `zone`, `emplacement` | Texte sur une ligne |
| `email` | E-mail |
| `remarque`, `note` | Texte long |
| `langue`, `situation`, `genre`, `jours`, `statut` | Liste à choix unique |
| `edition`, `laissez_passer`, `envois` | Nombre entier |
| `facade`, `profondeur`, `montant` | Nombre à 2 décimales |
| `recue_le` | Date avec heure, écrite par le petit serveur |
| `modifiee_le` | Dernière modification |

Le code postal et les téléphones restent du texte : un nombre perdrait le zéro ou le « + » du début.

Les listes portent les mots enregistrés (`recu`, `a_payer`…). Si le comité travaille dans Baserow, mettez-y les titres lisibles (« Reçu », « À payer ») et laissez le petit serveur traduire.

**`numeros`** : une colonne `numero`, texte, avec la même contrainte. Baserow ne sait pas numéroter par jour. Le petit serveur y ajoute donc le numéro suivant du jour. Si deux demandes arrivent ensemble, Baserow refuse le doublon et le serveur essaie le numéro d'après. Ce tableau évite de redonner le numéro d'une demande effacée. Les lignes des jours passés peuvent être supprimées.

## La formule

| | Gratuite en ligne | Installée sur un serveur |
|---|---|---|
| Lignes | 3 000 par espace de travail, tous tableaux compris | Pas de limite |
| Où sont les données | Allemagne | Là où est le serveur |
| Entretien | Aucun | Mises à jour et sauvegardes à faire soi-même |

La brocante annonce environ 750 exposants. Avec une demande par exposant, la formule gratuite tient donc trois à quatre éditions, moins s'il y a beaucoup de refus ou d'autres tableaux.

Les droits différents selon les personnes sont réservés à la formule Advanced (18 $ par personne et par mois, payés à l'année). Sans elle, comptez que chaque membre invité dans Baserow peut tout voir et tout changer.

## Données personnelles

- Baserow garde un historique des modifications : 14 jours dans la formule gratuite en ligne. Une demande effacée ne disparaît donc peut-être pas tout de suite : à vérifier avant l'ouverture.
- Créez une clé limitée aux tableaux `demandes` et `numeros`. Elle n'expire jamais : supprimez-la si elle a circulé.

## Les étapes, une fois l'accès reçu

1. Créer les deux tableaux dans un espace d'essai et une clé limitée à ces tableaux.
2. Choisir où tourne le petit serveur et comment le comité se connecte.
3. Réécrire `supabase/functions/reservations/base.ts` pour Baserow. Si le serveur est en PHP, réécrire aussi `index.ts` et `courrier.ts`.
4. Essayer : deux demandes au même moment, une correction, un effacement, une connexion refusée, l'export Excel.
5. Importer `demandes`, puis mettre dans `numeros` les numéros du jour.
6. Changer `serveur` dans `reglages/reservations.yml`, faire une demande d'essai, puis supprimer le projet Supabase.

## Sources

- [Prix de Baserow](https://baserow.io/pricing) et [détail des formules](https://baserow.io/user-docs/pricing-plans)
- [API de Baserow](https://baserow.io/user-docs/database-api) et [clés d'accès](https://baserow.io/user-docs/personal-api-tokens)
- [Contrainte d'unicité](https://baserow.io/user-docs/field-value-constraints)
- [Lieu de stockage](https://baserow.io/blog/baserow-data-residency)
