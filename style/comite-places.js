// Page comite.html : toutes les places et leur état. Le comité les consulte, les corrige, en ajoute, et importe la liste officielle.
import { $, bouton, definitions, el, euros, fenetre, lien, metres, parNumero, pluriel, simple } from "./comite-outils.js";
import { ETATS, etatDe } from "./regles.js";
import { CIRCUITS, choix } from "./tableaux.js";

const PAR_PAGE = 150;
const STATUTS = choix("emplacements", "statut"), JOURS = choix("emplacements", "jours"), COTES = { "": "", ...choix("emplacements", "cote") };
const FILTRES = { ...ETATS, commercial: "Commercial" };
const NS = "http://www.w3.org/2000/svg";

export function ouvrirPlaces(c, page) {
  let etat = "", visibles = PAR_PAGE, demandee = null;
  const cherche = el("input", { type: "search", placeholder: "Un numéro, un nom…" });
  const circuit = el("select", {}, [["", "Tous"], ...Object.entries(CIRCUITS)].map(([v, t]) => new Option(t, v)));
  const compteurs = el("div", { className: "comite-onglets", role: "group", "aria-label": "État des places" });
  const corps = el("tbody"), rien = el("p", { className: "vide" });
  const suite = bouton("Voir les suivantes", () => { visibles += PAR_PAGE; c.afficher(); }, "clair");
  const fichier = el("input", { type: "file", accept: ".csv", className: "cache" });
  page.append(
    el("div", { className: "comite-barre" }, el("h2", {}, "Emplacements"), el("p", { className: "boutons" }, bouton("Ajouter", () => modifier(null), "clair"), el("label", { className: "bouton petit clair" }, fichier, "Importer un CSV"), bouton("Exporter vers Excel", (b) => exporter(b), "clair"), bouton("Imprimer", () => { visibles = Infinity; c.afficher(); print(); }, "clair"))),
    compteurs,
    el("details", { className: "comite-plus" }, el("summary", {}, "Voir le plan"), $("[data-plan]").content.cloneNode(true)),
    el("div", { className: "comite-tri" }, el("label", {}, "Circuit", circuit), el("label", {}, "Chercher", cherche)),
    el("table", { className: "comite-table comite-emplacements" }, el("thead", {}, el("tr", {}, ["Place", "Circuit", "Taille", "État", "Brocanteur"].map((t) => el("th", {}, t)))), corps), rien, suite);
  const relancer = () => { visibles = PAR_PAGE; c.afficher(); };
  cherche.addEventListener("input", relancer);
  circuit.addEventListener("change", relancer);

  const nomDe = (r) => c.trouver("brocanteurs", r.brocanteur[0])?.nom_complet ?? r.numero;
  const cleEtat = (e, p) => e.etat === "bloquee" && p.statut === "commercial" ? "commercial" : e.etat;
  const lignes = () => { const prises = c.prises(); return c.donnees.emplacements.map((p) => { const e = etatDe(p, prises); return { p, e, cle: cleEtat(e, p) }; }); };
  /** Les places du circuit et de la recherche, sans tenir compte de l'état choisi. */
  function choisies() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    return lignes().filter(({ p, e }) => (!circuit.value || p.circuit === circuit.value) && mots.every((m) => simple([p.numero, p.adresse, p.remarques, ...e.par.map(nomDe)].join(" ")).includes(m))).sort((a, b) => parNumero(a.p, b.p));
  }
  function afficher(id) {
    const toutes = choisies(), liste = toutes.filter((l) => !etat || l.cle === etat);
    compteurs.replaceChildren(...[["", "Toutes"], ...Object.entries(FILTRES)].map(([cle, titre]) => {
      const b = el("button", { type: "button", className: cle ? `etat-${cle}` : "", onclick: () => { etat = cle; relancer(); } }, el("span", {}, titre), el("strong", {}, String(cle ? toutes.filter((l) => l.cle === cle).length : toutes.length)));
      if (cle === etat) b.setAttribute("aria-current", "true");
      return b;
    }));
    corps.replaceChildren(...liste.slice(0, visibles).map(({ p, e, cle }) => el("tr", {},
      el("td", {}, lien(p.numero, `#emplacements/${p.id}`)), el("td", {}, p.circuit), el("td", {}, `${metres(p.longueur)} × ${metres(p.profondeur)} m`, p.jours && p.jours !== "tous" && el("small", {}, JOURS[p.jours])),
      el("td", {}, el("span", { className: `comite-etat etat-${cle}` }, e.titre)), el("td", {}, e.par.map((r) => el("a", { href: `#reservations/${r.id}`, className: "comite-occupant" }, nomDe(r), e.par.length > 1 || r.duree !== "deux_jours" ? ` (${r.duree})` : ""))))));
    corps.parentElement.hidden = !liste.length;
    rien.hidden = liste.length > 0;
    rien.textContent = c.donnees.emplacements.length ? "Aucune place ne correspond." : "Aucune place pour l'instant. Importez la liste officielle, ou ajoutez les places une par une.";
    suite.hidden = liste.length <= visibles;
    dessinerPlan();
    if (id && id !== demandee) { const p = c.trouver("emplacements", id); if (p) montrer(p); }
    demandee = id;
  }

  // ---------- Le plan : les places libres de chaque circuit ----------
  function dessinerPlan() {
    const groupe = $("[data-positions]", page), prises = c.prises();
    const libres = (noms) => c.donnees.emplacements.filter((p) => noms.includes(p.circuit) && etatDe(p, prises).etat === "libre").length;
    groupe.replaceChildren(...Object.entries(JSON.parse(groupe.dataset.positions)).map(([zone, [x, y]]) => {
      const noms = zone === "CH" ? ["Grand chapiteau", "Petit chapiteau"] : [zone], n = libres(noms);
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", `emplacement-repere${n ? "" : " occupe"}${noms.includes(circuit.value) ? " selectionne" : ""}`);
      g.setAttribute("transform", `translate(${x} ${y})`);
      for (const [nom, v] of Object.entries({ tabindex: "0", role: "button", "aria-label": `${zone === "CH" ? "Chapiteaux" : `Circuit ${zone}`}, ${pluriel(n, "place libre", "places libres")}` })) g.setAttribute(nom, v);
      const rond = document.createElementNS(NS, "circle"); rond.setAttribute("r", "46");
      const lettre = document.createElementNS(NS, "text"); lettre.setAttribute("y", "2"); lettre.textContent = zone;
      const compte = document.createElementNS(NS, "text"); compte.setAttribute("y", "32"); compte.setAttribute("class", "compte-zone"); compte.textContent = n;
      g.append(rond, lettre, compte);
      const choisir = () => { circuit.value = circuit.value === noms[0] ? "" : noms[0]; relancer(); };
      g.addEventListener("click", choisir);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(); } });
      return g;
    }));
  }

  // ---------- Une place ----------
  function montrer(p) {
    const e = etatDe(p, c.prises());
    const passe = c.donnees.reservations.filter((r) => r.emplacements.includes(p.id) && r.statut !== "annulee").sort((a, b) => b.edition - a.edition);
    const d = fenetre({
      titre: `Place ${p.numero}`, contenu: [
        definitions([["État", e.titre], ["Circuit", p.circuit], ["Taille", `${metres(p.longueur)} m sur ${metres(p.profondeur)} m, ${metres(p.longueur * p.profondeur)} m²`], ["Jours possibles", JOURS[p.jours]], ["Côté", COTES[p.cote]], ["Adresse", p.adresse], ["Remarques", p.remarques],
          ["Google Maps", p.carte && el("a", { href: p.carte, target: "_blank", rel: "noopener" }, "Ouvrir la carte")]]),
        el("h3", {}, "Réservations"), passe.length ? el("ul", { className: "comite-documents" }, passe.map((r) => el("li", {}, lien(`${r.edition} : ${nomDe(r)}`, `#reservations/${r.id}`), el("small", {}, `${choix("reservations", "statut")[r.statut]}${r.prix != null ? `, ${euros(r.prix)}` : ""}`)))) : el("p", {}, "Aucune."),
        c.historique(p.numero)],
      autres: [bouton("Modifier", () => { d.close(); modifier(p); }), !passe.length && bouton("Effacer", async (b) => { if (confirm(`Effacer la place ${p.numero} ?`) && await c.agir(b, () => c.serveur.supprimer("emplacements", p.id), "Place effacée.")) d.close(); }, "lien")],
    });
    d.addEventListener("close", () => { if (location.hash === `#emplacements/${p.id}`) { demandee = null; history.replaceState(null, "", "#emplacements"); } });
  }
  const modifier = (p) => fenetre({
    titre: p ? `Modifier la place ${p.numero}` : "Ajouter une place", champs: [
      { nom: "numero", titre: "Numéro", valeur: p?.numero, required: true, maxLength: 20, moitie: true }, { nom: "circuit", titre: "Circuit", type: "select", options: CIRCUITS, valeur: p?.circuit || circuit.value || "A", moitie: true },
      { nom: "longueur", titre: "Longueur, en mètres", type: "number", valeur: p?.longueur, min: 0, max: 99, required: true, moitie: true }, { nom: "profondeur", titre: "Profondeur, en mètres", type: "number", valeur: p?.profondeur, min: 0, max: 99, required: true, moitie: true },
      { nom: "statut", titre: "Statut", type: "select", options: STATUTS, valeur: p?.statut || "disponible", moitie: true }, { nom: "jours", titre: "Jours possibles", type: "select", options: JOURS, valeur: p?.jours || "tous", moitie: true },
      { nom: "cote", titre: "Côté de la rue", type: "select", options: COTES, valeur: p?.cote, moitie: true }, { nom: "adresse", titre: "Adresse", valeur: p?.adresse, maxLength: 200, moitie: true },
      { nom: "remarques", titre: "Remarques, invisibles pour les exposants", type: "textarea", valeur: p?.remarques, maxLength: 2000 }, { nom: "carte", titre: "Lien Google Maps", type: "url", pattern: "https://.*", valeur: p?.carte, maxLength: 300 }],
    envoyer: (v, b) => c.agir(b, () => p ? c.serveur.modifier("emplacements", p.id, v) : c.serveur.creer("emplacements", v), p ? "Place modifiée." : "Place ajoutée."),
  });

  // ---------- Importer et exporter ----------
  fichier.addEventListener("change", async () => {
    const [f] = fichier.files;
    fichier.value = "";
    if (!f) return;
    c.erreur.textContent = "";
    let texte, bilan;
    try { texte = await f.text(); bilan = await c.serveur.importer(texte, true); } catch (e) { c.erreur.textContent = `Le fichier ne convient pas. ${e.message}`; return; }
    const rienAFaire = !bilan.nouvelles && !bilan.modifiees;
    fenetre({
      titre: "Importer la liste des places", oui: "Importer", contenu: [
        el("p", {}, rienAFaire ? `Les ${bilan.total} places du fichier sont déjà à jour.` : `${pluriel(bilan.nouvelles, "nouvelle place", "nouvelles places")}, ${pluriel(bilan.modifiees, "place à mettre à jour", "places à mettre à jour")}. Aucune place n'est effacée.`),
        bilan.remarques.length > 0 && el("div", {}, el("h3", {}, "À vérifier dans le fichier"), el("ul", { className: "comite-documents" }, bilan.remarques.map((r) => el("li", {}, r))))],
      envoyer: rienAFaire ? null : (v, b) => c.agir(b, async () => { const r = await c.serveur.importer(texte, false); c.donnees.emplacements = r.liste; }, "Liste des places importée."),
    });
  });
  const exporter = (b) => c.exporter(b, [["Numéro", 11, (l) => l.p.numero], ["Circuit", 16, (l) => l.p.circuit], ["Longueur (m)", 13, (l) => l.p.longueur], ["Profondeur (m)", 14, (l) => l.p.profondeur], ["État", 24, (l) => l.e.titre], ["Jours possibles", 20, (l) => JOURS[l.p.jours]], ["Côté", 9, (l) => COTES[l.p.cote]],
    ["Brocanteur", 30, (l) => l.e.par.map(nomDe).join(" ; ")], ["Réservation", 18, (l) => l.e.par.map((r) => r.numero).join(" ; ")], ["Adresse", 26, (l) => l.p.adresse], ["Remarques", 40, (l) => l.p.remarques]], choisies().filter((l) => !etat || l.cle === etat), "emplacements", "Emplacements");

  return { afficher, montrer: (cle) => { etat = cle; } };
}
