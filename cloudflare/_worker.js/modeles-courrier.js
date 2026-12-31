// Les e-mails de départ, d'après le cahier des charges. L'installation les copie dans le tableau « Modèles d'e-mails »
// de Baserow : c'est là que le comité change les textes. Ceux-ci ne servent plus que si un modèle manque.
// Entre accolades : {prenom}, {nom}, {numero}, {annee}, {date} et {donnees}, le tableau des informations de l'e-mail.
// Une ligne vide sépare deux paragraphes. Le logo, le titre, la photo, les étapes et la signature s'ajoutent tout seuls :
// « titre », « photo » (contenu/images/newsletter/) et « etape » (de 1 à 4, 0 pour ne pas les montrer) se changent ici.
const merci = { fr: "Cordialement.", en: "Kind regards.", nl: "Met vriendelijke groeten." };

/** L'avis au comité : son workflow reste arrêté tant que le comité ne l'active pas. */
export const AU_COMITE = "nouvelle_demande";
/** Un workflow de Baserow par e-mail, dans l'ordre où ils servent. */
export const ENVOIS = {
  demande_recue: "1. Demande reçue, accusé à l'exposant", nouvelle_demande: "2. Demande reçue, avis au comité", refus: "3. Demande refusée",
  paiement: "4. Place attribuée et paiement", rappel: "5. Rappel de paiement", paiement_recu: "6. Paiement reçu",
};
/** Des noms essayés puis retirés : l'installation remet ceux d'avant. */
export const NOMS_RETIRES = {
  demande_recue: "1. Demande reçue : prévenir l'exposant", nouvelle_demande: "2. Demande reçue : prévenir le comité", refus: "3. Demande refusée : prévenir l'exposant",
  paiement: "4. Place décidée : envoyer la place et le paiement", rappel: "5. Paiement en retard : envoyer un rappel", paiement_recu: "6. Paiement reçu : envoyer la confirmation",
};
/** Les titres d'étapes essayés le 31 décembre 2026, puis retirés à la demande du comité : l'installation les efface. */
export const TITRES_RETIRES = (genre) => {
  const quoi = { demande_recue: "Demande reçue", nouvelle_demande: "Avis au comité", refus: "Demande refusée", paiement: "Place et paiement", rappel: "Rappel de paiement", paiement_recu: "Paiement reçu" }[genre];
  return {
    depart: "Toutes les 2 minutes", liste: `Chercher les e-mails « ${quoi} » qui attendent`, boucle: "Pour chaque e-mail trouvé, un par un",
    debut: "Noter « Envoi en cours », pour ne pas l'envoyer deux fois", envoi: `Envoyer l'e-mail « ${quoi} » ${genre === AU_COMITE ? "au comité" : "à l'exposant"}`, fin: "Noter « Envoyé »",
  };
};

