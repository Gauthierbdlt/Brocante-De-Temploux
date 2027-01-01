// Le plan du village où l'on pose des points et dessine des rues. Les mesures sont en mètres autour de plan_fond.json « origine ».
const NS = "http://www.w3.org/2000/svg";
const svg = (balise, attributs = {}, ...contenu) => {
  const e = document.createElementNS(NS, balise);
  for (const [nom, v] of Object.entries(attributs)) if (v != null && v !== false) e.setAttribute(nom, v);
  e.append(...contenu);
  return e;
};
const ICONES = ["couverts", "bus", "tente", "eglise", "entree"];

export const versCarte = ([latitude, longitude], o) => [(longitude - o.longitude) * o.mx, (o.latitude - latitude) * o.my];
export const versTerre = ([x, y], o, decimales = 5) => [Number((o.latitude - y / o.my).toFixed(decimales)), Number((o.longitude + x / o.mx).toFixed(decimales))];
export const enTrace = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${Math.round(x)} ${Math.round(y)}`).join("");
/** La longueur d'une ligne, et le point à mi-chemin pour la lettre. */
export function mesurer(points) {
  const cotes = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const longueur = cotes.reduce((a, b) => a + b, 0);
  let reste = longueur / 2, i = 0;
  while (i < cotes.length - 1 && reste > cotes[i]) reste -= cotes[i++];
  const t = cotes[i] ? reste / cotes[i] : 0;
  return { longueur: Math.round(longueur / 10) * 10, milieu: [0, 1].map((k) => points[i][k] + (points[i + 1][k] - points[i][k]) * t) };
}

/**
 * surChoix(id), surDepot(id, [x, y]) quand un repère est déplacé, surClic([x, y]) sur le fond.
 * dessiner({ traces: [{ id, d, couleur }], reperes: [{ id, x, y, genre, signe, lettre, couleur, nom }], choisi, ligne: [[x, y]] })
 * « calque » : des éléments SVG déjà prêts, au-dessus du plan. « zoomMax » : combien de fois on peut agrandir.
 */
export function ouvrirCarte({ fond, surChoix, surDepot, surClic, zoomMax = 10 }) {
  const [x0, y0, l0, h0] = fond.cadre;
  let vue = [...fond.cadre], etat = { traces: [], reperes: [] };
  const mobile = svg("g");
  const dessin = svg("svg", { viewBox: vue.join(" "), role: "application", tabindex: 0, "aria-label": "Plan du village" },
    svg("path", { class: "batiments", d: fond.batiments }),
    ...["chemin", "rue", "grande"].flatMap((g) => fond.rues.filter((r) => r.genre === g).map((r) => svg("path", { class: g, d: r.trace }))), mobile);
  const noms = svg("g", { class: "noms" }, ...fond.noms.map((r) => svg("text", { x: r.x, y: r.y, transform: `rotate(${r.angle} ${r.x} ${r.y})` }, r.nom)));

  const repere = (r) => {
    const g = svg("g", { class: `repere ${r.lettre ? `lettre teinte-${r.couleur}` : `lieu ${r.genre}`}${etat.choisi === r.id ? " choisi" : ""}`, transform: `translate(${r.x} ${r.y})`, "data-id": r.id }, svg("title", {}, r.nom));
    if (r.lettre) g.append(svg("rect", { x: -32, y: -32, width: 64, height: 64, rx: 12 }), svg("text", { dy: ".36em" }, r.lettre));
    else g.append(svg("circle", { r: 25 }), ICONES.includes(r.signe) ? svg("use", { href: `#i-${r.signe}`, x: -16, y: -16, width: 32, height: 32 }) : svg("text", { dy: ".36em" }, r.signe));
    return g;
  };
  function dessiner(nouveau) {
    etat = { ...etat, ...nouveau };
    mobile.replaceChildren(
      ...etat.traces.map((t) => svg("path", { class: `trace teinte-${t.couleur}${etat.choisi === t.id ? " choisi" : ""}`, d: t.d, "data-id": t.id })), noms,
      ...etat.reperes.map(repere), ...(etat.calque ?? []));
    if (etat.ligne) mobile.append(svg("path", { class: "ligne", d: enTrace(etat.ligne) }), ...etat.ligne.map(([x, y]) => svg("circle", { class: "coin", cx: x, cy: y, r: 11 })));
    dessin.classList.toggle("pose", Boolean(etat.ligne || etat.pose));
  }

  // ---------- Zoom et déplacement ----------
  // « --m » : les mètres d'un pixel, pour qu'un texte garde la même taille à l'écran.
  const cadrer = () => { dessin.setAttribute("viewBox", vue.join(" ")); dessin.style.setProperty("--m", `${vue[2] / (dessin.clientWidth || 800)}px`); };
  const point = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(dessin.getScreenCTM().inverse()); return [p.x, p.y]; };
  function zoomer(facteur, [cx, cy] = [vue[0] + vue[2] / 2, vue[1] + vue[3] / 2]) {
    const l = Math.min(l0, Math.max(l0 / zoomMax, vue[2] / facteur)), k = l / vue[2];
    vue = borner([cx - (cx - vue[0]) * k, cy - (cy - vue[1]) * k, l, vue[3] * k]);
    cadrer();
  }
  const borner = ([x, y, l, h]) => [Math.min(x0 + l0 - l, Math.max(x0, x)), Math.min(y0 + h0 - h, Math.max(y0, y)), l, h];
  dessin.addEventListener("wheel", (e) => { e.preventDefault(); zoomer(e.deltaY < 0 ? 1.2 : 1 / 1.2, point(e)); }, { passive: false });

  const doigts = new Map();
  let geste = null;
  dessin.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    doigts.set(e.pointerId, [e.clientX, e.clientY]);
    dessin.setPointerCapture(e.pointerId);
    const cible = e.target.closest("[data-id]");
    geste = doigts.size > 1 ? { pince: true } : { id: cible?.dataset.id, repere: cible?.classList.contains("repere") ? cible : null, x: e.clientX, y: e.clientY, depart: point(e), vue: [...vue], bouge: false };
  });
  dessin.addEventListener("pointermove", (e) => {
    if (!doigts.has(e.pointerId) || !geste) return;
    if (geste.pince) {
      const ecart = () => { const [a, b] = [...doigts.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
      const avant = ecart();
      doigts.set(e.pointerId, [e.clientX, e.clientY]);
      if (avant && ecart()) zoomer(ecart() / avant);
      return;
    }
    if (!geste.bouge && Math.hypot(e.clientX - geste.x, e.clientY - geste.y) < 5) return;
    geste.bouge = true;
    if (geste.repere && surDepot && !etat.ligne) {
      const [x, y] = point(e);
      geste.repere.setAttribute("transform", `translate(${x} ${y})`);
    } else {
      const metres = vue[2] / dessin.getBoundingClientRect().width;
      vue = borner([geste.vue[0] - (e.clientX - geste.x) * metres, geste.vue[1] - (e.clientY - geste.y) * metres, vue[2], vue[3]]);
      cadrer();
    }
  });
  const lacher = (e) => {
    if (!doigts.delete(e.pointerId) || !geste) return;
    const g = geste;
    if (g.pince) { if (!doigts.size) geste = null; return; }
    geste = null;
    if (e.type === "pointercancel") return dessiner({});
    if (g.bouge) { if (g.repere && surDepot && !etat.ligne) surDepot(g.id, point(e)); return; }
    if (etat.ligne || etat.pose) surClic?.(point(e));
    else if (g.id) surChoix?.(g.id);
  };
  dessin.addEventListener("pointerup", lacher);
  dessin.addEventListener("pointercancel", lacher);
  // Au clavier : les flèches déplacent le repère choisi de 5 mètres.
  dessin.addEventListener("keydown", (e) => {
    const pas = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    const r = etat.reperes.find((x) => x.id === etat.choisi);
    if (!pas || !r || !surDepot) return;
    e.preventDefault();
    surDepot(r.id, [r.x + pas[0], r.y + pas[1]]);
  });

  const bouton = (texte, nom, facteur) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "rond", textContent: texte });
    b.setAttribute("aria-label", nom);
    b.addEventListener("click", () => zoomer(facteur));
    return b;
  };
  const outils = Object.assign(document.createElement("div"), { className: "plan-outils" });
  outils.append(bouton("+", "Agrandir le plan", 1.5), bouton("−", "Réduire le plan", 1 / 1.5));
  const element = Object.assign(document.createElement("div"), { className: "plan admin-carte" });
  element.append(dessin, outils);
  /** Montre ce rectangle en entier, avec une marge. */
  function montrer([x, y, l, h], marge = 80) {
    const large = Math.min(l0, Math.max(l0 / zoomMax, l + marge, (h + marge) * l0 / h0)), haut = large * h0 / l0;
    vue = borner([x + l / 2 - large / 2, y + h / 2 - haut / 2, large, haut]);
    cadrer();
  }
  return { element, dessiner, montrer };
}
