// Les e-mails, envoyés par Brevo. Il faut trois réglages dans Cloudflare : BREVO_CLE, EMAIL_EXPEDITEUR (adresse validée
// chez Brevo) et EMAIL_COMITE (qui reçoit les demandes). Sans eux, le site demande à l'exposant d'envoyer lui-même son PDF.

const TYPES = {
  riverain: "Habitant de Temploux", ancien: "Ancien, même emplacement",
  ancien_change: "Ancien, autre emplacement", nouveau: "Nouveau",
};
const JOURS = { deux_jours: "Les deux jours", samedi: "Samedi", dimanche: "Dimanche" };

const CONFIRMATION = {
  fr: { objet: "Votre demande de stand", titre: "Votre demande est bien arrivée", lignes: ["Voici votre numéro de demande. Gardez-le et citez-le dans chaque message.", "Votre place n'est pas encore réservée : seule la confirmation de l'organisation compte."] },
  en: { objet: "Your stand request", titre: "We have received your request", lignes: ["Here is your request number. Keep it and quote it in every message.", "Your place is not booked yet: only the organisers' confirmation counts."] },
  nl: { objet: "Uw aanvraag voor een standplaats", titre: "We hebben uw aanvraag ontvangen", lignes: ["Dit is uw aanvraagnummer. Bewaar het en vermeld het in elk bericht.", "Uw plaats is nog niet gereserveerd: alleen de bevestiging van de organisatie telt."] },
};

const proteger = (t) =>
  String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const habiller = (titre, contenu) =>
  `<div style="max-width:600px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#51445a">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.2;color:#2b1b33">${titre}</h1>${contenu}
<p style="margin:24px 0 0">Brocante de Temploux</p></div>`;

export function ouvrirCourrier(env) {
  async function envoyer(message) {
    const reponse = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_CLE, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ sender: { name: "Brocante de Temploux", email: env.EMAIL_EXPEDITEUR }, ...message }),
    });
    if (!reponse.ok) throw new Error(`Brevo : ${reponse.status} ${await reponse.text()}`);
  }

  /** Au comité, avec le PDF rempli en pièce jointe. « Répondre » écrit à l'exposant. */
  async function prevenirComite(d, pdf) {
    const langue = d.langue === "fr" ? "" : ` (${String(d.langue).toUpperCase()})`;
    const lignes = [
      ["Type", TYPES[String(d.situation)]], ["Nom", `${d.prenom} ${d.nom}`], ["Jours", JOURS[String(d.jours)]],
      ["Stand", `${d.facade} m sur ${d.profondeur} m`], ["Zones préférées", d.circuits], ["GSM", d.gsm],
      ["E-mail", d.email], ["Laissez-passer", d.laissez_passer], ["Remarques", d.remarque],
    ];
    const tableau = lignes.filter(([, v]) => v !== "" && v != null).map(([titre, v]) =>
      `<tr><td style="padding:8px 16px 8px 0;vertical-align:top;font-weight:bold;color:#2b1b33">${titre}</td><td style="padding:8px 0">${proteger(v).replace(/\n/g, "<br>")}</td></tr>`).join("");
    await envoyer({
      to: [{ email: env.EMAIL_COMITE }],
      replyTo: { email: d.email, name: `${d.prenom} ${d.nom}` },
      subject: `[STAND ${d.edition}] ${d.numero} ${d.prenom} ${d.nom}, ${JOURS[String(d.jours)]}${langue}`,
      htmlContent: habiller(`Demande ${d.numero}`, `<table style="border-collapse:collapse">${tableau}</table><p>Le formulaire complété est en pièce jointe.</p>`),
      attachment: [{ name: `reservation-${d.numero}.pdf`, content: pdf }],
    });
  }

  /** À l'exposant. Rien de ce qu'il a tapé n'y figure : on ne peut pas s'en servir pour écrire à un inconnu. */
  async function confirmerExposant(d) {
    const t = CONFIRMATION[String(d.langue)] ?? CONFIRMATION.fr;
    await envoyer({
      to: [{ email: d.email }],
      replyTo: { email: env.EMAIL_COMITE },
      subject: `${t.objet} ${d.numero}`,
      htmlContent: habiller(t.titre, `<p>${t.lignes[0]}</p><p style="margin:16px 0;font-size:28px;font-weight:bold;color:#2b1b33">${d.numero}</p><p>${t.lignes[1]}</p>`),
    });
  }

  /** À l'exposant, quand le comité a accepté sa demande. « Répondre » écrit au comité. */
  async function demanderPaiement(d, objet, html, pdf) {
    await envoyer({
      to: [{ email: d.email }],
      replyTo: { email: env.EMAIL_COMITE },
      subject: objet,
      htmlContent: html,
      attachment: [{ name: `paiement-${d.numero}.pdf`, content: pdf }],
    });
  }

  const pret = Boolean(env.BREVO_CLE && env.EMAIL_EXPEDITEUR && env.EMAIL_COMITE);
  return { pret, prevenirComite, confirmerExposant, demanderPaiement };
}
