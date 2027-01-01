// Les tableaux du Baserow du comité : leurs noms, leurs colonnes et les choix des listes.
// Demandes, Brocanteurs, Emplacements et Réservations existaient avant ce site : ce sont ceux du comité. Leurs colonnes d'origine
// (« deja ») ne sont jamais changées. Les autres colonnes et les autres tableaux sont ajoutés par installation.js s'ils manquent.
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
/** Une colonne d'origine du comité. */
const deja = (type) => ({ ...type, deja: true });
/** Une référence que Baserow écrit lui-même, d'après les autres colonnes. */
const formule = { ...texte, deja: true, seul: true };
const formulePrix = { type: "number", number_decimal_places: 1, deja: true, seul: true };
/** Une valeur calculée à la lecture : elle n'a pas de colonne. */
const calcul = (type, calculer) => [null, { ...type, calculer }];

// ---------- Les colonnes d'origine qui ne se lisent pas telles quelles ----------
// Téléphone et TVA sont des nombres dans Baserow : le premier zéro, le « + » et « BE » n'y sont pas gardés. On les remet à la lecture.
export function lireTelephone(v) {
  const n = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!n) return "";
  if (n.length > 9) return `+${n}`;
  return n.length === 9 ? `0${n}`.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)$/, "$1 $2 $3 $4") : `0${n}`.replace(/^(\d{3})(\d\d)(\d\d)(\d\d)$/, "$1 $2 $3 $4");
}
export const ecrireTelephone = (v) => String(v ?? "").replace(/\(0\)/g, "").replace(/\D/g, "").replace(/^0+/, "").replace(/^32(?=\d{8,9}$)/, "") || null;
const telephone = { type: "number", lire: lireTelephone, ecrire: ecrireTelephone };
const tva = { type: "number", lire: (v) => v ? `BE${String(v).replace(/\D/g, "").padStart(10, "0")}` : "", ecrire: (v) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "") || null };
const cote = { type: "boolean", choix: { pair: "Pair", impair: "Impair" }, lire: (v) => v ? "pair" : "impair", ecrire: (v) => v === "pair" };
const present = { type: "single_select", lire: (v) => /^présent/i.test(v?.value ?? ""), ecrire: (v) => v ? "Présent en 2026" : "Nouvel exposant" };
const modifier = { type: "single_select", lire: (v) => v?.value ?? "", ecrire: (v) => v || null };

export const DUREES = { deux_jours: "Samedi et dimanche", samedi: "Samedi", dimanche: "Dimanche" };
export const CIRCUITS = Object.fromEntries(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "M", "Grand chapiteau", "Petit chapiteau"].map((c) => [c, c]));
const LANGUES = { fr: "Français", en: "Anglais", nl: "Néerlandais" };
// DISPONIBILITE dit seulement si la place existe cette année (un échafaudage peut la bloquer). Elle ne dépend pas des réservations.
/** L'état d'une place pour un jour : la page du comité l'écrit d'après les réservations. */
const parJour = { ...deja(liste({ libre: "Libre", proposee: "Proposé", reservee: "Réservé", a_payer: "À payer", payee: "Payé" })), completer: true };
/** « pair » ou « impair », d'après le premier nombre : A012b est du côté pair. */
export const coteDe = (numero) => { const n = /\d+/.exec(numero)?.[0]; return n ? (Number(n) % 2 ? "impair" : "pair") : ""; };
/** Certaines places ne se louent que pour certains jours : c'est écrit dans leurs remarques. */
const joursDe = ({ remarques }) => /(2|deux) jours?/i.test(remarques) ? "deux_jours" : /samedi seulement/i.test(remarques) ? "samedi" : "tous";

const personne = {
  nom: ["NOM", deja(texte)], prenom: ["PRENOM", deja(texte)], rue: ["RUE_NUMERO", deja(texte)], code_postal: ["CODE_POSTAL", deja(texte)], localite: ["LOCALITE", deja(texte)],
  pays: ["PAYS", deja(texte)], email: ["EMAIL", deja(texte)], telephone: ["TELEPHONE", deja(telephone)], societe: ["NOM_SOCIETE", deja(texte)], tva: ["NUMERO_TVA", deja(tva)],
  riverain: ["RIVERAIN", oui], langue: ["LANGUE", liste(LANGUES)],
};

/** L'année d'une ligne écrite sans année, d'après sa date : après le mois d'août, on prépare l'édition suivante. */
export const editionDe = (date) => { const [annee, mois] = String(date ?? "").split("-").map(Number); return annee > 2000 ? (mois > 8 ? annee + 1 : annee) : null; };

