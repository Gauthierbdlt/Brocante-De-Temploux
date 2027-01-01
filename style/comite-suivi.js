// Page comite.html : le suivi, première page du comité. Une ligne par personne : son statut, ses quatre étapes et la prochaine chose à faire.
import { bouton, el, euros, jourChiffres, ligne, metres, pluriel, simple } from "./comite-outils.js";
import { ouvrirColonnes } from "./comite-colonnes.js";
import { doublons } from "./comite-brocanteurs.js";
import { ajouterDemande } from "./comite-demandes.js";
import { avancement, enRetard, mailBloque, mailDe, personnesDe, resteDe } from "./comite-etapes.js";
import { noterPaiement } from "./comite-reservations.js";
import { badge } from "./comite-statut.js";
import { etatDe, genreDe, prioriteDe, PRIORITES } from "./regles.js";
import { CIRCUITS, choix } from "./tableaux.js";

const PAR_PAGE = 100, DUREES = choix("reservations", "duree");
/** Les grands onglets, puis les petits qui précisent. Chaque filtre : [titre, qui garder, conseil]. */
const ONGLETS = {
  "": ["Tous", (c, p) => p.etape > 0, "Une ligne par personne. Cliquez dessus pour ouvrir sa fiche. Un rond vert : c'est fait."],
  valider: ["À valider", (c, p) => p.etape === 1, "Ces personnes attendent une place. Commencez par le haut : les plus anciennes sont en premier."],
  attente: ["Attente paiement", (c, p) => p.etape === 2 || p.etape === 3, "Ces personnes ont une place et n'ont pas encore payé."],
  complets: ["Complets", (c, p) => p.etape === 4, "Tout est fait pour ces personnes."],
};
const PRECIS = {
  prevenir: ["Pas encore prévenus", (c, p) => p.etape === 2, "Ces personnes ont une place, mais elles ne le savent pas encore. Quand tout est décidé, envoyez à tout le monde sa place et son paiement en une fois."],
  encaisser: ["Paiement demandé", (c, p) => p.etape === 3, "Ces personnes doivent payer. Importez le relevé de la banque dans la page Paiements, ou cliquez sur « Valider le paiement » : en cash, par exemple."],
  retard: ["Paiement en retard", (c, p) => enRetard(p.r), "La date limite est passée. Validez le paiement s'il est arrivé, ou envoyez un rappel depuis la page Paiements.", "souci"],
  mails: ["E-mail pas parti", (c, p) => p.bloque, "Ces personnes n'ont pas reçu un e-mail. Ouvrez leur fiche pour vérifier l'adresse et réessayer.", "souci"],
  annules: ["Annulés", (c, p) => p.etape === 0, "Demandes refusées et réservations annulées."],
};
const FILTRES = { ...ONGLETS, ...PRECIS };

