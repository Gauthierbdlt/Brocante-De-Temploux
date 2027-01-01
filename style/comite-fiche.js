// Page comite.html : ce que toutes les fiches du panneau ont en commun. L'en-tête, les colonnes, les notes du comité et le fil de ce qui s'est passé.
import { bouton, definitions, el, euros, moment, jourAn } from "./comite-outils.js";
import { enCash } from "./comite-etapes.js";
import { badge } from "./comite-statut.js";
import { ENVOIS } from "./modeles-courrier.js";

/**
 * Une fiche : l'en-tête, l'avancement, ce qui demande toute la largeur (choisir une place), puis trois colonnes.
 * À gauche les infos, au centre les notes et le fil, à droite les actions. Un panneau étroit les met l'une sous l'autre, les actions d'abord.
 */
export const fiche = ({ personne, sous, avancement, large = [], actions, infos, fil }) => [
  el("header", { className: "fiche-tete" }, el("h2", {}, personne.nom), badge(personne), el("p", { className: "comite-reference" }, sous)),
  avancement, large,
  el("div", { className: "fiche-colonnes" }, el("div", { className: "fiche-actions" }, actions), el("div", { className: "fiche-fil" }, fil), el("div", { className: "fiche-infos" }, infos)),
];
/** Un bloc d'informations. Il disparaît quand tout est vide. */
export function infos(titre, paires) {
  const dl = definitions(paires);
  return dl.childElementCount > 0 && el("section", {}, el("h3", {}, titre), dl);
}
/** Un numéro, un prix, une taille : dans la police à largeur fixe. */
export const chiffre = (...v) => v.some(Boolean) && el("span", { className: "chiffre" }, v);
export const autresActions = (...boutons) => el("div", { className: "fiche-autres" }, el("h3", {}, "Autres actions"), boutons, el("p", { className: "erreur", role: "alert" }));

// ---------- Les notes ----------
const brouillons = new Map(); // ce qui est écrit mais pas encore enregistré, fiche par fiche
/** La note du comité : elle s'enregistre dans la colonne « champ » de sa ligne. */
export function notes(c, tableau, l, champ) {
  const cle = `${tableau}/${l.id}`, garde = l[champ] ?? "";
  const zone = el("textarea", { rows: 3, maxLength: 2000, value: brouillons.get(cle) ?? garde, placeholder: "Un appel, un accord, une question…", "aria-label": "Notes du comité" });
  const b = bouton("Enregistrer la note", (x) => c.agir(x, async () => {
    const reponse = await c.serveur.modifier(tableau, l.id, { [champ]: zone.value });
    brouillons.delete(cle);
    return reponse;
  }, "Note enregistrée."), "clair");
  const suivre = () => { const change = zone.value !== garde; b.hidden = !change; if (change) brouillons.set(cle, zone.value); else brouillons.delete(cle); };
  zone.addEventListener("input", suivre);
  suivre();
  return el("section", { className: "fiche-notes" }, el("h3", {}, "Notes du comité"), el("p", { className: "aide" }, "Invisibles pour l'exposant."), zone, el("p", { className: "erreur", role: "alert" }), b);
}
/** Une note écrite et pas enregistrée attend sur cette fiche. */
export const noteEnAttente = () => brouillons.size > 0;
addEventListener("beforeunload", (e) => { if (noteEnAttente()) e.preventDefault(); });

// ---------- Le fil ----------
const lus = new Map(); // l'historique déjà lu, tant que rien ne change : choisir une place redessine la fiche à chaque clic
const MAILS = { envoye: "envoyé", annule: "annulé", en_cours: "en route", a_envoyer: "en route" };
/** Ce que les tableaux disent déjà, même quand l'historique est vide. */
function faits(c, { d, r }, noms) {
  const a = (mot) => noms.some((h) => h.quoi.includes(mot)), numeros = [d?.numero, r?.numero].filter(Boolean);
  return [
    d && { quand: d.recue_le, quoi: "Demande reçue", fort: true },
    ...c.donnees.courriers.filter((m) => numeros.includes(m.numero) && m.genre !== "nouvelle_demande").map((m) => ({ quand: m.cree_le, quoi: `E-mail « ${ENVOIS[m.genre]?.replace(/^VF \d+\. /, "").replace(/, accusé à l'exposant$/, "") ?? m.genre} » ${MAILS[m.statut] ?? ""}`, qui: `à ${m.a}`, genre: "mail" })),
    r?.confirmee_le && !a("donnée(s)") && { quand: r.confirmee_le, quoi: "Place attribuée", fort: true },
    r?.paye_le && !a("Payé :") && { quand: r.paye_le, quoi: `${euros(r.montant_paye)} reçus${enCash(r)}`, fort: true, genre: "argent" },
  ].filter(Boolean);
}
/** Tout ce qui s'est passé, le plus récent d'abord. L'historique arrive du serveur un instant après le reste. */
export function journal(c, p) {
  const ol = el("ol", { className: "fiche-journal" }), etat = el("p", { className: "aide", role: "status" }, "Je cherche l'historique…");
  const dessiner = (noms) => ol.replaceChildren(...[...faits(c, p, noms), ...noms.map((h) => ({ ...h, genre: h.quoi.includes("Payé :") ? "argent" : "" }))].sort((x, y) => String(y.quand).localeCompare(String(x.quand)))
    .map((f) => el("li", { className: f.genre ?? "" }, el(f.fort ? "strong" : "span", {}, f.quoi), el("small", {}, [String(f.quand).length === 10 ? jourAn(f.quand) : moment(f.quand), f.qui].filter(Boolean).join(", ")))));
  const references = [p.d?.numero, p.r?.numero].filter(Boolean), cle = `${c.version} ${references.join("|")}`;
  dessiner(lus.get(cle) ?? []);
  // Les e-mails ont déjà leur ligne, avec leur état : l'historique ne les répète pas.
  if (lus.has(cle)) etat.remove(); else c.serveur.historique(references).then((lignes) => { lus.clear(); lus.set(cle, lignes.filter((h) => !h.quoi.startsWith("E-mail : "))); dessiner(lus.get(cle)); etat.remove(); })
    .catch((e) => { etat.textContent = `L'historique ne s'ouvre pas. ${e.message}`; });
  return el("section", {}, el("h3", {}, "Fil d'actualité"), etat, ol);
}
