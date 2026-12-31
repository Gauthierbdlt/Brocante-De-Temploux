// Page comite.html : le suivi, première page du comité. Une ligne par personne, ses quatre étapes et la prochaine chose à faire.
import { bouton, el, euros, jourCourt, ligne, metres, pluriel, simple } from "./comite-outils.js";
import { doublons } from "./comite-brocanteurs.js";
import { ajouterDemande } from "./comite-demandes.js";
import { chemin, enRetard, ETAPES, mailBloque, mailDe, personnesDe } from "./comite-etapes.js";
import { noterPaiement } from "./comite-reservations.js";
import { etatDe, genreDe, prioriteDe, PRIORITES } from "./regles.js";
import { CIRCUITS, choix } from "./tableaux.js";

const PAR_PAGE = 40, DUREES = choix("reservations", "duree");
/** Ce qu'il reste à faire pour les personnes arrêtées à chaque étape. */
const A_FAIRE = ["à placer", "à prévenir", "à encaisser", "terminé"];
const AIDES = {
  "": "Chaque ligne est une personne. Un rond vert : c'est fait. Le bouton à droite : la prochaine chose à faire pour elle.",
  1: "Ces personnes attendent une place. Cliquez sur « Choisir sa place », en commençant par le haut : les plus anciennes sont en premier.",
  2: "Ces personnes ont une place, mais elles ne le savent pas encore. Quand tout est décidé, envoyez à tout le monde sa place et son paiement en une fois.",
  3: "Ces personnes doivent payer. Importez le relevé de la banque dans la page Paiements, ou cliquez sur « Noter le paiement » : en cash, par exemple.",
  4: "Tout est fait pour ces personnes.",
  mails: "Ces personnes n'ont pas reçu un e-mail. Ouvrez leur fiche pour vérifier l'adresse et réessayer.",
  retard: "La date limite est passée. Notez le paiement s'il est arrivé, ou envoyez un rappel depuis la page Paiements.",
  0: "Demandes refusées et réservations annulées.",
};