export function ouvrirSuivi(c, page, { manqueBenevoles, montrer, exports, demanderPaiement }) {
  let filtre = "", visibles = PAR_PAGE;
  const onglets = el("div", { className: "comite-pilules", role: "group", "aria-label": "Montrer un statut" }), precis = el("div", { className: "comite-onglets", role: "group", "aria-label": "Préciser" });
  const cherche = el("input", { type: "search", placeholder: "Chercher un nom, une place, un e-mail…", "aria-label": "Chercher une personne" });
  const select = (titre, options) => el("select", { "aria-label": titre, onchange: () => relancer() }, [["", titre], ...Object.entries(options)].map(([v, t]) => new Option(t, v)));
  const priorite = select("Toutes les priorités", Object.fromEntries(Object.entries(PRIORITES).map(([k, p]) => [k, p.titre]))), circuit = select("Tous les circuits", CIRCUITS), duree = select("Tous les jours", DUREES);
  const aide = el("div", { className: "comite-aide", role: "status" }), corps = el("tbody"), rien = el("p", { className: "vide" });
  const suite = bouton("Voir les personnes suivantes", () => { visibles += PAR_PAGE; c.afficher(); }, "clair");
  const aussi = el("div"), chiffres = el("div");
  const relancer = () => { visibles = PAR_PAGE; c.afficher(); };
  cherche.addEventListener("input", relancer);
  // Tableau ou colonnes : chacun garde son choix dans son navigateur.
  const VUE = "comite-vue", colonnes = ouvrirColonnes(c, { demanderPaiement }), choixVue = el("div", { className: "comite-jours comite-vues", role: "group", "aria-label": "Présentation" });
  let enColonnes = false;
  try { enColonnes = localStorage.getItem(VUE) === "colonnes"; } catch { /* navigation privée */ }
  const choisirVue = (oui) => () => { enColonnes = oui; if (oui) filtre = ""; try { localStorage.setItem(VUE, oui ? "colonnes" : "tableau"); } catch { /* le choix vaut pour cette fois */ } relancer(); };
  const COLONNES = ["Exposant", "Statut", "Avancement", "Places", "Taille", "Montant", "Reçue le", ""];
  const liste = el("table", { className: "comite-suivi" }, el("thead", {}, el("tr", {}, COLONNES.map((t) => el("th", { scope: "col" }, t || el("span", { className: "cache" }, "À faire"))))), corps);
  page.append(
    el("div", { className: "comite-barre" }, el("h2", {}, "Suivi des exposants"), el("div", { className: "boutons" }, choixVue, bouton("Ajouter une demande", () => ajouterDemande(c), "clair"))),
    onglets, el("div", { className: "comite-choix" }, el("label", { className: "comite-cherche" }, cherche), circuit, duree, priorite), precis, aide, liste, colonnes.boite, rien, suite, aussi,
    el("details", { className: "comite-plus" }, el("summary", {}, "Exporter vers Excel, imprimer"),
      el("p", { className: "boutons" }, bouton("Excel des demandes", (b) => exports.demandes(choisies().map((p) => p.d).filter(Boolean), b), "clair"), bouton("Excel des réservations", (b) => exports.reservations(choisies().map((p) => p.r).filter(Boolean), b), "clair"), bouton("Imprimer", () => { visibles = Infinity; c.afficher(); print(); }, "clair"))),
    el("details", { className: "comite-plus" }, el("summary", {}, "Les chiffres de la brocante"), chiffres));

  const dans = (p, f) => FILTRES[f][1](c, p);
  /** Tout ce qui permet de retrouver une personne. */
  const texteDe = (p) => [p.nom, p.email, p.b?.telephone, p.d?.telephone, p.b?.localite ?? p.d?.localite, p.d?.numero, p.r?.numero, exports.communication(p.r), p.places.map((x) => x.numero).join(" "), p.d?.marchandises, p.r?.commentaires].join(" ");
  let gens = [];
  function choisies() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    const texte = (p) => simple(texteDe(p));
    // Une recherche regarde partout, pas seulement dans l'onglet ouvert.
    return gens.filter((p) => (mots.length ? mots.every((m) => texte(p).includes(m)) : dans(p, filtre)) && (!priorite.value || (p.d && genreDe(p.d) === priorite.value)) && (!duree.value || (p.r ?? p.d).duree === duree.value)
      && (!circuit.value || (p.places.length ? p.places.some((x) => x.circuit === circuit.value) : p.d?.circuit === circuit.value))).sort((a, b) => (a.etape || 9) - (b.etape || 9) || String(a.date).localeCompare(String(b.date)));
  }
  const ouvrir = (p, texte, genre = "clair") => el("a", { className: `bouton petit ${genre}`, href: `#${p.fiche}`, "aria-label": `${texte} : ${p.nom}` }, texte);
  function action(p) {
    if (p.etape === 1) return ouvrir(p, "Choisir sa place", "");
    if (p.etape === 3) return bouton("Valider le paiement", () => noterPaiement(c, p.r));
    return ouvrir(p, "Ouvrir");
  }
  const tailleDe = (p) => p.r?.longueur ?? p.d?.longueur, aPayer = (p) => p.etape === 3 && p.r.montant_paye > 0 ? resteDe(p.r) : p.r?.prix;
  /** Une ligne : tout s'ouvre en cliquant, sauf sur un bouton. Le nom est un lien, pour le clavier. */
  function rangee(p) {
    const chiffre = (classe, texte) => el("td", { className: `chiffre ${classe}` }, texte);
    const tr = el("tr", {},
      el("td", { className: "qui" }, el("a", { href: `#${p.fiche}` }, p.nom), el("small", {}, [p.b?.localite ?? p.d?.localite, p.etape === 1 && p.d && prioriteDe(p.d).titre].filter(Boolean).join(", "))),
      el("td", { className: "etat" }, badge(p), p.bloque && el("small", { className: "comite-souci" }, "E-mail pas parti"), enRetard(p.r) && el("small", { className: "comite-souci" }, "En retard"), p.etape === 2 && el("small", {}, "Pas encore prévenu")),
      el("td", { className: "avance" }, p.etape ? avancement(c, p) : el("small", {}, p.r ? "Réservation annulée" : `Demande refusée${p.email ? `. ${mailDe(c, p, "refus").texte}` : ""}`)),
      chiffre("places", p.places.map((x) => x.numero).join(", ")), chiffre("taille", tailleDe(p) ? `${metres(tailleDe(p))} m` : ""), chiffre("montant", aPayer(p) == null ? "" : euros(aPayer(p))), chiffre("date", jourChiffres(p.date)),
      el("td", { className: "action" }, action(p)));
    tr.dataset.fiche = p.fiche;
    tr.addEventListener("click", (e) => { if (!e.target.closest("a, button") && !String(getSelection())) c.aller(p.fiche); });
    return tr;
  }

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
    for (const p of gens) p.bloque = mailBloque(c, p);
    const n = (f) => gens.filter((p) => dans(p, f)).length, actif = (f) => !cherche.value && filtre === f;
    const attente = ["prevenir", "encaisser", "retard"]; // ces trois précisent l'onglet « Attente paiement »
    const choisir = (f) => () => { filtre = !PRECIS[f] || filtre !== f ? f : attente.includes(f) ? "attente" : ""; cherche.value = ""; relancer(); };
    const pilule = (f, presse) => { const b = el("button", { type: "button", className: FILTRES[f][3] ?? "", onclick: choisir(f) }, el("span", {}, FILTRES[f][0]), el("strong", {}, String(n(f)))); b.setAttribute("aria-pressed", String(presse)); return b; };
    onglets.replaceChildren(...Object.keys(ONGLETS).map((f) => pilule(f, actif(f) || (f === "attente" && attente.some(actif)))));
    precis.replaceChildren(...Object.keys(PRECIS).filter((f) => (n(f) && (f !== "prevenir" && f !== "encaisser" || actif("attente") || attente.some(actif))) || filtre === f).map((f) => pilule(f, actif(f))));
    const trouvees = choisies(), doubles = doublons(c).length, postes = manqueBenevoles();
    aide.replaceChildren(el("p", {}, cherche.value ? `${pluriel(trouvees.length, "personne trouvée", "personnes trouvées")}.` : enColonnes && !filtre ? "Une colonne par étape. Glissez une personne vers la droite, ou cliquez dessus. Rien ne se fait sans votre accord." : FILTRES[filtre][2]), ...((actif("prevenir") || actif("attente")) && n("prevenir") ? [el("a", { className: "bouton petit", href: "#paiements" }, "Envoyer les places et les paiements")] : []));
    choixVue.replaceChildren(...[[false, "Tableau"], [true, "Colonnes"]].map(([oui, titre]) => { const b = el("button", { type: "button", onclick: choisirVue(oui) }, titre); b.setAttribute("aria-pressed", String(oui === enColonnes)); return b; }));
    // Les colonnes disent déjà les statuts. Les annulés n'y ont pas de place : ils se lisent dans le tableau.
    const parColonnes = enColonnes && filtre !== "annules";
    onglets.hidden = parColonnes;
    colonnes.boite.hidden = !parColonnes;
    if (parColonnes) colonnes.afficher(trouvees); else colonnes.boite.replaceChildren();
    corps.replaceChildren(...(parColonnes ? [] : trouvees.slice(0, visibles).map(rangee)));
    rien.hidden = parColonnes || trouvees.length > 0;
    liste.hidden = parColonnes || !trouvees.length;
    rien.textContent = cherche.value ? "Personne ne correspond." : filtre ? "Personne ici pour l'instant." : "Aucune demande pour l'instant. Elles arrivent ici toutes seules quand quelqu'un remplit le formulaire du site.";
    suite.hidden = parColonnes || trouvees.length <= visibles;
    const releves = c.donnees.releves.filter((m) => m.statut === "a_valider").length;
    const autres = [releves && bouton(`${pluriel(releves, "paiement")} du relevé à vérifier`, () => c.aller("paiements"), "lien"), doubles && bouton(`${pluriel(doubles, "doublon possible", "doublons possibles")} dans les brocanteurs`, () => montrer("brocanteurs", "doubles"), "lien"), postes.postes && bouton(`${pluriel(postes.postes, "bénévole")} à trouver`, () => c.aller("benevoles"), "lien")].filter(Boolean);
    aussi.replaceChildren(...(c.donnees.emplacements.length ? [] : [el("p", { className: "avis" }, "La liste des places est vide. Remplissez le tableau « Emplacements » dans Baserow.")]), ...(autres.length ? [el("p", { className: "comite-aussi" }, "À voir aussi : ", autres.flatMap((b, i) => i ? [", ", b] : [b]))] : []));
    chiffrer();
  }
  return { afficher, texteDe, /** L'ordre du tableau, pour passer d'une fiche à l'autre. « cle » change avec le filtre ou la recherche. */
    ordre: () => ({ cle: [filtre, cherche.value, circuit.value, duree.value, priorite.value].join("|"), gens: choisies() }) };
}
