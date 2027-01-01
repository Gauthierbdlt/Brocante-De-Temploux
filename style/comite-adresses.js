// Page comite.html : donner une adresse à chaque place. Le comité pointe une place sur cinquante, la page place les autres (places-carte.js),
// montre les adresses, et n'écrit dans Baserow qu'après un clic. Les points sont gardés dans le tableau « Réglages ».
import { ouvrirCarte, versTerre } from "./administration-carte.js";
import { bouton, el, parNumero, pluriel, tableau, titreCircuit } from "./comite-outils.js";
import { aPointer, mesurerRue, placer, placerEnsemble } from "./places-carte.js";
import { CIRCUITS, coteDe } from "./tableaux.js";

const PAR_ENVOI = 200, ZONES = Object.keys(CIRCUITS);
const svg = (balise, attributs, texte = "") => { const e = document.createElementNS("http://www.w3.org/2000/svg", balise); for (const [n, v] of Object.entries(attributs)) e.setAttribute(n, v); e.textContent = texte; return e; };
const estRue = (zone) => zone.length === 1;

export function ouvrirAdresses(c, page) {
  let fond = null, maisons = null, carte = null, zone = "A", actif = "", remplacer = false, attente = Promise.resolve();
  const choixZone = el("div", { className: "comite-onglets", role: "group", "aria-label": "Zones" });
  const consigne = el("p", { className: "carte-consigne", role: "status" }), points = el("div", { className: "carte-points" }), autre = el("input", { type: "text", "aria-label": "Numéro d'une autre place à pointer", placeholder: "Autre place, par exemple A075", maxLength: 20 });
  const soucis = el("ul", { className: "carte-soucis" }), etat = el("p", { className: "aide", role: "status" }), cadre = el("div", { className: "carte-cadre" }), resultat = el("div", { className: "carte-resultat" });
  const ajouter = el("form", { className: "carte-ajouter", onsubmit: (e) => {
    e.preventDefault();
    const p = lesPlaces().find((x) => x.numero.toLowerCase() === autre.value.trim().toLowerCase());
    autre.setCustomValidity(p ? "" : `Cette place n'existe pas dans ${titreCircuit(zone)}.`);
    if (!autre.reportValidity()) return;
    autre.value = ""; actif = p.numero; dessiner();
  } }, autre, el("button", { type: "submit", className: "bouton petit clair" }, "Pointer"));
  autre.addEventListener("input", () => autre.setCustomValidity(""));
  page.append(el("div", { className: "comite-barre" }, el("h2", {}, "Adresses sur la carte"), el("p", { className: "boutons" }, bouton("Revenir au plan des places", () => c.aller("emplacements"), "clair"))),
    el("p", { className: "comite-intro" }, "Pointez une place sur cinquante. La page calcule où sont les autres avec leur largeur, et trouve la maison la plus proche."),
    choixZone, consigne, el("div", { className: "carte-places" }, el("div", { className: "carte-panneau" }, points, ajouter, soucis, etat), cadre), resultat);

  const lesPlaces = (z = zone) => c.donnees.emplacements.filter((p) => p.circuit === z);
  const pointee = (z = zone) => { c.carte ??= {}; return c.carte[z] ??= { pair: null, reperes: {} }; };
  /** Les places à pointer, et celles que le comité a ajoutées. */
  function demandees(z = zone) {
    if (!estRue(z)) return [];
    const liste = aPointer(lesPlaces(z)).map((p) => p.numero);
    return [...new Set([...liste, ...Object.keys(pointee(z).reperes)])].map((numero) => ({ numero })).sort(parNumero).map((p) => p.numero);
  }
  const ENSEMBLE = "tout", COTE = "pair"; // le point d'un chapiteau, le point du côté pair
  const etapes = (z = zone) => estRue(z) ? [COTE, ...demandees(z)] : [ENSEMBLE];
  const faite = (e, z = zone) => e === COTE ? Boolean(pointee(z).pair) : Boolean(pointee(z).reperes[e]);
  const nomEtape = (e) => e === COTE ? "Côté pair" : e === ENSEMBLE ? "Le chapiteau" : e;
  const finie = (z) => lesPlaces(z).length > 0 && etapes(z).every((e) => faite(e, z));
  const avancer = () => { actif = etapes().find((e) => !faite(e)) ?? ""; };

  /** L'un après l'autre, pour que le dernier point gagne. */
  function garder() {
    const z = zone, corps = structuredClone({ zone: z, ...pointee(z) });
    etat.textContent = "J'enregistre…";
    attente = attente.then(async () => {
      try { await c.serveur.changerReglages("carte", corps); etat.textContent = "Vos points sont enregistrés. Vous pouvez arrêter et continuer plus tard."; }
      catch (e) { etat.textContent = `Ce point n'est pas enregistré. ${e.code ? e.message : "Le serveur ne répond pas"}. Pointez-le de nouveau.`; }
    });
  }
  function pointer([x, y]) {
    if (!actif) return;
    const ici = [Math.round(x * 10) / 10, Math.round(y * 10) / 10], p = pointee();
    if (actif === COTE) p.pair = ici; else p.reperes[actif] = ici;
    avancer(); garder(); dessiner();
  }
  function calculer() {
    const p = pointee(), places = lesPlaces();
    if (!estRue(zone)) return p.reperes[ENSEMBLE] ? placerEnsemble({ places, point: p.reperes[ENSEMBLE], nom: zone, fond, maisons }) : { positions: [], soucis: [] };
    const trace = fond.circuits[zone].trace;
    return placer({ places, trace, reperes: p.reperes, pair: p.pair && mesurerRue(trace).trouver(p.pair).cote, fond, maisons });
  }
  const lienCarte = (p) => { const [lat, lon] = versTerre([p.x, p.y], fond.origine, 6); return `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`; };

  function dessinerCarte({ positions }) {
    const p = pointee(), calque = [];
    for (const liste of Object.values(maisons)) for (const [n, x, y] of liste) calque.push(svg("text", { class: "maison", x, y }, n));
    for (const q of estRue(zone) ? positions : []) {
      const g = svg("g", { class: `place ${q.cote}`, transform: `translate(${q.x} ${q.y}) rotate(${Math.abs(q.angle) > 90 ? q.angle + 180 : q.angle})` });
      g.append(svg("title", {}, `${q.numero} : ${q.adresse}`), svg("rect", { x: -q.largeur / 2, y: -2, width: q.largeur, height: 4 }), svg("text", { y: 0.6 }, q.numero));
      calque.push(g);
    }
    const point = (nom, [x, y], texte) => { const g = svg("g", { class: `pointe${actif === nom ? " choisie" : ""}`, transform: `translate(${x} ${y})` }); g.append(svg("circle", {}), svg("text", { dy: "-.9em" }, texte)); calque.push(g); };
    if (p.pair) point(COTE, p.pair, "pair");
    for (const [n, xy] of Object.entries(p.reperes)) point(n, xy, n === ENSEMBLE ? zone : n);
    carte.dessiner({ traces: estRue(zone) ? [{ id: zone, d: fond.circuits[zone].trace, couleur: 2 }] : [], calque, pose: Boolean(actif) });
  }
  function dessinerResultat({ positions }) {
    const trouvees = new Map(c.donnees.emplacements.map((p) => [p.id, p]));
    const lignes = positions.map((q) => ({ q, p: trouvees.get(q.id), lien: lienCarte(q) })).filter((l) => l.p).sort((a, b) => parNumero(a.p, b.p));
    const nouvelles = lignes.filter((l) => !l.p.adresse), changees = lignes.filter((l) => l.p.adresse && (l.p.adresse !== l.q.adresse || l.p.carte !== l.lien)), aEcrire = remplacer ? [...nouvelles, ...changees] : nouvelles;
    if (!positions.length) return resultat.replaceChildren();
    const coche = el("input", { type: "checkbox", checked: remplacer, onchange: (e) => { remplacer = e.target.checked; dessiner(); } });
    const ecrire = bouton(aEcrire.length ? `Écrire ${pluriel(aEcrire.length, "adresse")} dans Baserow` : "Rien à écrire", (b) => c.agir(b, async () => {
      for (let i = 0; i < aEcrire.length; i += PAR_ENVOI) c.noter(await c.serveur.ecrireAdresses(aEcrire.slice(i, i + PAR_ENVOI).map(({ q, p, lien }) => ({ id: p.id, adresse: q.adresse, carte: lien, avant: p.adresse }))));
      remplacer = false;
    }, `${pluriel(aEcrire.length, "adresse écrite", "adresses écrites")}.`), "");
    ecrire.disabled = !aEcrire.length;
    const montrees = lignes.map((l) => el("tr", { className: l.p.adresse && !remplacer ? "gardee" : "" }, el("td", {}, l.p.numero), el("td", {}, l.p.adresse || "Vide"), el("td", {}, l.q.adresse), el("td", {}, el("a", { href: l.lien, target: "_blank", rel: "noopener" }, "Voir"))));
    const table = tableau(["Place", "Dans Baserow", "Calculée", "Google Maps"], []);
    table.tBodies[0].append(...montrees);
    resultat.replaceChildren(...[
      el("h3", {}, `${titreCircuit(zone)} : ${pluriel(lignes.length, "place placée", "places placées")}`),
      el("p", {}, `${pluriel(nouvelles.length, "place")} sans adresse${changees.length ? `, ${changees.length} avec une autre adresse ou un autre lien` : ""}. Rien ne change dans Baserow avant votre clic.`),
      changees.length && el("label", { className: "comite-radio" }, coche, el("span", {}, `Remplacer aussi ${pluriel(changees.length, "adresse déjà écrite", "adresses déjà écrites")}`)),
      el("p", { className: "boutons" }, ecrire), el("details", { className: "comite-plus" }, el("summary", {}, "Voir toutes les adresses"), table)].filter(Boolean));
  }
  function dessiner() {
    const ouverte = Boolean(resultat.querySelector("details")?.open), calcul = calculer(), liste = etapes(), combien = lesPlaces().length;
    choixZone.replaceChildren(...ZONES.filter((z) => lesPlaces(z).length).map((z) => {
      const b = el("button", { type: "button", onclick: () => choisir(z) }, el("span", {}, z), el("strong", {}, finie(z) ? "✓" : `${etapes(z).filter((e) => faite(e, z)).length}/${etapes(z).length}`));
      b.setAttribute("aria-pressed", String(z === zone));
      return b;
    }));
    consigne.textContent = !combien ? "Cette zone n'a pas de place." : !actif ? "Tous les points sont posés. Regardez les places sur la carte, puis descendez pour les adresses."
      : actif === COTE ? "Cliquez sur la carte, du côté PAIR de la rue." : actif === ENSEMBLE ? `Cliquez sur la carte, au milieu du ${zone.toLowerCase()}.` : `Cliquez sur la carte, là où se trouve la place ${actif}, côté ${coteDe(actif)}.`;
    points.replaceChildren(...liste.map((e) => {
      const b = el("button", { type: "button", className: faite(e) ? "posee" : "", onclick: () => { actif = e; dessiner(); } }, nomEtape(e), el("small", {}, faite(e) ? "posé" : "à poser"));
      b.setAttribute("aria-pressed", String(e === actif));
      const ajoutee = estRue(zone) && e !== COTE && faite(e) && !aPointer(lesPlaces()).some((p) => p.numero === e);
      return ajoutee ? el("span", {}, b, el("button", { type: "button", className: "lien-efface", onclick: () => { delete pointee().reperes[e]; avancer(); garder(); dessiner(); } }, `Retirer ${e}`)) : b;
    }));
    ajouter.hidden = !estRue(zone);
    soucis.replaceChildren(...calcul.soucis.map((t) => el("li", {}, t)));
    dessinerCarte(calcul);
    dessinerResultat(calcul);
    if (ouverte) { const d = resultat.querySelector("details"); if (d) d.open = true; }
  }
  function choisir(z) {
    zone = z; remplacer = false; etat.textContent = ""; avancer(); dessiner();
    const trace = fond.circuits[estRue(z) ? z : "CH"].trace.match(/-?\d+(\.\d+)?/g).map(Number), xs = trace.filter((_, i) => !(i % 2)), ys = trace.filter((_, i) => i % 2);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    carte.montrer([x, y, Math.max(...xs) - x, Math.max(...ys) - y], 200);
  }
  async function afficher() {
    if (carte) return dessiner();
    consigne.textContent = "La carte s'ouvre…";
    try {
      const lire = async (nom) => { const r = await fetch(new URL(`${nom}.json`, import.meta.url)); if (!r.ok) throw new Error(nom); return await r.json(); };
      if (!fond) [fond, maisons] = await Promise.all([lire("plan_fond"), lire("maisons")]);
    } catch { consigne.textContent = "La carte ne s'ouvre pas. Rechargez la page."; return; }
    if (carte) return;
    carte = ouvrirCarte({ fond, surClic: pointer, zoomMax: 30 });
    cadre.append(carte.element, el("p", { className: "aide" }, "Plan : © OpenStreetMap. Numéros de maison : BeST Address, SPF BOSA."));
    choisir(ZONES.find((z) => lesPlaces(z).length && !finie(z)) ?? zone);
  }
  return { afficher };
}