export function ouvrirSuivi(c, page, { manqueBenevoles, montrer, exports }) {
  let filtre = "", visibles = PAR_PAGE;
  const tuiles = el("div", { className: "comite-tuiles", role: "group", "aria-label": "Montrer une étape" }), pastilles = el("div", { className: "comite-onglets", role: "group", "aria-label": "Montrer" });
  const cherche = el("input", { type: "search", placeholder: "Chercher un nom, une place, un e-mail…", "aria-label": "Chercher une personne" });
  const select = (titre, options) => el("select", { "aria-label": titre, onchange: () => relancer() }, [["", titre], ...Object.entries(options)].map(([v, t]) => new Option(t, v)));
  const priorite = select("Toutes les priorités", Object.fromEntries(Object.entries(PRIORITES).map(([k, p]) => [k, p.titre]))), circuit = select("Tous les circuits", CIRCUITS), duree = select("Tous les jours", DUREES);
  const aide = el("div", { className: "comite-aide", role: "status" }), ul = el("ul", { className: "comite-gens" }), rien = el("p", { className: "vide" });
  const suite = bouton("Voir les personnes suivantes", () => { visibles += PAR_PAGE; c.afficher(); }, "clair");
  const aussi = el("div"), chiffres = el("div");
  const relancer = () => { visibles = PAR_PAGE; c.afficher(); };
  cherche.addEventListener("input", relancer);
  page.append(
    el("div", { className: "comite-barre" }, el("h2", {}, "Où en est chaque personne ?"), bouton("Ajouter une demande", () => ajouterDemande(c), "clair")),
    tuiles, el("div", { className: "comite-choix" }, el("label", { className: "comite-cherche" }, cherche), pastilles), aide,
    el("div", { className: "comite-entete", "aria-hidden": "true" }, el("span", {}, "Personne"), el("div", {}, ETAPES.map(([t], i) => el("span", {}, `${i + 1}. ${t}`))), el("span", {}, "À faire")),
    ul, rien, suite, aussi,
    el("details", { className: "comite-plus" }, el("summary", {}, "Trier par priorité, circuit ou jour. Exporter vers Excel"), el("div", { className: "comite-tri" }, priorite, circuit, duree),
      el("p", { className: "boutons" }, bouton("Excel des demandes", (b) => exports.demandes(choisies().map((p) => p.d).filter(Boolean), b), "clair"), bouton("Excel des réservations", (b) => exports.reservations(choisies().map((p) => p.r).filter(Boolean), b), "clair"), bouton("Imprimer", () => { visibles = Infinity; c.afficher(); print(); }, "clair"))),
    el("details", { className: "comite-plus" }, el("summary", {}, "Les chiffres de la brocante"), chiffres));

  const GARDER = { mails: (p) => mailBloque(c, p), retard: (p) => enRetard(p.r) };
  const dans = (p, f) => f === "" ? p.etape > 0 : GARDER[f] ? GARDER[f](p) : p.etape === Number(f);
  let gens = [];
  function choisies() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    const texte = (p) => simple([p.nom, p.email, p.b?.telephone, p.d?.telephone, p.b?.localite ?? p.d?.localite, p.d?.numero, p.r?.numero, exports.communication(p.r), p.places.map((x) => x.numero).join(" "), p.d?.marchandises, p.r?.commentaires].join(" "));
    // Une recherche regarde partout, pas seulement dans l'étape ouverte.
    return gens.filter((p) => (mots.length ? mots.every((m) => texte(p).includes(m)) : dans(p, filtre)) && (!priorite.value || (p.d && genreDe(p.d) === priorite.value)) && (!duree.value || (p.r ?? p.d).duree === duree.value)
      && (!circuit.value || (p.places.length ? p.places.some((x) => x.circuit === circuit.value) : p.d?.circuit === circuit.value))).sort((a, b) => (a.etape || 9) - (b.etape || 9) || String(a.date).localeCompare(String(b.date)));
  }
  const ouvrir = (p, texte, genre = "clair") => el("a", { className: `bouton petit ${genre}`, href: `#${p.fiche}`, "aria-label": `${texte} : ${p.nom}` }, texte);
  function action(p) {
    if (p.etape === 1) return ouvrir(p, "Choisir sa place", "");
    if (p.etape === 3) return [bouton("Noter le paiement", () => noterPaiement(c, p.r)), ouvrir(p, "Ouvrir")];
    return [el("span", { className: "comite-attend" }, ["", "", "Attend l'envoi", "", "Terminé"][p.etape]), ouvrir(p, "Ouvrir")];
  }
  const rangee = (p) => el("li", { className: p.etape === 4 ? "fini" : "" },
    el("div", { className: "qui" }, el("a", { href: `#${p.fiche}` }, p.nom), el("small", {}, p.etape === 1 && p.d ? prioriteDe(p.d).titre : p.places.map((x) => x.numero).join(", ") || (p.b?.localite ?? p.d?.localite ?? ""))),
    p.etape ? chemin(c, p) : el("p", { className: "comite-hors" }, p.r ? "Réservation annulée" : `Demande refusée${p.email ? `. ${mailDe(c, p, "refus").texte}` : ""}`),
    el("div", { className: "action" }, action(p)));

  function chiffrer() {
    const prises = c.prises(), actives = gens.filter((p) => p.r && p.etape).map((p) => p.r), etats = c.donnees.emplacements.map((p) => ({ circuit: p.circuit, etat: etatDe(p, prises).etat }));
    const OCCUPEES = ["proposee", "reservee", "a_payer", "payee"], combien = (e, n) => etats.filter((x) => (!n || x.circuit === n) && e.includes(x.etat)).length;
    const chiffre = (t, v) => el("div", {}, el("dt", {}, t), el("dd", {}, v)), somme = (quoi) => euros(actives.reduce((t, r) => t + (r[quoi] || 0), 0));
    const parCircuit = Object.keys(CIRCUITS).map((n) => ({ n, prises: combien(OCCUPEES, n), total: combien([...OCCUPEES, "libre"], n) })).filter((x) => x.total);
    chiffres.replaceChildren(el("dl", { className: "comite-totaux" }, chiffre("Places libres", metres(combien(["libre"]))), chiffre("Places données", metres(combien(OCCUPEES))), chiffre("Total attribué", somme("prix")), chiffre("Déjà payé", somme("montant_paye"))),
      el("h3", {}, "Places données par circuit"), el("table", { className: "comite-table comite-zones" }, el("tbody", {}, parCircuit.map((x) => { const part = el("i"); part.style.width = `${100 * x.prises / x.total}%`; return ligne(x.n.length === 1 ? `Circuit ${x.n}` : x.n, el("span", { className: "comite-part" }, part), `${x.prises} sur ${x.total}`); }))));
  }
  function afficher() {
    gens = personnesDe(c);
    const n = (f) => gens.filter((p) => dans(p, f)).length, actif = (f) => !cherche.value && filtre === f;
    const choisir = (f) => () => { filtre = filtre === f ? "" : f; cherche.value = ""; relancer(); };
    const presser = (b, f) => { b.setAttribute("aria-pressed", String(actif(f))); return b; };
    tuiles.replaceChildren(...ETAPES.map(([titre], i) => presser(el("button", { type: "button", className: `tuile-${i + 1}`, onclick: choisir(String(i + 1)) },
      el("span", { className: "rond-pas", "aria-hidden": "true" }, i === 3 ? "✓" : String(i + 1)), el("span", {}, titre), el("strong", {}, String(n(String(i + 1)))), el("small", {}, A_FAIRE[i])), String(i + 1))));
    pastilles.replaceChildren(...[["", "Tout le monde"], ["mails", "E-mail pas parti"], ["retard", "Paiement en retard"], ["0", "Refusés ou annulés"]].filter(([f]) => !f || n(f) || filtre === f).map(([f, t]) => presser(el("button", { type: "button", className: ["mails", "retard"].includes(f) ? "souci" : "", onclick: f ? choisir(f) : () => { filtre = ""; cherche.value = ""; relancer(); } }, el("span", {}, t), el("strong", {}, String(n(f)))), f)));
    const liste = choisies(), doubles = doublons(c.donnees.brocanteurs).length, postes = manqueBenevoles();
    aide.replaceChildren(el("p", {}, cherche.value ? `${pluriel(liste.length, "personne trouvée", "personnes trouvées")}.` : AIDES[filtre]), ...(actif("2") && liste.length ? [el("a", { className: "bouton petit", href: "#paiements" }, "Envoyer les places et les paiements")] : []));
    ul.replaceChildren(...liste.slice(0, visibles).map(rangee));
    rien.hidden = liste.length > 0;
    rien.textContent = cherche.value ? "Personne ne correspond." : filtre ? "Personne ici pour l'instant." : "Aucune demande pour l'instant. Elles arrivent ici toutes seules quand quelqu'un remplit le formulaire du site.";
    suite.hidden = liste.length <= visibles;
    const releves = c.donnees.releves.filter((m) => m.statut === "a_valider").length;
    const autres = [releves && bouton(`${pluriel(releves, "paiement")} du relevé à vérifier`, () => c.aller("paiements"), "lien"), doubles && bouton(`${pluriel(doubles, "doublon possible", "doublons possibles")} dans les brocanteurs`, () => montrer("brocanteurs", "doubles"), "lien"), postes.postes && bouton(`${pluriel(postes.postes, "bénévole")} à trouver`, () => c.aller("benevoles"), "lien")].filter(Boolean);
    aussi.replaceChildren(...(c.donnees.emplacements.length ? [] : [el("p", { className: "avis" }, "La liste des places est vide. Remplissez le tableau « Emplacements » dans Baserow.")]), ...(autres.length ? [el("p", { className: "comite-aussi" }, "À voir aussi : ", autres.flatMap((b, i) => i ? [", ", b] : [b]))] : []));
    chiffrer();
  }
  return { afficher };
}
