// Page comite.html : toutes les places et leur état. Le comité les consulte, les corrige et en ajoute.
import { $, bouton, choisirJour, COTES, definitions, el, euros, fenetre, lien, metres, nommerStatuts, parNumero, pluriel, rue, simple, titreCircuit } from "./comite-outils.js";
import { ETATS, etatDe, JOURS as SAMEDI_DIMANCHE } from "./regles.js";
import { CIRCUITS, choix } from "./tableaux.js";

const PAR_PAGE = 100;
const STATUTS = choix("emplacements", "statut"), JOURS = choix("emplacements", "jours"), ORDRE = Object.keys(CIRCUITS);
const FILTRES = { ...ETATS, commercial: "Commercial" };
const NS = "http://www.w3.org/2000/svg";

export function ouvrirPlaces(c, page) {
  let etat = "", jour = "samedi", visibles = PAR_PAGE, montrees = 0, demandee = null;
  const cherche = el("input", { type: "search", placeholder: "Un numéro, un nom…" });
  const circuit = el("select", {}, [["", "Tous"], ...Object.entries(CIRCUITS)].map(([v, t]) => new Option(t, v)));
  const compteurs = el("div", { className: "comite-onglets", role: "group", "aria-label": "État des places" });
  const choixJour = el("div"), rues = el("div", { className: "comite-rues" }), rien = el("p", { className: "vide" });
  const suite = bouton("Voir les rues suivantes", () => { visibles = montrees + PAR_PAGE; c.afficher(); }, "clair");
  page.append(
    el("div", { className: "comite-barre" }, el("h2", {}, "Plan des places"), el("p", { className: "boutons" }, bouton("Ajouter", () => modifier(null), "clair"), bouton("Exporter vers Excel", (b) => exporter(b), "clair"), bouton("Imprimer", () => { visibles = Infinity; c.afficher(); print(); }, "clair"))),
    el("p", { className: "comite-intro" }, "Ici, vous voyez chaque rue et qui est où. Cliquez sur une place pour la corriger. Pour donner une place à quelqu'un, passez par le suivi."),
    choixJour, compteurs,
    el("details", { className: "comite-plus" }, el("summary", {}, "Voir le plan"), $("[data-plan]").content.cloneNode(true)),
    el("div", { className: "comite-tri" }, el("label", {}, "Circuit", circuit), el("label", {}, "Chercher", cherche)),
    rues, rien, suite);
  const relancer = () => { visibles = PAR_PAGE; c.afficher(); };
  cherche.addEventListener("input", relancer);
  circuit.addEventListener("change", relancer);

  const rangDe = (p) => ORDRE.includes(p.circuit) ? ORDRE.indexOf(p.circuit) : ORDRE.length; // sans circuit : à la fin
  const nomDe = (r) => c.trouver("brocanteurs", r.brocanteur[0])?.nom_complet ?? r.numero;
  const cleEtat = (e, p) => e.etat === "bloquee" && p.statut === "commercial" ? "commercial" : e.etat;
  const lignes = () => { const prises = c.prises(); return c.donnees.emplacements.map((p) => { const e = etatDe(p, prises, [jour]); return { p, e, cle: cleEtat(e, p) }; }); };
  /** Les places du circuit et de la recherche, rue par rue, sans tenir compte de l'état choisi. */
  function choisies() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    return lignes().filter(({ p, e }) => (!circuit.value || p.circuit === circuit.value) && mots.every((m) => simple([p.numero, p.adresse, p.remarques, ...e.par.map(nomDe)].join(" ")).includes(m))).sort((a, b) => rangDe(a.p) - rangDe(b.p) || parNumero(a.p, b.p));
  }
  /** Une place dans la rue : son numéro, sa taille, son état et qui l'occupe. */
  const dessiner = ({ p, e, cle }) => el("a", { href: `#emplacements/${p.id}`, className: `comite-stand etat-${cle}` }, el("strong", {}, p.numero), el("small", {}, `${metres(p.longueur)} × ${metres(p.profondeur)}${p.jours && p.jours !== "tous" ? `, ${JOURS[p.jours].toLowerCase()}` : ""}`),
    el("span", {}, e.par.length ? e.par.map(nomDe).join(", ") : e.titre), e.par.length > 0 && el("small", {}, e.titre));
  function afficher(id) {
    choixJour.replaceChildren(choisirJour(SAMEDI_DIMANCHE, jour, (j) => { jour = j; c.afficher(); }));
    const toutes = choisies(), liste = toutes.filter((l) => !etat || l.cle === etat);
    compteurs.replaceChildren(...[["", "Toutes"], ...Object.entries(FILTRES)].filter(([cle]) => cle !== "proposee" || toutes.some((l) => l.cle === cle)).map(([cle, titre]) => {
      const b = el("button", { type: "button", className: cle ? `etat-${cle}` : "", onclick: () => { etat = cle; relancer(); } }, el("span", {}, titre), el("strong", {}, String(cle ? toutes.filter((l) => l.cle === cle).length : toutes.length)));
      if (cle === etat) b.setAttribute("aria-current", "true");
      return b;
    }));
    // Une rue entière à la fois, jusqu'à en avoir assez à l'écran.
    const parRue = new Map(), dessins = [];
    for (const l of liste) parRue.set(l.p.circuit, [...(parRue.get(l.p.circuit) ?? []), l]);
    montrees = 0;
    for (const [nom, siennes] of parRue) {
      if (montrees >= visibles) break;
      const par = new Map(siennes.map((l) => [l.p.id, l]));
      dessins.push(rue(`${titreCircuit(nom)}, ${jour}`, siennes.map((l) => l.p), (p) => dessiner(par.get(p.id))));
      montrees += siennes.length;
    }
    rues.replaceChildren(...dessins);
    rien.hidden = liste.length > 0;
    rien.textContent = c.donnees.emplacements.length ? "Aucune place ne correspond." : "Aucune place pour l'instant. Ajoutez-les ici, ou importez une liste dans le tableau « Emplacements » de Baserow.";
    suite.hidden = liste.length <= montrees;
    dessinerPlan();
    if (id && id !== demandee) { const p = c.trouver("emplacements", id); if (p) montrer(p); }
    demandee = id;
  }

  // ---------- Le plan : les places libres de chaque circuit ----------
  function dessinerPlan() {
    const groupe = $("[data-positions]", page), prises = c.prises();
    const libres = (noms) => c.donnees.emplacements.filter((p) => noms.includes(p.circuit) && etatDe(p, prises, [jour]).etat === "libre").length;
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
    const passe = c.donnees.reservations.filter((r) => r.emplacements.includes(p.id) && r.statut !== "annulee").sort((a, b) => b.edition - a.edition);
    const d = fenetre({
      titre: `Place ${p.numero}`, contenu: [
        definitions([...SAMEDI_DIMANCHE.map((j) => { const s = etatDe(p, c.prises(), [j]); return [j === "samedi" ? "Samedi" : "Dimanche", [s.titre, ...s.par.map(nomDe)].join(", ")]; }), ["Circuit", p.circuit], ["Taille", `${metres(p.longueur)} m sur ${metres(p.profondeur)} m, ${metres(p.longueur * p.profondeur)} m²`], ["Prix", p.prix_1_jour > 0 && `${euros(p.prix_1_jour)} un jour, ${euros(p.prix_2_jours)} deux jours`], ["Jours possibles", JOURS[p.jours]], ["Côté", COTES[p.cote]], ["Adresse", p.adresse], ["Remarques", p.remarques],
          ["Google Maps", p.carte && el("a", { href: p.carte, target: "_blank", rel: "noopener" }, "Ouvrir la carte")]]),
        el("h3", {}, "Réservations"), passe.length ? el("ul", { className: "comite-documents" }, passe.map((r) => el("li", {}, lien(`${r.edition} : ${nomDe(r)}`, `#reservations/${r.id}`), el("small", {}, `${nommerStatuts(choix("reservations", "statut"))[r.statut]}${r.prix != null ? `, ${euros(r.prix)}` : ""}`)))) : el("p", {}, "Aucune."),
        c.historique(p.numero)],
      autres: [bouton("Modifier", () => { d.close(); modifier(p); }), !passe.length && bouton("Effacer", async (b) => { if (confirm(`Effacer la place ${p.numero} ?`) && await c.agir(b, () => c.serveur.supprimer("emplacements", p.id), "Place effacée.")) d.close(); }, "lien")],
    });
    d.addEventListener("close", () => { if (location.hash === `#emplacements/${p.id}`) { demandee = null; history.replaceState(null, "", "#emplacements"); } });
  }
  const modifier = (p) => fenetre({
    titre: p ? `Modifier la place ${p.numero}` : "Ajouter une place", champs: [
      { nom: "numero", titre: "Numéro", valeur: p?.numero, required: true, maxLength: 20, moitie: true }, { nom: "circuit", titre: "Circuit", type: "select", options: CIRCUITS, valeur: p?.circuit || circuit.value || "A", moitie: true },
      { nom: "longueur", titre: "Longueur, en mètres", type: "number", valeur: p?.longueur, min: 0, max: 99, required: true, moitie: true }, { nom: "profondeur", titre: "Profondeur, en mètres", type: "number", valeur: p?.profondeur, min: 0, max: 99, required: true, moitie: true },
      { nom: "statut", titre: "Existe cette année ?", type: "select", options: STATUTS, valeur: p?.statut || "disponible", moitie: true },
      { nom: "adresse", titre: "Adresse", valeur: p?.adresse, maxLength: 200, moitie: true },
      { nom: "remarques", titre: "Remarques, invisibles pour les exposants", type: "textarea", valeur: p?.remarques, maxLength: 2000, aide: "« Deux jours » ou « samedi seulement » dans les remarques limite les jours de la place." }, { nom: "carte", titre: "Lien Google Maps", type: "url", pattern: "https://.*", valeur: p?.carte, maxLength: 300 }],
    envoyer: (v, b) => c.agir(b, () => p ? c.serveur.modifier("emplacements", p.id, v) : c.serveur.creer("emplacements", v), p ? "Place modifiée." : "Place ajoutée."),
  });

  // ---------- Exporter ----------
  const exporter = (b) => c.exporter(b, [["Numéro", 11, (l) => l.p.numero], ["Circuit", 16, (l) => l.p.circuit], ["Longueur (m)", 13, (l) => l.p.longueur], ["Profondeur (m)", 14, (l) => l.p.profondeur], ["Prix un jour (€)", 15, (l) => l.p.prix_1_jour, "0.00"], ["Prix deux jours (€)", 17, (l) => l.p.prix_2_jours, "0.00"], ["État du samedi", 22, (l) => etatDe(l.p, c.prises(), ["samedi"]).titre], ["État du dimanche", 22, (l) => etatDe(l.p, c.prises(), ["dimanche"]).titre], ["Jours possibles", 20, (l) => JOURS[l.p.jours]], ["Côté", 14, (l) => COTES[l.p.cote]],
    ["Brocanteur", 30, (l) => etatDe(l.p, c.prises()).par.map(nomDe).join(" ; ")], ["Réservation", 34, (l) => etatDe(l.p, c.prises()).par.map((r) => r.numero).join(" ; ")], ["Adresse", 26, (l) => l.p.adresse], ["Remarques", 40, (l) => l.p.remarques]], choisies().filter((l) => !etat || l.cle === etat), "emplacements", "Emplacements");

  return { afficher, montrer: (cle) => { etat = cle; } };
}
