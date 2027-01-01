// Où se trouve chaque place : quelques places pointées sur la carte, les autres calculées avec leur largeur. Rien ici ne touche à la page.
// Les mesures sont en mètres autour de « origine » (reglages/plan_fond.json). Les numéros de maison viennent de reglages/maisons.json.
import { parNumero } from "./comite-outils.js";
import { coteDe } from "./tableaux.js";

const MAISON_LOIN = 70; // au-delà, l'adresse donne seulement la rue
const BORD = 5; // une place est à cinq mètres du milieu de la rue
const lirePoints = (trace) => trace.split("M").filter(Boolean).map((m) => m.split("L").map((p) => p.trim().split(/[ ,]+/).map(Number)));
const ecart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const nombre = (numero) => Number(/\d+/.exec(numero)?.[0] ?? 0);

/** Le point d'un segment le plus proche de p : { t, d }, t de 0 à 1. */
function surSegment(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return { t, d: ecart(p, [a[0] + t * dx, a[1] + t * dy]) };
}
/** La rue d'une zone comme une règle : « a(s) » est le point à s mètres du début, « trouver(p) » les mètres du point le plus proche, « d » sa distance. */
export function mesurerRue(trace) {
  const cotes = [];
  let longueur = 0;
  for (const points of lirePoints(trace)) for (let i = 1; i < points.length; i++) {
    const l = ecart(points[i - 1], points[i]);
    if (l) cotes.push({ a: points[i - 1], b: points[i], debut: longueur, l });
    longueur += l;
  }
  return {
    longueur,
    a(s) {
      const c = cotes.find((x) => s <= x.debut + x.l) ?? cotes.at(-1), t = Math.max(0, Math.min(1, (s - c.debut) / c.l)), u = [(c.b[0] - c.a[0]) / c.l, (c.b[1] - c.a[1]) / c.l];
      return { x: c.a[0] + u[0] * t * c.l, y: c.a[1] + u[1] * t * c.l, u };
    },
    /** « cote » : 1 à droite de la rue dans le sens du dessin, -1 à gauche. */
    trouver(p) {
      let mieux = null;
      for (const c of cotes) { const r = surSegment(p, c.a, c.b); if (!mieux || r.d < mieux.d) mieux = { ...r, c }; }
      const { c, t, d } = mieux, croix = (c.b[0] - c.a[0]) * (p[1] - c.a[1]) - (c.b[1] - c.a[1]) * (p[0] - c.a[0]);
      return { s: c.debut + t * c.l, cote: croix < 0 ? -1 : 1, d };
    },
  };
}

/**
 * Les places à pointer : de chaque côté, la première, une toutes les 50, la dernière. Les deux côtés sont séparés, leurs numéros ne sont pas face à face.
 * « deja » : les numéros déjà pointés. Un point proche remplace celui qu'on aurait demandé.
 */
export function aPointer(places, deja = []) {
  const rangees = [...places].sort(parNumero), choisies = [];
  for (const cote of ["impair", "pair"]) {
    const siennes = rangees.filter((p) => coteDe(p.numero) === cote), sesPoints = siennes.filter((p) => deja.includes(p.numero));
    if (!siennes.length) continue;
    const premiere = siennes[0], derniere = siennes.at(-1), siens = [premiere];
    for (let n = 50; n < nombre(derniere.numero) - 12; n += 50) {
      const p = siennes.find((x) => nombre(x.numero) >= n);
      if (nombre(p.numero) - nombre(premiere.numero) > 12 && !sesPoints.some((x) => Math.abs(nombre(x.numero) - nombre(p.numero)) <= 12 && x !== derniere)) siens.push(p);
    }
    siens.push(derniere);
    choisies.push(...siens);
  }
  return [...new Set(choisies)].sort(parNumero);
}

/** Le nom de la rue la plus proche d'un point. */
export function rueDe(milieu, fond) {
  let rue = "", loin = Infinity;
  for (const r of fond.rues) if (r.nom) for (const points of lirePoints(r.trace)) for (let i = 1; i < points.length; i++) {
    const { d } = surSegment(milieu, points[i - 1], points[i]);
    if (d < loin) { loin = d; rue = r.nom; }
  }
  return rue;
}
/** L'adresse d'un point : la maison la plus proche dans la rue où il se trouve, de préférence du même côté. */
function adresseDe(milieu, point, fond, maisons) {
  const rue = rueDe(milieu, fond);
  const enFace = (m) => (m[1] - milieu[0]) * (point[0] - milieu[0]) + (m[2] - milieu[1]) * (point[1] - milieu[1]) < 0;
  const [mieux] = (maisons[rue] ?? []).map((m) => ({ n: m[0], d: ecart(point, [m[1], m[2]]) + (enFace(m) ? 10 : 0) })).filter((m) => m.d < MAISON_LOIN).sort((a, b) => a.d - b.d);
  return mieux ? `${rue} ${mieux.n}` : rue;
}

