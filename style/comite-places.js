// Page comite.html : toutes les places, rue par rue, avec leur couleur et ce qu'il reste dans chaque rue. La fiche d'une place est dans comite-place.js.
import { $, bouton, choisirJour, COTES, el, metres, parNumero, pluriel, rue, simple, titreCircuit } from "./comite-outils.js";
import { depot, glissable } from "./comite-glisser.js";
import { attendent, COULEURS, couleurDe, donnerPlace, modifierPlace, souhait } from "./comite-place.js";
import { etatDe, JOURS as SAMEDI_DIMANCHE } from "./regles.js";
import { CIRCUITS, choix } from "./tableaux.js";

const PAR_PAGE = 100;
const JOURS = choix("emplacements", "jours"), ORDRE = Object.keys(CIRCUITS);
const NS = "http://www.w3.org/2000/svg";

export function ouvrirPlaces(c, page) {
  let etat = "", jour = "samedi", circuit = "", visibles = PAR_PAGE, montrees = 0;
  const cherche = el("input", { type: "search", placeholder: "Chercher une place, un nom…", "aria-label": "Chercher une place" });
  const compteurs = el("div", { className: "comite-onglets", role: "group", "aria-label": "Couleur des places" }), capacites = el("div", { className: "comite-capacites", role: "group", "aria-label": "Places libres par rue" });
  const choixJour = el("div"), rues = el("div", { className: "comite-rues" }), aPlacer = el("div", { className: "comite-aplacer" }), rien = el("p", { className: "vide" });
  const suite = bouton("Voir les rues suivantes", () => { visibles = montrees + PAR_PAGE; c.afficher(); }, "clair");
  page.append(
    el("div", { className: "comite-barre" }, el("h2", {}, "Plan des places"), el("p", { className: "boutons" }, bouton("Ajouter", () => modifierPlace(c, null, circuit || "A"), "clair"), bouton("Adresses sur la carte", () => c.aller("adresses"), "clair"), bouton("Exporter vers Excel", (b) => exporter(b), "clair"), bouton("Imprimer", () => { visibles = Infinity; c.afficher(); print(); }, "clair"))),
    el("p", { className: "comite-intro" }, "Choisissez une rue, puis cliquez sur une place : sa fiche dit qui l'occupe, ou permet de la donner à quelqu'un."),
    choixJour, capacites, el("div", { className: "comite-choix" }, el("label", { className: "comite-cherche" }, cherche)), compteurs,
    el("details", { className: "comite-plus" }, el("summary", {}, "Voir le plan du village"), $("[data-plan]").content.cloneNode(true)),
    aPlacer, rues, rien, suite);
  const relancer = () => { visibles = PAR_PAGE; c.afficher(); };
  const choisirRue = (n) => { circuit = circuit === n ? "" : n; relancer(); };
  cherche.addEventListener("input", relancer);

  const rangDe = (p) => ORDRE.includes(p.circuit) ? ORDRE.indexOf(p.circuit) : ORDRE.length; // sans circuit : à la fin
  const nomDe = (r) => c.trouver("brocanteurs", r.brocanteur[0])?.nom_complet ?? r.numero;
  const lignes = () => { const prises = c.prises(); return c.donnees.emplacements.map((p) => { const e = etatDe(p, prises, [jour]); return { p, e, cle: couleurDe(e.etat) }; }); };
  /** Les places du circuit et de la recherche, rue par rue, sans tenir compte de l'état choisi. */
  function choisies() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    return lignes().filter(({ p, e }) => (!circuit || p.circuit === circuit) && mots.every((m) => simple([p.numero, p.adresse, p.remarques, ...e.par.map(nomDe)].join(" ")).includes(m))).sort((a, b) => rangDe(a.p) - rangDe(b.p) || parNumero(a.p, b.p));
  }
  /** Une place dans la rue : son numéro, sa taille, son état et qui l'occupe. */
  function dessiner(l) {
    const { p, e, cle } = l, a = stand(l), r = e.par[0];
    if (cle === "libre") return depot(a, (chose) => Boolean(chose.personne), ({ personne: x, place }) => donnerPlace(c, x, p, place));
    return e.par.length === 1 ? glissable(a, { nom: nomDe(r), personne: { r, fiche: `reservations/${r.id}` }, place: p.id }) : a;
  }
  const nomCherche = el("input", { type: "search", placeholder: "Chercher un nom à placer…", "aria-label": "Chercher une personne à placer", oninput: () => dessinerNoms() });
  const phrase = el("p"), noms = el("ul");
  aPlacer.append(phrase, nomCherche, noms);
  /** Les personnes à placer, à glisser sur une place libre. Celles qui demandent la rue choisie passent devant. */
  function dessinerAPlacer() {
    const gens = attendent(c, { circuit });
    aPlacer.hidden = !gens.length;
    nomCherche.hidden = gens.length <= 10;
    phrase.replaceChildren(el("strong", {}, `${pluriel(gens.length, "personne")} à placer.`), " Glissez un nom sur une place libre. Glissez une place occupée vers une place libre pour déplacer quelqu'un.");
    dessinerNoms(gens);
  }
  function dessinerNoms(tous = attendent(c, { circuit })) {
    const gens = nomCherche.hidden ? tous : tous.filter((x) => simple(x.nom).includes(simple(nomCherche.value).trim()));
    noms.replaceChildren(...gens.slice(0, 30).map((x) => el("li", {}, glissable(el("a", { href: `#${x.fiche}` }, x.nom, el("small", {}, souhait(x))), { nom: x.nom, personne: x }))), ...(gens.length > 30 ? [el("li", { className: "aide" }, `et ${gens.length - 30} autres`)] : gens.length ? [] : [el("li", { className: "aide" }, "Personne à ce nom.")]));
  }
  const stand = ({ p, e, cle }) => el("a", { href: `#emplacements/${p.id}`, className: `comite-stand ton-${cle}` }, el("strong", {}, p.numero), el("small", {}, `${metres(p.longueur)} × ${metres(p.profondeur)}${p.jours && p.jours !== "tous" ? `, ${JOURS[p.jours].toLowerCase()}` : ""}`),
    el("span", {}, e.par.length ? e.par.map(nomDe).join(", ") : e.titre), e.par.length > 0 && el("small", {}, e.titre));
  function afficher() {
    choixJour.replaceChildren(choisirJour(SAMEDI_DIMANCHE, jour, (j) => { jour = j; c.afficher(); }));
    const toutes = choisies(), liste = toutes.filter((l) => !etat || l.cle === etat);
    compteurs.replaceChildren(...[["", "Toutes"], ...Object.entries(COULEURS)].map(([cle, titre]) => {
      const b = el("button", { type: "button", className: cle ? `ton-${cle}` : "", onclick: () => { etat = etat === cle ? "" : cle; relancer(); } }, el("span", {}, titre), el("strong", {}, String(cle ? toutes.filter((l) => l.cle === cle).length : toutes.length)));
      b.setAttribute("aria-pressed", String(cle === etat));
      return b;
    }));
    dessinerCapacites();
    dessinerAPlacer();
    // Une rue entière à la fois, jusqu'à en avoir assez à l'écran.
    const parRue = new Map(), dessins = [];
    for (const l of liste) parRue.set(l.p.circuit, [...(parRue.get(l.p.circuit) ?? []), l]);
    montrees = 0;
    for (const [nom, siennes] of parRue) {
      if (montrees >= visibles) break;
      const par = new Map(siennes.map((l) => [l.p.id, l]));
      dessins.push(rue(`${titreCircuit(nom)}, ${jour}`, siennes.map((l) => l.p), (p) => dessiner(par.get(p.id)), c.positions.dessin(nom)));
      if (nom.length === 1 && !c.positions.pret(nom)) dessins.push(el("p", { className: "aide" }, "Pour voir les maisons et la vraie position des places, posez les points de cette rue dans « Adresses sur la carte »."));
      montrees += siennes.length;
    }
    rues.replaceChildren(...dessins);
    rien.hidden = liste.length > 0;
    rien.textContent = c.donnees.emplacements.length ? "Aucune place ne correspond." : "Aucune place pour l'instant. Ajoutez-les ici, ou importez une liste dans le tableau « Emplacements » de Baserow.";
    suite.hidden = liste.length <= montrees;
    dessinerPlan();
  }

  // ---------- Ce qu'il reste par rue ----------
  function dessinerCapacites() {
    const par = new Map();
    for (const { p, cle } of lignes()) {
      if (cle === "ferme") continue;
      const r = par.get(p.circuit) ?? { total: 0, libre: 0, reserve: 0, paye: 0, metres: 0 };
      r.total++; r[cle]++;
      if (cle === "libre") r.metres += p.longueur;
      par.set(p.circuit, r);
    }
    capacites.replaceChildren(...[...par].sort(([a], [b]) => ORDRE.indexOf(a) - ORDRE.indexOf(b)).map(([nom, r]) => {
      const part = (cle) => { const i = el("i", { className: `ton-${cle}` }); i.style.width = `${100 * r[cle] / r.total}%`; return i; };
      const b = el("button", { type: "button", onclick: () => choisirRue(nom) }, el("b", {}, titreCircuit(nom)), el("span", { className: `chiffre${r.libre ? "" : " plein"}` }, r.libre ? pluriel(r.libre, "libre") : "Complet"), el("small", {}, `sur ${r.total}${r.libre ? `, ${metres(r.metres)} m` : ""}`), el("span", { className: "jauge", "aria-hidden": "true" }, part("paye"), part("reserve")));
      b.setAttribute("aria-pressed", String(circuit === nom));
      return b;
    }));
  }

  // ---------- Le plan : les places libres de chaque circuit ----------
  function dessinerPlan() {
    const groupe = $("[data-positions]", page), prises = c.prises();
    const libres = (noms) => c.donnees.emplacements.filter((p) => noms.includes(p.circuit) && etatDe(p, prises, [jour]).etat === "libre").length;
    groupe.replaceChildren(...Object.entries(JSON.parse(groupe.dataset.positions)).map(([zone, [x, y]]) => {
      const noms = zone === "CH" ? ["Grand chapiteau", "Petit chapiteau"] : [zone], n = libres(noms);
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", `emplacement-repere${n ? "" : " occupe"}${noms.includes(circuit) ? " selectionne" : ""}`);
      g.setAttribute("transform", `translate(${x} ${y})`);
      for (const [nom, v] of Object.entries({ tabindex: "0", role: "button", "aria-label": `${zone === "CH" ? "Chapiteaux" : `Circuit ${zone}`}, ${pluriel(n, "place libre", "places libres")}` })) g.setAttribute(nom, v);
      const rond = document.createElementNS(NS, "circle"); rond.setAttribute("r", "46");
      const lettre = document.createElementNS(NS, "text"); lettre.setAttribute("y", "2"); lettre.textContent = zone;
      const compte = document.createElementNS(NS, "text"); compte.setAttribute("y", "32"); compte.setAttribute("class", "compte-zone"); compte.textContent = n;
      g.append(rond, lettre, compte);
      const choisir = () => choisirRue(noms[0]);
      g.addEventListener("click", choisir);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(); } });
      return g;
    }));
  }

  // ---------- Exporter ----------
  const exporter = (b) => c.exporter(b, [["Numéro", 11, (l) => l.p.numero], ["Circuit", 16, (l) => l.p.circuit], ["Longueur (m)", 13, (l) => l.p.longueur], ["Profondeur (m)", 14, (l) => l.p.profondeur], ["Prix un jour (€)", 15, (l) => l.p.prix_1_jour, "0.00"], ["Prix deux jours (€)", 17, (l) => l.p.prix_2_jours, "0.00"], ["État du samedi", 22, (l) => etatDe(l.p, c.prises(), ["samedi"]).titre], ["État du dimanche", 22, (l) => etatDe(l.p, c.prises(), ["dimanche"]).titre], ["Jours possibles", 20, (l) => JOURS[l.p.jours]], ["Côté", 14, (l) => COTES[l.p.cote]],
    ["Brocanteur", 30, (l) => etatDe(l.p, c.prises()).par.map(nomDe).join(" ; ")], ["Réservation", 34, (l) => etatDe(l.p, c.prises()).par.map((r) => r.numero).join(" ; ")], ["Adresse", 26, (l) => l.p.adresse], ["Remarques", 40, (l) => l.p.remarques]], choisies().filter((l) => !etat || l.cle === etat), "emplacements", "Emplacements");

  return { afficher };
}
