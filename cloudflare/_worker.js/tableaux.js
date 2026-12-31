// Les tableaux du Baserow du comité : leurs noms, leurs colonnes et les choix des listes.
// Le même fichier sert à créer les tableaux (installation.js) et à les lire (base.js).
// À gauche, le nom utilisé dans le code. À droite, ce que le comité voit dans Baserow : pour renommer une colonne
// dans Baserow, changez aussi le nom ici.
const texte = { type: "text" };
const long = { type: "long_text" };
const nombre = { type: "number", number_decimal_places: 2 };
const entier = { type: "number", number_decimal_places: 0 };
const oui = { type: "boolean" };
const jour = { type: "date", date_format: "EU" };
const moment = { type: "date", date_format: "EU", date_include_time: true, date_time_format: "24", date_force_timezone: "Europe/Brussels" };
const liste = (choix) => ({ type: "single_select", choix });
const lien = (vers, plusieurs = true) => ({ type: "link_row", vers, link_row_multiple_relationships: plusieurs });
/** Une valeur qui ne peut pas exister deux fois. */
const unique = { ...texte, unique: true };

export const DUREES = { deux_jours: "Samedi et dimanche", samedi: "Samedi", dimanche: "Dimanche" };
export const CIRCUITS = Object.fromEntries(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "M", "Grand chapiteau", "Petit chapiteau"].map((c) => [c, c]));
const LANGUES = { fr: "Français", en: "Anglais", nl: "Néerlandais" };

const personne = {
  nom: ["Nom", texte], prenom: ["Prénom", texte], rue: ["Rue", texte], numero_maison: ["Numéro de maison", texte],
  code_postal: ["Code postal", texte], localite: ["Localité", texte], pays: ["Pays", liste(Object.fromEntries(["Belgique", "France", "Luxembourg", "Pays-Bas", "Allemagne", "Royaume-Uni", "Autre"].map((p) => [p, p])))],
  email: ["E-mail", texte], telephone: ["Téléphone", texte], societe: ["Société", texte], tva: ["N° TVA", texte], riverain: ["Riverain", oui],
  langue: ["Langue", liste(LANGUES)],
};

// La première colonne de chaque tableau est celle que Baserow montre dans les liens.
export const TABLEAUX = {
  emplacements: { nom: "Emplacements", champs: {
    numero: ["Numéro", unique], circuit: ["Circuit", liste(CIRCUITS)], longueur: ["Longueur (m)", nombre], profondeur: ["Profondeur (m)", nombre],
    adresse: ["Adresse", texte], statut: ["Statut", liste({ disponible: "Disponible", indisponible: "Pas disponible", commercial: "Commercial" })],
    jours: ["Jours possibles", liste({ tous: "Tous", deux_jours: "Deux jours seulement", samedi: "Samedi seulement" })],
    cote: ["Côté", liste({ pair: "Pair", impair: "Impair" })], remarques: ["Remarques", long], carte: ["Google Maps", texte],
  } },
  brocanteurs: { nom: "Brocanteurs", champs: {
    nom_complet: ["Brocanteur", texte], ...personne, reduction: ["Réduction (%)", nombre], remarques: ["Remarques", long],
    cree_le: ["Créé le", moment], modifie_le: ["Modifié le", moment],
  } },
  demandes: { nom: "Demandes", champs: {
    numero: ["Numéro", unique], statut: ["Statut", liste({ nouvelle: "Nouvelle demande", en_cours: "En cours de traitement", traitee: "Traitée", refusee: "Refusée" })],
    recue_le: ["Reçue le", moment], edition: ["Édition", entier], ...personne, marchandises: ["Marchandises", long],
    present: ["Présent l'année précédente", oui], meme_place: ["Garde le même emplacement", oui], places_precedentes: ["Emplacement", texte],
    changer_taille: ["Modifier l'emplacement", oui], circuit: ["Circuit", texte], longueur: ["Longueur désirée (m)", nombre], profondeur: ["Profondeur désirée (m)", nombre],
    duree: ["Durée", liste(DUREES)], remarques: ["Remarques", long], note: ["Note du comité", long],
    origine: ["Origine", liste({ site: "Site", permanence: "Permanence" })], reference: ["Référence", unique],
  } },
  reservations: { nom: "Réservations", champs: {
    numero: ["Numéro", unique], statut: ["Statut", liste({ a_placer: "À placer", proposee: "Proposée", confirmee: "Confirmée", a_payer: "À payer", payee: "Payée", annulee: "Annulée" })],
    edition: ["Édition", entier], brocanteur: ["Brocanteur", lien("brocanteurs", false)], demande: ["Demande", lien("demandes", false)], emplacements: ["Emplacements", lien("emplacements")],
    duree: ["Durée", liste(DUREES)], longueur: ["Longueur totale (m)", nombre], surface: ["Surface totale (m²)", nombre], prix: ["Prix (€)", nombre],
    creee_le: ["Date de la réservation", moment], proposee_le: ["Proposée le", jour], reponse_avant: ["Réponse attendue avant le", jour], confirmee_le: ["Confirmée le", jour],
    paiement_demande_le: ["Paiement demandé le", jour], montant_paye: ["Montant payé (€)", nombre], paye_le: ["Date du paiement", jour], commentaires: ["Commentaires", long],
  } },
  courriers: { nom: "E-mails", champs: {
    objet: ["Objet", texte], a: ["À", texte], genre: ["Type", texte], numero: ["Numéro", texte], statut: ["Statut", liste({ a_envoyer: "À envoyer", en_cours: "Envoi en cours", envoye: "Envoyé" })],
    cree_le: ["Créé le", moment], message: ["Message", long],
  } },
  modeles: { nom: "Modèles d'e-mails", champs: {
    cle: ["Modèle", unique], quand: ["Quand", texte], objet_fr: ["Objet", texte], texte_fr: ["Texte", long],
    objet_en: ["Objet (anglais)", texte], texte_en: ["Texte (anglais)", long], objet_nl: ["Objet (néerlandais)", texte], texte_nl: ["Texte (néerlandais)", long],
  } },
  benevoles: { nom: "Bénévoles", champs: {
    nom: ["Nom", texte], prenom: ["Prénom", texte], email: ["E-mail", texte], gsm: ["GSM", texte],
    disponible: ["Disponible", liste({ week_end: "Tout le week-end", vendredi: "Vendredi", samedi: "Samedi", dimanche: "Dimanche" })],
    statut: ["Statut", liste({ nouveau: "À contacter", confirme: "Confirmé", absent: "Ne vient pas" })], souhait: ["Souhait", long], note: ["Note du comité", long], reference: ["Référence", unique],
  } },
  taches: { nom: "Tâches", champs: {
    titre: ["Tâche", texte], jour: ["Jour", jour], debut: ["Début", texte], fin: ["Fin", texte], lieu: ["Lieu", texte], besoin: ["Personnes nécessaires", entier],
    responsable: ["Responsable", texte], detail: ["Travail à faire", long], inscrits: ["Inscrits", lien("benevoles")],
  } },
  historique: { nom: "Historique", champs: {
    quoi: ["Action", texte], qui: ["Qui", texte], quand: ["Quand", moment], numero: ["Numéro", texte],
  } },
};
/** Le titre d'un choix, par exemple choix("demandes", "statut").nouvelle. */
export const choix = (tableau, champ) => TABLEAUX[tableau].champs[champ][1].choix;