/**
 * Place toute une zone. « reperes » : { A001: [x, y] }, les places pointées. « pair » : 1 ou -1, le côté pair de la rue (trouver().cote).
 * Chaque côté se calcule seul, avec ses propres repères et ses propres largeurs : il lui en faut deux.
 * Répond { positions: [{ id, numero, cote, s, x, y, angle, largeur, adresse }], soucis: ["…"] }.
 */
export function placer({ places, trace, reperes, pair, fond, maisons }) {
  const rue = mesurerRue(trace), rangees = [...places].sort(parNumero), soucis = new Set(), positions = [];
  const poses = Object.entries(reperes).filter(([n]) => rangees.some((p) => p.numero === n)).map(([numero, p]) => ({ numero, n: nombre(numero), cote: coteDe(numero), s: rue.trouver(p).s })).sort((a, b) => parNumero(a, b));
  if (!poses.length || !pair) return { positions, soucis: [] };
  for (const cote of ["impair", "pair"]) {
    const siennes = rangees.filter((p) => coteDe(p.numero) === cote);
    if (!siennes.length) continue;
    let somme = 0;
    const milieux = siennes.map((p) => { const m = somme + (p.longueur || 0) / 2; somme += p.longueur || 0; return m; });
    const A = poses.filter((r) => r.cote === cote).map((r) => { const rang = siennes.findIndex((p) => p.numero === r.numero); return { rang, c: milieux[rang], s: r.s, numero: r.numero }; }).sort((a, b) => a.rang - b.rang);
    if (A.length < Math.min(2, siennes.length)) { soucis.add(A.length ? `Côté ${cote} : pointez encore une place, il en faut deux pour calculer les autres.` : `Côté ${cote} : pointez la première et la dernière place.`); continue; }
    const sens = Math.sign(A.at(-1).s - A[0].s) || 1;
    for (let i = 1; i < A.length; i++) if ((A[i].s - A[i - 1].s) * sens < -8) soucis.add(`${A[i].numero} est pointée avant ${A[i - 1].numero} dans la rue. Vérifiez ces deux points.`);
    for (let i = 1; i < A.length; i++) {
      const places = A[i].c - A[i - 1].c, metres = Math.abs(A[i].s - A[i - 1].s);
      if (places > 15 && (places > metres * 1.25 || places < metres * 0.5)) soucis.add(`De ${A[i - 1].numero} à ${A[i].numero} : les places font ${Math.round(places)} m et la rue ${Math.round(metres)} m. Un point est peut-être mal mis.`);
    }
    siennes.forEach((p, i) => {
      const m = milieux[i], k = A.findIndex((a) => a.rang >= i);
      let s, serre = 1;
      if (k === 0) s = A[0].s - sens * (A[0].c - m);
      else if (k < 0) s = A.at(-1).s + sens * (m - A.at(-1).c);
      else { const [a, b] = [A[k - 1], A[k]]; serre = b.c === a.c ? 1 : Math.abs(b.s - a.s) / (b.c - a.c); s = b.c === a.c ? b.s : a.s + (b.s - a.s) * (m - a.c) / (b.c - a.c); }
      s = Math.max(0, Math.min(rue.longueur, s));
      const { x, y, u } = rue.a(s), d = (cote === "pair" ? pair : -pair) * BORD, point = [x - u[1] * d, y + u[0] * d];
      positions.push({ id: p.id, numero: p.numero, cote, s, x: point[0], y: point[1], angle: Math.atan2(u[1], u[0]) * 180 / Math.PI, largeur: (p.longueur || 0) * Math.min(1, serre), adresse: adresseDe([x, y], point, fond, maisons) });
    });
  }
  return { positions, soucis: [...soucis] };
}
/** Un chapiteau n'est pas dans une rue : un seul point pour toutes ses places. */
export function placerEnsemble({ places, point, nom, fond, maisons }) {
  const rue = adresseDe(point, point, fond, {});
  return { positions: places.map((p) => ({ id: p.id, numero: p.numero, cote: p.cote, x: point[0], y: point[1], adresse: `${rue}, ${nom.toLowerCase()}` })), soucis: [] };
}
