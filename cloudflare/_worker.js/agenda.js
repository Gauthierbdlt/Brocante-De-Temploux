// L'événement à ajouter au calendrier, depuis l'e-mail « paiement reçu » : un fichier .ics (Apple, Outlook) ou une page de Google Agenda.
// Les phrases et les heures viennent de reglages/confirmation.yml, la place et le nom de Baserow.
import { demandeDe, MOTS, referenceDe } from "./courrier.js";
import { adresseCalculee, lienCarte } from "./regles.js";

const FUSEAU = "Europe/Brussels";
/** « 2027-08-21 » et « 07:00 », heure belge, deviennent 20270821T050000Z. */
function enUtc(jour, heure) {
  const vue = new Date(`${jour}T${heure}:00Z`), belge = new Date(`${vue.toLocaleString("sv-SE", { timeZone: FUSEAU }).replace(" ", "T")}Z`);
  return new Date(2 * vue - belge).toISOString().replace(/[-:]|\.\d+/g, "");
}

/** Le jour d'avant : « 2027-08-21 » devient « 2027-08-20 ». */
const veille = (jour) => new Date(Date.parse(jour) - 864e5).toISOString().slice(0, 10);
/** Le vendredi soir est-il pour lui ? Les jours concernés sont dans reglages/confirmation.yml. */
export const installeVendredi = (duree, { confirmation: c }) => c.agenda_vendredi.jours.includes(duree);

/** Le week-end de l'exposant, du premier au dernier jour. Avec « vendredi », l'installation de la veille. « contexte » est celui des e-mails, « pdf » l'adresse de sa confirmation. */
function decrire({ reservation: r, demande, brocanteur: qui, places }, { site, samedi, dimanche, confirmation: c }, pdf, vendredi) {
  const langue = MOTS[qui.langue] ? qui.langue : "fr", t = MOTS[langue], dire = (v) => typeof v === "object" ? v[langue] ?? v.fr : v;
  const numeros = places.map((p) => p.numero).join(", "), deux = langue === "fr" ? " :" : ":";
  const adresse = places.find((p) => p.adresse?.trim())?.adresse.trim() ?? "", village = `${site.code_postal} ${site.localite}`;
  const heures = vendredi ? c.agenda_vendredi : c.agenda[r.duree], cartes = places.filter((p) => p.adresse?.trim() || lienCarte(p)).map((p) => `${p.numero}${deux} ${[p.adresse?.trim(), lienCarte(p)].filter(Boolean).join("\n")}`);
  return {
    titre: `${site.nom}, ${vendredi ? dire(heures.titre).replace("{places}", numeros) : `${dire(places.length > 1 ? c.vos_places : c.votre_place).toLowerCase()} ${numeros}`}`,
    debut: enUtc(vendredi ? veille(samedi) : r.duree === "dimanche" ? dimanche : samedi, heures.debut), fin: enUtc(vendredi ? veille(samedi) : r.duree === "samedi" ? samedi : dimanche, heures.fin),
    lieu: /temploux/i.test(adresse) ? adresse : [adresse, village].filter(Boolean).join(", "),
    texte: [
      ...(vendredi ? [dire(heures.texte), ""] : []),
      `${t.places}${deux} ${numeros}`, `${t.duree}${deux} ${t.jours[r.duree]}`, `${t.nom}${deux} ${qui.prenom} ${qui.nom}`, `${t.numero}${deux} ${referenceDe(qui)}`, `${t.demande}${deux} ${demandeDe({ demande, reservation: r })}`, ...(cartes.length ? ["", ...cartes] : []), ...(places.some(adresseCalculee) ? [dire(c.adresse_calculee)] : []), "",
      `${dire(c.titre)} (PDF)${deux}`, pdf, "",
      ...c.horaires.filter((h) => ["tous", r.duree].includes(h.jours) || (r.duree === "deux_jours" && ["samedi", "dimanche"].includes(h.jours)) || (r.duree === "samedi" && h.jours === "samedi_seul")).map((h) => `${dire(h.titre)}${deux} ${dire(h.texte)}`),
      ...(c.confirme ? [] : [dire(c.a_confirmer)]), "", `${dire(c.contacts[0].titre)}${deux} ${site.telephone}`,
    ].join("\n"),
  };
}

const proteger = (v) => String(v).replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** Une ligne d'un fichier .ics fait 75 octets au plus. La suite commence par une espace. */
function plier(ligne) {
  let sortie = "", octets = 0;
  for (const c of ligne) {
    const n = new TextEncoder().encode(c).length;
    if (octets + n > 74) { sortie += "\r\n "; octets = 1; }
    sortie += c; octets += n;
  }
  return sortie;
}
/** Le fichier .ics : l'installation du vendredi soir, puis le week-end. Ajouté une seconde fois, il remplace le premier au lieu de faire un doublon. */
export function creerAgenda(contexte, reglages, pdf) {
  const r = contexte.reservation, maintenant = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const evenement = (vendredi) => {
    const e = decrire(contexte, reglages, pdf, vendredi);
    return [
      "BEGIN:VEVENT", `UID:${vendredi ? "installation" : "reservation"}-${r.id}-${r.edition}@brocante-de-temploux`, `DTSTAMP:${maintenant}`, `DTSTART:${e.debut}`, `DTEND:${e.fin}`,
      `SUMMARY:${proteger(e.titre)}`, `LOCATION:${proteger(e.lieu)}`, `DESCRIPTION:${proteger(e.texte)}`, `URL:${pdf}`, `ATTACH;FMTTYPE=application/pdf:${pdf}`, "END:VEVENT",
    ];
  };
  return `${[
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Brocante de Temploux//Reservation//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    ...(installeVendredi(r.duree, reglages) ? evenement(true) : []), ...evenement(false), "END:VCALENDAR",
  ].map(plier).join("\r\n")}\r\n`;
}
/** L'adresse qui ouvre Google Agenda avec l'événement déjà rempli. Google n'en accepte qu'un par lien : le vendredi soir a le sien. */
export function lienGoogle(contexte, reglages, pdf, vendredi) {
  const e = decrire(contexte, reglages, pdf, vendredi);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: e.titre, dates: `${e.debut}/${e.fin}`, location: e.lieu, details: e.texte, ctz: FUSEAU })}`;
}
