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
    autre.value = ""; actif = p.numero; dessiner(); cadre.scrollIntoView({ block: "nearest" });
  } }, autre, el("button", { type: "submit", className: "bouton petit clair" }, "Pointer"));
  autre.addEventListener("input", () => autre.setCustomValidity(""));
  page.append(el("div", { className: "comite-barre" }, el("h2", {}, "Adresses sur la carte"), el("p", { className: "boutons" }, bouton("Revenir au plan des places", () => c.aller("emplacements"), "clair"))),
    el("p", { className: "comite-intro" }, "Pointez une place sur cinquante, de chaque côté de la rue. Chaque côté se calcule seul : la page place les autres avec leur largeur, et trouve la maison la plus proche."),
    choixZone, consigne, el("div", { className: "carte-places" }, el("div", { className: "carte-panneau" }, points, ajouter, soucis, etat), cadre), resultat);

  const lesPlaces = (z = zone) => c.donnees.emplacements.filter((p) => p.circuit === z);
  const pointee = (z = zone) => { c.carte ??= {}; return c.carte[z] ??= { pair: null, reperes: {} }; };
  /** Les places à pointer, et celles que le comité a ajoutées. */
  function demandees(z = zone) {
    if (!estRue(z)) return [];
    const liste = aPointer(lesPlaces(z), Object.keys(pointee(z).reperes)).map((p) => p.numero);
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
  function refaire(z) {
    const p = pointee(z), places = lesPlaces(z);
    if (!estRue(z)) return p.reperes[ENSEMBLE] ? placerEnsemble({ places, point: p.reperes[ENSEMBLE], nom: z, fond, maisons }) : { positions: [], soucis: [] };
    const trace = fond.circuits[z].trace;
    return placer({ places, trace, reperes: p.reperes, pair: p.pair && mesurerRue(trace).trouver(p.pair).cote, fond, maisons });
  }
  const gardes = {}; // le dernier calcul de chaque zone, tant que ses points et les places ne changent pas
  function calculer(z = zone) {
    const cle = `${c.version} ${JSON.stringify(pointee(z))}`;
    if (gardes[z]?.cle !== cle) gardes[z] = { cle, calcul: refaire(z) };
    return gardes[z].calcul;
  }
  /** Une adresse écrite par cette page : elle a le lien que seule cette page écrit. Les autres ne changent jamais sans la case « Remplacer ». */
  const ecriteIci = (p) => Boolean(p.adresse) && /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=-?\d+\.\d+,-?\d+\.\d+$/.test(p.carte ?? "");
  const differe = (p, q) => p.adresse !== q.adresse || p.carte !== lienCarte(q);
  /** Les places dont l'adresse vient d'un calcul périmé : « pretes » à réécrire, ou « sans » nouvelle position, parce qu'il manque des points. */
  function perimees(z) {
    const par = new Map(calculer(z).positions.map((q) => [q.id, q])), ici = lesPlaces(z).filter(ecriteIci);
    return { pretes: ici.filter((p) => par.has(p.id) && differe(p, par.get(p.id))).length, sans: ici.filter((p) => !par.has(p.id)) };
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
    const point = (nom, [x, y], texte) => { const g = svg("g", { class: `pointe cote-${nom === COTE ? COTE : coteDe(nom)}${actif === nom ? " choisie" : ""}`, transform: `translate(${x} ${y})` }); g.append(svg("circle", {}), svg("text", { dy: "-.9em" }, texte)); calque.push(g); };
    if (p.pair) point(COTE, p.pair, "pair");
    for (const [n, xy] of Object.entries(p.reperes)) point(n, xy, n === ENSEMBLE ? zone : n);
    carte.dessiner({ traces: estRue(zone) ? [{ id: zone, d: fond.circuits[zone].trace, couleur: 2 }] : [], calque, pose: Boolean(actif) });
  }
  function dessinerResultat({ positions }) {
    const trouvees = new Map(c.donnees.emplacements.map((p) => [p.id, p]));
    const lignes = positions.map((q) => ({ q, p: trouvees.get(q.id), lien: lienCarte(q) })).filter((l) => l.p).sort((a, b) => parNumero(a.p, b.p));
    const nouvelles = lignes.filter((l) => !l.p.adresse), corrigees = lignes.filter((l) => ecriteIci(l.p) && differe(l.p, l.q)), changees = lignes.filter((l) => l.p.adresse && !ecriteIci(l.p) && differe(l.p, l.q)), aEcrire = [...nouvelles, ...corrigees, ...(remplacer ? changees : [])];
    if (!positions.length) return resultat.replaceChildren();
    const coche = el("input", { type: "checkbox", checked: remplacer, onchange: (e) => { remplacer = e.target.checked; dessiner(); } });
    const ecrire = bouton(aEcrire.length ? `Écrire ${pluriel(aEcrire.length, "adresse")} dans Baserow` : "Rien à écrire", (b) => c.agir(b, async () => {
      for (let i = 0; i < aEcrire.length; i += PAR_ENVOI) c.noter(await c.serveur.ecrireAdresses(aEcrire.slice(i, i + PAR_ENVOI).map(({ q, p, lien }) => ({ id: p.id, adresse: q.adresse, carte: lien, avant: p.adresse }))));
      remplacer = false;
    }, `${pluriel(aEcrire.length, "adresse écrite", "adresses écrites")}.`), "");
    ecrire.disabled = !aEcrire.length;
    const montrees = lignes.map((l) => el("tr", { className: changees.includes(l) && !remplacer ? "gardee" : "" }, el("td", {}, l.p.numero), el("td", {}, l.p.adresse || "Vide"), el("td", {}, l.q.adresse), el("td", {}, el("a", { href: l.lien, target: "_blank", rel: "noopener" }, "Voir"))));
    const table = tableau(["Place", "Dans Baserow", "Calculée", "Google Maps"], []);
    table.tBodies[0].append(...montrees);
    resultat.replaceChildren(...[
      el("h3", {}, `${titreCircuit(zone)} : ${pluriel(lignes.length, "place placée", "places placées")}`),
      el("p", {}, `${pluriel(nouvelles.length, "place")} sans adresse${corrigees.length ? `, ${corrigees.length} à corriger, écrites par cette page avec un calcul d'avant` : ""}${changees.length ? `, ${changees.length} avec une adresse écrite à la main` : ""}. Rien ne change dans Baserow avant votre clic.`),
      changees.length && el("label", { className: "comite-radio" }, coche, el("span", {}, `Remplacer aussi ${pluriel(changees.length, "adresse écrite à la main", "adresses écrites à la main")}`)),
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
      const b = el("button", { type: "button", className: faite(e) ? "posee" : "", onclick: () => { actif = e; dessiner(); cadre.scrollIntoView({ block: "nearest" }); } }, nomEtape(e), el("small", {}, faite(e) ? "posé" : "à poser"));
      b.setAttribute("aria-pressed", String(e === actif));
      const ajoutee = estRue(zone) && e !== COTE && faite(e) && !aPointer(lesPlaces()).some((p) => p.numero === e);
      return ajoutee ? el("span", {}, b, el("button", { type: "button", className: "lien-efface", onclick: () => { delete pointee().reperes[e]; avancer(); garder(); dessiner(); } }, `Retirer ${e}`)) : b;
    }));
    ajouter.hidden = !estRue(zone);
    const etats = ZONES.map((z) => ({ z, ...perimees(z) })), aRefaire = etats.filter((e) => e.pretes || e.sans.length).map((e) => e.z), { sans } = etats.find((e) => e.z === zone);
    soucis.replaceChildren(...[...calcul.soucis, sans.length && `${pluriel(sans.length, "adresse")} de cette zone ${sans.length > 1 ? "viennent" : "vient"} d'un calcul d'avant. Posez les points qui manquent pour ${sans.length > 1 ? "les" : "la"} corriger.`, aRefaire.length && `Adresses à corriger dans Baserow, zone par zone : ${aRefaire.join(", ")}.`].filter(Boolean).map((t) => el("li", {}, t)));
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
