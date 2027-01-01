// Page comite.html : où en est chaque personne. Les quatre étapes sont calculées ici, une seule fois, pour le suivi et pour les fiches.
import { aujourdhui, bouton, el, euros, jourCourt } from "./comite-outils.js";

const MINUTE = 6e4;
export const ETAPES = [["Demande reçue", "Demande"], ["Placé", "Placé"], ["Place et paiement envoyés", "Envoyé"], ["Payé", "Payé"]];

export const resteDe = (r) => Math.round(((r.prix ?? 0) - (r.montant_paye || 0)) * 100) / 100;
/** « en cash », pour le dire à côté du montant. */
export const enCash = (r) => ({ cash: " en cash", mixte: " en cash et par virement" })[r.mode_paiement] ?? "";
export const enRetard = (r) => r?.statut === "a_payer" && Boolean(r.reponse_avant) && r.reponse_avant < aujourdhui();

/** Une ligne par personne et par demande : la demande (d), sa réservation (r) et le numéro de la dernière étape faite. 0 : refusée ou annulée. */
export function personnesDe(c) {
  const reservations = c.donnees.reservations.filter((r) => r.edition === c.edition), parDemande = new Map();
  for (const r of reservations) for (const id of r.demande) if (!parDemande.has(id) || parDemande.get(id).statut === "annulee") parDemande.set(id, r);
  const demandes = c.donnees.demandes.filter((d) => d.edition === c.edition), connues = new Set(demandes.map((d) => d.id));
  return [...demandes.map((d) => personne(c, d, parDemande.get(d.id))), ...reservations.filter((r) => !r.demande.some((id) => connues.has(id))).map((r) => personne(c, null, r))];
}
export function personne(c, d, r) {
  const b = c.trouver("brocanteurs", r?.brocanteur[0]);
  return {
    d, r, b, nom: b?.nom_complet ?? (d ? `${d.nom} ${d.prenom}`.trim() : "Sans profil"), email: b?.email || d?.email || "",
    places: r ? c.placesDe(r) : [], date: d?.recue_le ?? r?.creee_le ?? "", fiche: r ? `reservations/${r.id}` : `demandes/${d.id}`,
    etape: r && r.statut !== "annulee" ? { confirmee: 2, a_payer: 3, payee: 4 }[r.statut] ?? 1 : r || d.statut === "refusee" ? 0 : 1,
  };
}

/** Les e-mails rangés par référence, refaits quand une donnée change : avec des centaines de lignes, les parcourir à chaque fois est lent. */
let ranges = { version: -1, par: new Map() };
function courriersDe(c, numero) {
  if (ranges.version !== c.version) ranges = { version: c.version, par: c.donnees.courriers.reduce((par, m) => par.set(m.numero, [...(par.get(m.numero) ?? []), m]), new Map()) };
  return ranges.par.get(numero) ?? [];
}
/** Ce qu'est devenu un e-mail : son état, une phrase courte, une explication et la ligne du tableau « E-mails ». */
export function mailDe(c, p, genre) {
  if (!p.email) return { etat: "rien", texte: "Pas d'adresse e-mail", detail: "À prévenir par téléphone ou par courrier." };
  const numeros = new Set([p.d?.numero, p.r?.numero].filter(Boolean));
  const m = [...numeros].flatMap((n) => courriersDe(c, n)).filter((x) => x.genre === genre).sort((a, b) => String(b.cree_le).localeCompare(String(a.cree_le)) || b.id - a.id)[0];
  if (!m) return { etat: "rien", texte: "Aucun e-mail", detail: "" };
  const age = (Date.now() - Date.parse(m.cree_le)) / MINUTE, le = jourCourt(m.cree_le);
  if (m.statut === "envoye") return { etat: "envoye", texte: "E-mail envoyé", detail: `Le ${le}, à ${m.a}.`, m };
  if (m.statut === "annule") return { etat: "annule", texte: "E-mail annulé", detail: `Préparé le ${le}, il n'est jamais parti.`, m };
  if (m.statut === "en_cours" && age > 30) return { etat: "bloque", texte: "E-mail pas parti", detail: `Vérifiez l'adresse : ${m.a}.`, m };
  if (m.statut === "a_envoyer" && age > 60) return { etat: "bloque", texte: "E-mail pas parti", detail: `Il attend depuis le ${le}. Les e-mails sont peut-être désactivés : voyez « Préparer Baserow » dans le menu.`, m };
  return { etat: "route", texte: "E-mail en route", detail: "Il part dans les deux minutes.", m };
}

