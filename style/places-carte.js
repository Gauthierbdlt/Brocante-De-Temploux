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
/** La rue d'une zone comme une règle : « a(s) » est le point à s mètres du début, « trouver(p) » les mètres du point le plus proche. */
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
      const { c, t } = mieux, croix = (c.b[0] - c.a[0]) * (p[1] - c.a[1]) - (c.b[1] - c.a[1]) * (p[0] - c.a[0]);
      return { s: c.debut + t * c.l, cote: croix < 0 ? -1 : 1 };
    },
  };
}

/** Les places à pointer : la première, une toutes les 50, la dernière, et les bouts de l'autre côté s'ils sont plus loin. */
export function aPointer(places) {
  const rangees = [...places].sort(parNumero), cotes = ["impair", "pair"].map((c) => rangees.filter((p) => coteDe(p.numero) === c)).filter((l) => l.length);
  if (!cotes.length) return [];
  const choisies = [], garder = (p) => { if (p && !choisies.includes(p)) choisies.push(p); };
  const debuts = cotes.map((l) => l[0]).sort(parNumero), fins = cotes.map((l) => l.at(-1)).sort(parNumero), [premier, dernier] = [nombre(debuts[0].numero), nombre(fins.at(-1).numero)];
  garder(debuts[0]);
  if (debuts[1] && nombre(debuts[1].numero) - premier > 6) garder(debuts[1]);
  for (let n = 50; n < dernier - 12; n += 50) garder(rangees.find((p) => nombre(p.numero) >= n));
  if (fins[1] && dernier - nombre(fins[0].numero) > 6) garder(fins[0]);
  garder(fins.at(-1));
  return choisies.sort(parNumero);
}

/** L'adresse d'un point : la maison la plus proche dans la rue où il se trouve, de préférence du même côté. */
function adresseDe(milieu, point, fond, maisons) {
  let rue = "", loin = Infinity;
  for (const r of fond.rues) if (r.nom) for (const points of lirePoints(r.trace)) for (let i = 1; i < points.length; i++) {
    const { d } = surSegment(milieu, points[i - 1], points[i]);
    if (d < loin) { loin = d; rue = r.nom; }
  }
  const enFace = (m) => (m[1] - milieu[0]) * (point[0] - milieu[0]) + (m[2] - milieu[1]) * (point[1] - milieu[1]) < 0;
  const [mieux] = (maisons[rue] ?? []).map((m) => ({ n: m[0], d: ecart(point, [m[1], m[2]]) + (enFace(m) ? 10 : 0) })).filter((m) => m.d < MAISON_LOIN).sort((a, b) => a.d - b.d);
  return mieux ? `${rue} ${mieux.n}` : rue;
}

/**
 * Place toute une zone. « reperes » : { A001: [x, y] }, les places pointées. « pair » : 1 ou -1, le côté pair de la rue (trouver().cote).
 * Un repère sert à son côté, et aussi à l'autre côté s'il n'a rien de pointé tout près.
 * Répond { positions: [{ id, numero, cote, x, y, angle, largeur, adresse }], soucis: ["…"] }.
 */
export function placer({ places, trace, reperes, pair, fond, maisons }) {
  const rue = mesurerRue(trace), rangees = [...places].sort(parNumero), soucis = new Set(), positions = [];
  const poses = Object.entries(reperes).filter(([n]) => rangees.some((p) => p.numero === n)).map(([numero, p]) => ({ numero, n: nombre(numero), cote: coteDe(numero), s: rue.trouver(p).s })).sort((a, b) => parNumero(a, b));
  if (poses.length < 2 || !pair) return { positions, soucis: [] };
  const sens = Math.sign(poses.at(-1).s - poses[0].s) || 1;
  for (let i = 1; i < poses.length; i++) if ((poses[i].s - poses[i - 1].s) * sens < -8) soucis.add(`${poses[i].numero} est pointée avant ${poses[i - 1].numero} dans la rue. Vérifiez ces deux points.`);
  for (const cote of ["impair", "pair"]) {
    const siennes = rangees.filter((p) => coteDe(p.numero) === cote);
    if (!siennes.length) continue;
    let somme = 0;
    const milieux = siennes.map((p) => { const m = somme + (p.longueur || 0) / 2; somme += p.longueur || 0; return m; });
    const sesPoses = poses.filter((r) => r.cote === cote), attaches = new Map();
    for (const r of poses) {
      if (r.cote !== cote && sesPoses.some((x) => Math.abs(x.n - r.n) < 20)) continue;
      // En face : la place dont le numéro est le plus proche. Aux bouts, le repère de l'autre côté ne compte que s'il y a vraiment une place en face.
      let rang = siennes.findIndex((p) => p.numero === r.numero);
      if (rang < 0) { rang = siennes.reduce((m, p, i) => Math.abs(nombre(p.numero) - r.n) < Math.abs(nombre(siennes[m].numero) - r.n) ? i : m, 0); if (Math.abs(nombre(siennes[rang].numero) - r.n) > 6) continue; }
      if (!attaches.has(rang)) attaches.set(rang, { rang, c: milieux[rang], s: r.s, numero: siennes[rang].numero });
    }
    const A = [...attaches.values()].sort((a, b) => a.rang - b.rang);
    if (!A.length) { soucis.add(`Pointez une place du côté ${cote}.`); continue; }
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
      const { x, y, u } = rue.a(Math.max(0, Math.min(rue.longueur, s))), d = (cote === "pair" ? pair : -pair) * BORD, point = [x - u[1] * d, y + u[0] * d];
      positions.push({ id: p.id, numero: p.numero, cote, x: point[0], y: point[1], angle: Math.atan2(u[1], u[0]) * 180 / Math.PI, largeur: (p.longueur || 0) * Math.min(1, serre), adresse: adresseDe([x, y], point, fond, maisons) });
    });
  }
  return { positions, soucis: [...soucis] };
}
/** Un chapiteau n'est pas dans une rue : un seul point pour toutes ses places. */
export function placerEnsemble({ places, point, nom, fond, maisons }) {
  const rue = adresseDe(point, point, fond, {});
  return { positions: places.map((p) => ({ id: p.id, numero: p.numero, cote: p.cote, x: point[0], y: point[1], adresse: `${rue}, ${nom.toLowerCase()}` })), soucis: [] };
}
