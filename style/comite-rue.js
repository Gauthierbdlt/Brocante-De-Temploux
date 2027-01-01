// Page comite.html : la position réelle des places et des maisons le long d'une rue, d'après les points posés dans « Adresses sur la carte ».
// Le calcul est dans places-carte.js. Ici : les fichiers du plan, le calcul gardé en mémoire, et la rue coupée en tranches pour la dessiner.
import { mesurerRue, placer, placerEnsemble, rueDe } from "./places-carte.js";
import { parNumero } from "./comite-outils.js";

const TRANCHE = 10, LOIN = 70; // en mètres : une ligne du dessin, et jusqu'où une maison est « au bord » de la rue
export const estRue = (zone) => zone.length === 1, ENSEMBLE = "tout"; // « tout » : le point unique d'un chapiteau

export function ouvrirPositions(c) {
  let demande = null, fichiers = null;
  const gardes = {}, dessins = {};
  const lire = async (nom) => { const r = await fetch(new URL(`${nom}.json`, import.meta.url)); if (!r.ok) throw new Error(nom); return await r.json(); };
  const lesPlaces = (z) => c.donnees.emplacements.filter((p) => p.circuit === z);
  const pointee = (z) => { c.carte ??= {}; return c.carte[z] ??= { pair: null, reperes: {} }; };
  const cle = (z) => `${c.version} ${JSON.stringify(pointee(z))}`;
  const cotePair = (z) => { const { pair } = pointee(z); return pair && mesurerRue(fichiers.fond.circuits[z].trace).trouver(pair).cote; };
  function refaire(z) {
    const p = pointee(z), places = lesPlaces(z), { fond, maisons } = fichiers;
    if (!estRue(z)) return p.reperes[ENSEMBLE] ? placerEnsemble({ places, point: p.reperes[ENSEMBLE], nom: z, fond, maisons }) : { positions: [], soucis: [] };
    return placer({ places, trace: fond.circuits[z].trace, reperes: p.reperes, pair: cotePair(z), fond, maisons });
  }
  /** Le dernier calcul d'une zone sert tant que ses points et les places ne changent pas. */
  function calculer(z) {
    if (gardes[z]?.cle !== cle(z)) gardes[z] = { cle: cle(z), calcul: refaire(z) };
    return gardes[z].calcul;
  }
  function couper(z) {
    const { positions } = calculer(z), { fond, maisons } = fichiers;
    if (!positions.length || positions.length < lesPlaces(z).length) return null; // un côté sans points : pas de dessin à moitié vrai
    const rue = mesurerRue(fond.circuits[z].trace), pair = cotePair(z), un = positions.filter((p) => p.cote === positions[0].cote).sort(parNumero);
    // Le petit numéro en haut, comme dans la liste.
    const sens = Math.sign(un.at(-1).s - un[0].s) || 1, debut = Math.min(...positions.map((p) => p.s * sens)), fin = Math.max(...positions.map((p) => p.s * sens));
    const rang = (s) => Math.floor((s * sens - debut) / TRANCHE), rues = new Map(), nommer = (s) => rueDe([rue.a(s).x, rue.a(s).y], fond);
    for (const p of positions) if (!rues.has(rang(p.s))) rues.set(rang(p.s), nommer(p.s));
    const bord = [];
    for (const [nom, liste] of Object.entries(maisons)) for (const [numero, x, y] of liste) {
      const { s, cote, d } = rue.trouver([x, y]);
      // Une maison du coin appartient à l'autre rue : elle n'est dessinée que devant la sienne.
      if (d < LOIN && s * sens > debut - TRANCHE && s * sens < fin + TRANCHE && nommer(s) === nom) bord.push({ numero, nom, s: s * sens, rang: Math.max(0, Math.min(rang(fin * sens), rang(s))), cote: cote === pair ? "pair" : "impair" });
    }
    return { rangs: new Map(positions.map((p) => [p.id, rang(p.s)])), ordre: new Map(positions.map((p) => [p.id, p.s * sens])), rues, maisons: bord.sort((a, b) => a.s - b.s) };
  }
  return {
    lesPlaces, pointee, calculer,
    get fond() { return fichiers?.fond; }, get maisons() { return fichiers?.maisons; },
    async charger() {
      demande ??= Promise.all([lire("plan_fond"), lire("maisons")]).then(([fond, maisons]) => { fichiers = { fond, maisons }; }).catch((e) => { demande = null; throw e; });
      await demande;
    },
    /** Tous les points utiles sont posés ? « vrai » aussi tant que les fichiers ne sont pas là, pour ne rien annoncer de faux. */
    pret(z) { return Boolean(pointee(z).pair) && (!fichiers || Boolean(this.dessin(z))); },
    /** La rue dessinée, ou « null » tant qu'il manque des points. La première demande ouvre les fichiers, puis redessine la page. */
    dessin(z) {
      if (!estRue(z) || !pointee(z).pair) return null;
      if (!fichiers) { if (!demande) this.charger().then(() => c.afficher(), () => { demande = Promise.resolve(); }); return null; }
      if (dessins[z]?.cle !== cle(z)) dessins[z] = { cle: cle(z), dessin: couper(z) };
      return dessins[z].dessin;
    },
  };
}