/** Les quatre étapes d'une personne : faite, en cours ou plus tard, une ligne d'information et l'e-mail de l'étape. */
export function etapesDe(c, p) {
  const { d, r, etape } = p, etat = (n) => etape >= n ? "fait" : etape === n - 1 && etape > 0 ? "ici" : "apres";
  const direct = etape === 4 && !r.paiement_demande_le; // payé sans que la demande de paiement soit partie
  return [
    { etat: "fait", info: d ? `Le ${jourCourt(d.recue_le)}` : "Ajoutée par le comité", mail: d && mailDe(c, p, "demande_recue") },
    { etat: etat(2), info: etape >= 2 ? p.places.map((x) => x.numero).join(", ") : etape ? "Place à choisir" : "" },
    { etat: etat(3), info: direct ? "Payé avant l'envoi" : etape >= 3 ? euros(r.prix) : etape === 2 ? "Pas encore prévenu" : "", mail: etape >= 3 && !direct && mailDe(c, p, "paiement") },
    { etat: etat(4), retard: enRetard(r), info: etape === 4 ? `${euros(r.montant_paye)}${enCash(r)}${r.paye_le ? `, le ${jourCourt(r.paye_le)}` : ""}` : etape === 3 ? `${r.montant_paye ? `Reste ${euros(resteDe(r))}, avant` : "Avant"} le ${jourCourt(r.reponse_avant)}${enRetard(r) ? " : en retard" : ""}` : "", mail: etape === 4 && mailDe(c, p, "paiement_recu") },
  ].map((e, i) => ({ ...e, numero: i + 1, titre: ETAPES[i][0], court: ETAPES[i][1] }));
}
export const mailBloque = (c, p) => etapesDe(c, p).some((e) => e.mail?.etat === "bloque");

const renvoyer = (c, m) => bouton(m.statut === "annule" ? "L'envoyer quand même" : "Réessayer", (b) => {
  if (m.statut !== "annule" || confirm(`Envoyer pour de vrai cet e-mail à ${m.a} ?`)) c.agir(b, () => c.serveur.faire("courriers", m.id, "renvoyer"), "L'e-mail repart dans deux minutes.");
}, "lien");
const DIRE = { fait: " : fait", ici: " : à faire maintenant", apres: " : plus tard" };
const rond = (e) => el("span", { className: "rond-pas", "aria-hidden": "true" }, e.etat === "fait" ? "✓" : String(e.numero));
/** Les quatre ronds d'une fiche, avec l'explication de chaque e-mail. */
export const chemin = (c, p) => el("ol", { className: "comite-pas", "aria-label": "Avancement" }, etapesDe(c, p).map((e) => el("li", { className: e.etat }, rond(e),
  el("div", {}, el("strong", {}, e.titre, el("span", { className: "cache" }, DIRE[e.etat])),
    e.info && el("span", { className: e.retard ? "comite-souci" : "" }, e.info),
    e.mail && el("span", { className: `pas-mail mail-${e.mail.etat}` }, e.mail.texte),
    e.mail?.detail && el("small", {}, e.mail.detail),
    ["bloque", "annule"].includes(e.mail?.etat) && renvoyer(c, e.mail.m)))));
/** Les mêmes ronds en petit, pour une ligne du tableau. L'enveloppe dit ce qu'est devenu l'e-mail de l'étape. */
export const avancement = (c, p) => el("ol", { className: "comite-avance", "aria-label": "Avancement" }, etapesDe(c, p).map((e) => {
  const mail = e.mail && e.mail.etat !== "rien" ? e.mail : null;
  return el("li", { className: e.etat, title: [e.titre, e.info, e.mail?.texte].filter(Boolean).join(". ") }, rond(e),
    el("span", {}, e.court, el("span", { className: "cache" }, DIRE[e.etat], mail && `, ${mail.texte}`), mail && el("span", { className: `mail-${mail.etat} enveloppe`, innerHTML: '<svg class="ico" aria-hidden="true"><use href="#i-lettre"/></svg>' })));
}));
/** La boîte « ce que vous faites maintenant » d'une fiche. */
export const maintenant = (etape, titre, ...contenu) => el("div", { className: `fiche-suite${{ 2: " attend", 4: " finie" }[etape] ?? ""}` }, etape > 0 && el("p", { className: "comite-etape" }, { 2: "Étape 2 sur 4 : c'est fait", 4: "Les 4 étapes sont faites" }[etape] ?? `À faire maintenant : étape ${etape + 1} sur 4`), el("h3", {}, titre), contenu);