// Les dossiers des brocanteurs et les places restent d'une année à l'autre. « parAnnee » : ces tableaux-là ont une colonne « edition »
// et une vue par année dans Baserow (installation.js). « sansAnnee » donne l'année d'une ligne qui n'en a pas.
// La première colonne d'un nouveau tableau est celle que Baserow montre dans les liens.
export const TABLEAUX = {
  emplacements: { nom: "Emplacements", deja: true, champs: {
    numero: ["EMPLACEMENT", deja(texte)], circuit: ["CIRCUIT", deja(liste(CIRCUITS))], longueur: ["LONGUEUR", deja({ type: "number", number_decimal_places: 1 })], profondeur: ["PROFONDEUR", deja({ type: "number", number_decimal_places: 1 })],
    adresse: ["ADRESSE", deja(texte)], statut: ["DISPONIBILITE", deja(liste({ disponible: "Disponible", indisponible: "Pas disponible", commercial: "Commercial" }))],
    cote: ["PAIR", deja(cote)], remarques: ["REMARQUES", deja(long)], samedi: ["STATUT_RESERVATION_SAMEDI", parJour], dimanche: ["STATUT_RESERVATION_DIMANCHE", parJour],
    carte: ["LIEN_GOOGLE_MAPS", texte],
    // Des formules de Baserow : surface × prix. Le site lit leur résultat, et ne change que les prix qu'elles contiennent (base.js, changerTarifs).
    prix_1_jour: ["PRIX_1_JOUR", formulePrix], prix_2_jours: ["PRIX_2_JOURS", formulePrix], jours: calcul(liste({ tous: "Tous", deux_jours: "Deux jours seulement", samedi: "Samedi seulement" }), joursDe),
  },
  // Le côté de la rue se lit dans le numéro. La case PAIR est parfois oubliée : elle ne sert que si le numéro n'a pas de chiffre.
  apres: (p) => ({ ...p, cote: coteDe(p.numero) || p.cote }) },
  brocanteurs: { nom: "Brocanteurs", deja: true, champs: {
    ref: ["REF_BROCANTEUR", formule], ...personne, reduction: ["REDUCTION", nombre], remarques: ["REMARQUES", long], nom_complet: calcul(texte, (b) => `${b.nom} ${b.prenom}`.trim()),
  } },
  demandes: { nom: "Demandes", deja: true, parAnnee: true, sansAnnee: (d) => editionDe(d.recue_le), champs: {
    recue_le: ["DATE_DEMANDE", { ...deja(texte), seul: true }], statut: ["STATUT_DEMANDE", { ...deja(liste({ nouvelle: "A traiter", en_cours: "En cours", traitee: "Terminée", refusee: "Refusée" })), completer: true }],
    ...personne, marchandises: ["MARCHANDISE", deja(long)], present: ["STATUT_EXPOSANT", deja(present)], places_precedentes: ["NUMERO_EMPLACEMENT", deja(texte)],
    changer_taille: ["MODIFIER_EMPLACEMENT", deja(modifier)], description: ["DESCRIPTION_EMPLACEMENT", deja(long)],
    duree: ["NOMBRE_JOURS", deja(liste({ deux_jours: "2 jours", samedi: "1 jour - Samedi", dimanche: "1 jour - Dimanche" }))], remarques: ["REMARQUES", deja(long)],
    brocanteur: ["Brocanteurs", deja(lien("brocanteurs"))], copie: ["STATUT_COPIE", deja(liste({ a_traiter: "A traiter", copie: "Copié", doublon: "Doublon détecté", ignore: "Ignoré" }))],
    numero: ["REF_DEMANDE", formule], edition: ["EDITION", entier], meme_place: ["MEME_EMPLACEMENT", oui], circuit: ["CIRCUIT", texte], longueur: ["LONGUEUR_DESIREE", nombre], profondeur: ["PROFONDEUR_DESIREE", nombre],
    note: ["NOTE_COMITE", long], origine: ["ORIGINE", liste({ site: "Site", permanence: "Permanence" })], reference: ["REFERENCE", unique],
  },
  // MODIFIER_EMPLACEMENT vaut NON pour garder exactement sa place, OUI pour changer de taille ou de place. MEME_EMPLACEMENT dit lequel des deux.
  avant: (d) => "present" in d ? { ...d, changer_taille: !d.present ? "" : d.meme_place && !d.changer_taille ? "NON" : "OUI" } : d,
  // Une demande peut aussi arriver par le formulaire de Baserow ou être écrite à la main : on complète ce qui manque.
  apres(d) {
    const meme = d.present && (d.meme_place || d.changer_taille === "NON");
    return { ...d, statut: d.statut || "nouvelle", langue: d.langue || "fr", duree: d.duree || "deux_jours", meme_place: meme, changer_taille: meme && d.changer_taille === "OUI", edition: d.edition ?? editionDe(d.recue_le) };
  } },
  reservations: { nom: "Réservations", deja: true, parAnnee: true, champs: {
    numero: ["Nom", deja(texte)], brocanteur: ["BROCANTEUR", deja(lien("brocanteurs"))], emplacements: ["EMPLACEMENTS", deja(lien("emplacements"))],
    statut: ["STATUT", liste({ a_placer: "À placer", proposee: "Proposée", confirmee: "Confirmée", a_payer: "À payer", payee: "Payée", annulee: "Annulée" })],
    edition: ["EDITION", entier], demande: ["DEMANDE", lien("demandes", false)], duree: ["DUREE", liste(DUREES)], longueur: ["LONGUEUR_TOTALE", nombre], surface: ["SURFACE_TOTALE", nombre], prix: ["PRIX", nombre],
    creee_le: ["DATE_RESERVATION", moment], proposee_le: ["DATE_PROPOSITION", jour], reponse_avant: ["DATE_LIMITE", jour], confirmee_le: ["DATE_CONFIRMATION", jour],
    paiement_demande_le: ["DATE_DEMANDE_PAIEMENT", jour], montant_paye: ["MONTANT_PAYE", nombre], paye_le: ["DATE_PAIEMENT", jour], mode_paiement: ["MODE_PAIEMENT", liste({ virement: "Virement", cash: "Cash", mixte: "Cash et virement" })], commentaires: ["COMMENTAIRES", long],
  },
  apres: (r, edition) => ({ ...r, statut: r.statut || (r.emplacements.length ? "confirmee" : "a_placer"), duree: r.duree || "deux_jours", edition: r.edition ?? edition }) },
  // L'argent reçu, lu dans le relevé de la banque. « facultatif » : sans ce tableau, tout le reste du site marche.
  releves: { nom: "Relevé bancaire", facultatif: true, champs: {
    payeur: ["Payé par", texte], recu_le: ["Reçu le", jour], montant: ["Montant", nombre], communication: ["Communication", long],
    statut: ["Statut", liste({ a_valider: "À valider", valide: "Validé", retire: "Retiré" })], pour: ["Pour", texte], reservation: ["Ligne de la réservation", entier],
    importe_le: ["Importé le", moment], reference: ["Référence", unique],
  } },
  // Ce que le comité écrit dans « Règles et prix » : une ligne par réglage (compte, beneficiaire, regles), et les profils vérifiés (differents : « 12-40, 15-88 », les numéros de ligne). Sans ce tableau, le site garde ses réglages de départ.
  reglages: { nom: "Réglages", facultatif: true, champs: { cle: ["Réglage", unique], valeur: ["Valeur", long], change_le: ["Changé le", moment] } },
  courriers: { nom: "E-mails", champs: {
    objet: ["Objet", texte], a: ["À", texte], genre: ["Type", texte], numero: ["Numéro", texte], statut: ["Statut", { ...liste({ a_envoyer: "À envoyer", en_cours: "Envoi en cours", envoye: "Envoyé", annule: "Annulé" }), completer: true }],
    cree_le: ["Créé le", moment], message: ["Message", long],
  } },
  modeles: { nom: "Modèles d'e-mails", champs: {
    cle: ["Modèle", unique], quand: ["Quand", texte], objet_fr: ["Objet", texte], texte_fr: ["Texte", long],
    objet_en: ["Objet (anglais)", texte], texte_en: ["Texte (anglais)", long], objet_nl: ["Objet (néerlandais)", texte], texte_nl: ["Texte (néerlandais)", long],
    titre_fr: ["Titre", texte], titre_en: ["Titre (anglais)", texte], titre_nl: ["Titre (néerlandais)", texte], photo: ["Photo", texte],
  } },
  benevoles: { nom: "Bénévoles", parAnnee: true, champs: {
    nom: ["Nom", texte], prenom: ["Prénom", texte], email: ["E-mail", texte], gsm: ["GSM", texte],
    disponible: ["Disponible", liste({ week_end: "Tout le week-end", vendredi: "Vendredi", samedi: "Samedi", dimanche: "Dimanche" })],
    statut: ["Statut", liste({ nouveau: "À contacter", confirme: "Confirmé", absent: "Ne vient pas" })], souhait: ["Souhait", long], note: ["Note du comité", long], reference: ["Référence", unique],
    edition: ["Édition", entier],
  }, apres: (b, edition) => ({ ...b, edition: b.edition ?? edition }) },
  taches: { nom: "Tâches", parAnnee: true, sansAnnee: (t) => Number(String(t.jour ?? "").slice(0, 4)) || null, champs: {
    titre: ["Tâche", texte], jour: ["Jour", jour], debut: ["Début", texte], fin: ["Fin", texte], lieu: ["Lieu", texte], besoin: ["Personnes nécessaires", entier],
    responsable: ["Responsable", texte], detail: ["Travail à faire", long], inscrits: ["Inscrits", lien("benevoles")],
    edition: ["Édition", entier],
  }, apres: (t, edition) => ({ ...t, edition: t.edition ?? TABLEAUX.taches.sansAnnee(t) ?? edition }) },
  historique: { nom: "Historique", champs: {
    quoi: ["Action", texte], qui: ["Qui", texte], quand: ["Quand", moment], numero: ["Numéro", texte],
  } },
};
/** Le titre d'un choix, par exemple choix("demandes", "statut").nouvelle. */
export const choix = (tableau, champ) => TABLEAUX[tableau].champs[champ][1].choix;
