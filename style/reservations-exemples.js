// Des demandes inventées, pour essayer comite.html tant qu'aucun serveur n'est réglé. Rien n'est enregistré.
import { emplacementsExemples } from "./emplacements-exemples.js";
const commun = { langue: "fr", telephone: "", tva: "", circuits: "", emplacements_souhaites: "", collections: "", laissez_passer: 1, remarque: "", statut: "recu", zone: "", emplacement: "", contiguite_confirmee: false, montant: null, paiement_demande_le: null, paye_le: null, note: "" };
const exemples = [
  { numero: "270105-001", recue_le: "2027-01-05T08:12:00Z", situation: "ancien", prenom: "Exemple", nom: "Delvaux", rue: "Rue du Moulin", numero_maison: "12", code_postal: "5000", localite: "Namur", gsm: "0400 00 00 01", email: "delvaux@example.com", genre: "brocante", jours: "deux_jours", facade: 6, profondeur: 3, circuits: "C, A, D", emplacements_souhaites: "C-14, A-07", laissez_passer: 2, statut: "place", zone: "C", emplacement: "C-14", montant: 171, paiement_demande_le: "2027-05-28", paye_le: "2027-06-02", remarque: "Même place qu'en 2026, devant le numéro 14." },
  { numero: "270105-002", recue_le: "2027-01-05T17:40:00Z", situation: "riverain", prenom: "Exemple", nom: "Lambert", rue: "Rue Saint-Antoine", numero_maison: "3", code_postal: "5020", localite: "Temploux", gsm: "0400 00 00 02", email: "lambert@example.com", genre: "brocante", jours: "deux_jours", facade: 4, profondeur: 2, circuits: "G", emplacements_souhaites: "G-08", statut: "paye", zone: "G", emplacement: "G-08", montant: 76, paiement_demande_le: "2027-05-28", paye_le: "2027-05-30" },
  { numero: "270118-001", recue_le: "2027-01-18T10:05:00Z", situation: "ancien", prenom: "Voorbeeld", nom: "Peeters", rue: "Kerkstraat", numero_maison: "45", code_postal: "3000", localite: "Leuven", gsm: "0400 00 00 03", email: "peeters@example.com", langue: "nl", genre: "collections", jours: "deux_jours", facade: 5, profondeur: 2, circuits: "A, B, C", collections: "Postkaarten, blikken speelgoed", statut: "recu" },
  { numero: "270202-001", recue_le: "2027-02-02T19:22:00Z", situation: "ancien_change", prenom: "Exemple", nom: "Marchal", rue: "Avenue des Tilleuls", numero_maison: "8 b", code_postal: "4000", localite: "Liège", gsm: "0400 00 00 04", email: "marchal@example.com", genre: "les_deux", jours: "deux_jours", facade: 8, profondeur: 3, circuits: "D, E, F", collections: "Vinyles, BD anciennes", laissez_passer: 2, tva: "BE 0000.000.000", statut: "incomplet", note: "Attend la confirmation du nombre de mètres." },
  { numero: "270415-001", recue_le: "2027-04-15T06:01:00Z", situation: "nouveau", prenom: "Example", nom: "Taylor", rue: "Mill Lane", numero_maison: "27", code_postal: "CT1 1AA", localite: "Canterbury", gsm: "+44 7700 900000", email: "taylor@example.com", langue: "en", genre: "collections", jours: "deux_jours", facade: 3, profondeur: 2, circuits: "A, C, G", collections: "Tin toys, postcards" },
  { numero: "270415-002", recue_le: "2027-04-15T06:03:00Z", situation: "nouveau", prenom: "Exemple", nom: "Noël", rue: "Place du Marché", numero_maison: "1", code_postal: "5060", localite: "Sambreville", gsm: "0400 00 00 06", email: "noel@example.com", genre: "brocante", jours: "samedi", facade: 4, profondeur: 2 },
  { numero: "270415-003", recue_le: "2027-04-15T06:10:00Z", situation: "nouveau", prenom: "Exemple", nom: "Baudoin", rue: "Rue des Écoles", numero_maison: "19", code_postal: "5190", localite: "Spy", gsm: "0400 00 00 07", email: "baudoin@example.com", genre: "brocante", jours: "dimanche", facade: 3, profondeur: 1.5, statut: "annule", note: "S'est désisté par téléphone." },
  { numero: "270415-004", recue_le: "2027-04-15T06:20:00Z", situation: "nouveau", prenom: "Exemple", nom: "Collection", rue: "Rue des Écoles", numero_maison: "21", code_postal: "5190", localite: "Spy", gsm: "0400 00 00 08", email: "collection@example.com", genre: "collections", jours: "samedi", facade: 4, profondeur: 2, circuits: "E", remarque: "Demande fictive pour essayer le tarif du chapiteau." },
];

export function ouvrirExemples(edition) {
  let demandes = exemples.map((d) => ({ ...commun, ...d, edition, modifiee_le: d.recue_le }));
  return {
    lister: async () => structuredClone(demandes),
    listerEmplacements: async () => structuredClone(emplacementsExemples),
    modifier: async (numero, changements) => { Object.assign(demandes.find((d) => d.numero === numero), changements); },
    envoyerPaiement: async () => false,
    supprimer: async (numero) => { demandes = demandes.filter((d) => d.numero !== numero); },
  };
}