export const MODELES = {
  demande_recue: {
    titre: { fr: "Votre demande est bien arrivée", en: "We have received your request", nl: "Uw aanvraag is goed aangekomen" }, etape: 1, photo: "village",
    quand: "Quand un exposant envoie le formulaire",
    objet: { fr: "Nous avons bien reçu votre demande {numero}", en: "We have received your request {numero}", nl: "We hebben uw aanvraag {numero} ontvangen" },
    texte: {
      fr: `Bonjour,\n\nNous avons bien reçu votre demande d'emplacement. Celle-ci sera traitée dans les plus brefs délais. Ce n'est pas encore une réservation : attendez notre confirmation.\n\nVotre demande :\n\n{donnees}\n\n${merci.fr}`,
      en: `Hello,\n\nWe have received your request for a stand. We will deal with it as soon as possible. It is not a booking yet: please wait for our confirmation.\n\nYour request:\n\n{donnees}\n\n${merci.en}`,
      nl: `Hallo,\n\nWe hebben uw aanvraag voor een standplaats goed ontvangen. We behandelen ze zo snel mogelijk. Het is nog geen reservering: wacht op onze bevestiging.\n\nUw aanvraag:\n\n{donnees}\n\n${merci.nl}`,
    },
  },
  nouvelle_demande: {
    titre: { fr: "Une nouvelle demande est arrivée" }, etape: 0, photo: "",
    quand: "Au comité, quand une demande arrive",
    objet: { fr: "Nouvelle demande {numero} : {prenom} {nom}" },
    texte: { fr: "Une nouvelle demande d'emplacement est arrivée.\n\n{donnees}\n\nElle attend dans la page du comité, sous « Demandes à traiter »." },
  },
  paiement: {
    titre: { fr: "Votre emplacement est attribué", en: "Your stand is ready", nl: "Uw standplaats is toegewezen" }, etape: 3, photo: "exposants",
    quand: "Quand le comité demande les paiements : la place et le paiement",
    objet: { fr: "Brocante de Temploux {annee} : votre emplacement et le paiement, réservation {numero}", en: "Temploux Flea Market {annee}: your stand and payment, booking {numero}", nl: "Brocante de Temploux {annee}: uw standplaats en betaling, reservering {numero}" },
    texte: {
      fr: `Bonjour,\n\nVoici votre emplacement pour la brocante de Temploux {annee}. Pour le garder, merci de payer avant le {date}.\n\n{donnees}\n\nRecopiez bien la communication : elle nous permet de retrouver votre paiement.\n\n${merci.fr}`,
      en: `Hello,\n\nHere is your stand at the Temploux Flea Market {annee}. To keep it, please pay before {date}.\n\n{donnees}\n\nPlease copy the reference exactly: it lets us find your payment.\n\n${merci.en}`,
      nl: `Hallo,\n\nHier is uw standplaats op de Brocante de Temploux {annee}. Betaal vóór {date} om ze te behouden.\n\n{donnees}\n\nNeem de mededeling precies over: zo vinden wij uw betaling terug.\n\n${merci.nl}`,
    },
  },
  rappel: {
    titre: { fr: "Votre paiement n'est pas encore arrivé", en: "We have not received your payment yet", nl: "Uw betaling is nog niet aangekomen" }, etape: 3, photo: "",
    quand: "Quand le paiement n'est pas arrivé",
    objet: { fr: "Rappel : paiement de votre emplacement, réservation {numero}", en: "Reminder: payment for your stand, booking {numero}", nl: "Herinnering: betaling van uw standplaats, reservering {numero}" },
    texte: {
      fr: `Bonjour,\n\nNous n'avons pas encore reçu le paiement de votre emplacement. Merci de payer avant le {date}. Si vous venez de payer, ne tenez pas compte de ce message.\n\n{donnees}\n\n${merci.fr}`,
      en: `Hello,\n\nWe have not yet received the payment for your stand. Please pay before {date}. If you have just paid, please ignore this message.\n\n{donnees}\n\n${merci.en}`,
      nl: `Hallo,\n\nWe hebben de betaling van uw standplaats nog niet ontvangen. Betaal vóór {date}. Hebt u net betaald, dan hoeft u niets te doen.\n\n{donnees}\n\n${merci.nl}`,
    },
  },
  paiement_recu: {
    titre: { fr: "Merci, votre emplacement est réservé", en: "Thank you, your stand is booked", nl: "Bedankt, uw standplaats is gereserveerd" }, etape: 4, photo: "visiteurs",
    quand: "Automatique, quand le comité note un paiement complet",
    objet: { fr: "Paiement bien reçu, réservation {numero}", en: "Payment received, booking {numero}", nl: "Betaling ontvangen, reservering {numero}" },
    texte: {
      fr: `Bonjour,\n\nNous avons bien reçu votre paiement. Votre emplacement est réservé.\n\n{donnees}\n\nÀ bientôt à Temploux !\n\n${merci.fr}`,
      en: `Hello,\n\nWe have received your payment. Your stand is booked.\n\n{donnees}\n\nSee you soon in Temploux!\n\n${merci.en}`,
      nl: `Hallo,\n\nWe hebben uw betaling goed ontvangen. Uw standplaats is gereserveerd.\n\n{donnees}\n\nTot binnenkort in Temploux!\n\n${merci.nl}`,
    },
  },
  refus: {
    titre: { fr: "Votre demande d'emplacement", en: "Your stand request", nl: "Uw aanvraag voor een standplaats" }, etape: 0, photo: "",
    quand: "Quand le comité refuse une demande",
    objet: { fr: "Votre demande d'emplacement {numero}", en: "Your stand request {numero}", nl: "Uw aanvraag voor een standplaats {numero}" },
    texte: {
      fr: `Bonjour,\n\nNous ne pouvons malheureusement pas vous donner d'emplacement pour la brocante de Temploux {annee}. Merci de votre intérêt.\n\n${merci.fr}`,
      en: `Hello,\n\nUnfortunately we cannot offer you a stand at the Temploux Flea Market {annee}. Thank you for your interest.\n\n${merci.en}`,
      nl: `Hallo,\n\nHelaas kunnen we u geen standplaats geven op de Brocante de Temploux {annee}. Bedankt voor uw interesse.\n\n${merci.nl}`,
    },
  },
};
/** L'ancien texte de la demande de paiement. S'il est encore tel quel dans Baserow, l'installation le remplace ; un texte changé par le comité reste. */
export const ANCIENS = { paiement: {
  objet_fr: "Brocante de Temploux {annee} : paiement de votre emplacement, réservation {numero}",
  texte_fr: `Bonjour,\n\nVoici la demande de paiement de votre emplacement pour la brocante de Temploux {annee}. Merci de payer avant le {date}.\n\n{donnees}\n\nRecopiez bien la communication : elle nous permet de retrouver votre paiement.\n\n${merci.fr}`,
  objet_en: "Temploux Flea Market {annee}: payment for your stand, booking {numero}",
  texte_en: `Hello,\n\nHere is the payment request for your stand at the Temploux Flea Market {annee}. Please pay before {date}.\n\n{donnees}\n\nPlease copy the reference exactly: it lets us find your payment.\n\n${merci.en}`,
  objet_nl: "Brocante de Temploux {annee}: betaling van uw standplaats, reservering {numero}",
  texte_nl: `Hallo,\n\nHier is het betalingsverzoek voor uw standplaats op de Brocante de Temploux {annee}. Betaal vóór {date}.\n\n{donnees}\n\nNeem de mededeling precies over: zo vinden wij uw betaling terug.\n\n${merci.nl}`,
} };
/** Les mêmes, comme des lignes du tableau « Modèles d'e-mails ». */
export const lignesModeles = () => Object.entries(MODELES).map(([cle, { quand, objet, texte }]) => ({
  cle, quand, ...Object.fromEntries(["fr", "en", "nl"].flatMap((l) => [[`objet_${l}`, objet[l] ?? ""], [`texte_${l}`, texte[l] ?? ""]])),
}));
