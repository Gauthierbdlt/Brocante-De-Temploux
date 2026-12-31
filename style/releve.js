// Lit le relevé CSV d'une banque et cherche à qui revient chaque paiement. Tout se passe dans le navigateur : les dépenses n'en sortent pas.
// Les colonnes se trouvent d'après leur titre, en français, en néerlandais ou en anglais (Belfius, BNP Paribas Fortis, ING, KBC et d'autres).
import { communication } from "./paiement.js";

const simple = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const arrondir = (n) => Math.round(n * 100) / 100;

/** Les banques n'écrivent pas toutes leurs fichiers dans le même alphabet. */
export function decoder(tampon) {
  const o = new Uint8Array(tampon);
  if (o[0] === 0xff && o[1] === 0xfe) return new TextDecoder("utf-16le").decode(o);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(o); } catch { return new TextDecoder("windows-1252").decode(o); }
}
/** Un CSV en lignes et en cases. Une case entre guillemets peut contenir le séparateur ou un retour à la ligne. */
function decouper(texte, separateur) {
  const lignes = [];
  let ligne = [], mot = "", cite = false;
  for (let i = 0; i < texte.length; i++) {
    const l = texte[i];
    if (cite) { if (l !== '"') mot += l; else if (texte[i + 1] === '"') { mot += '"'; i++; } else cite = false; }
    else if (l === '"' && !mot.trim()) { cite = true; mot = ""; }
    else if (l === separateur) { ligne.push(mot.trim()); mot = ""; }
    else if (l === "\n") { ligne.push(mot.trim()); lignes.push(ligne); ligne = []; mot = ""; }
    else if (l !== "\r") mot += l;
  }
  if (mot || ligne.length) lignes.push([...ligne, mot.trim()]);
  return lignes.filter((l) => l.some(Boolean));
}
/** « 1.234,56 », « 1,234.56 », « + 38,00 EUR » → un nombre, ou null. */
export function lireMontant(t) {
  let n = String(t ?? "").replace(/eur|€|\s|'/gi, "").replace(/\u2212/g, "-");
  if (/-$/.test(n)) n = `-${n.slice(0, -1)}`;
  if (!/^[+-]?[\d.,]*\d[\d.,]*$/.test(n)) return null;
  const virgule = Math.max(n.lastIndexOf(","), n.lastIndexOf(".")), apres = n.length - virgule - 1;
  // Trois chiffres après le seul séparateur : ce sont des milliers.
  const entier = virgule < 0 || (apres === 3 && !(n.includes(",") && n.includes("."))) ? n.replace(/[.,]/g, "") : `${n.slice(0, virgule).replace(/[.,]/g, "")}.${n.slice(virgule + 1)}`;
  const v = Number(entier);
  return Number.isFinite(v) ? arrondir(v) : null;
}
/** « 28/12/2026 », « 28-12-26 », « 2026-12-28 » ou « 20261228 » → « 2026-12-28 », ou « ». */
export function lireDate(t) {
  const s = String(t ?? "").trim();
  const [, j, m, a] = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(s) ?? [], [, a2, m2, j2] = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?!\d)/.exec(s) ?? [];
  const d = j ? `${a.length === 2 ? `20${a}` : a}-${m.padStart(2, "0")}-${j.padStart(2, "0")}` : a2 ? `${a2}-${m2}-${j2}` : "";
  return d && new Date(`${d}T00:00:00Z`).toString() !== "Invalid Date" && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d) ? d : "";
}

const premier = (titres, ...regles) => { for (const r of regles) { const i = titres.findIndex((t) => r.test(t)); if (i >= 0) return i; } return -1; };
/** Quelle colonne contient quoi, d'après les titres. -1 : pas trouvée. */
function colonnes(titres) {
  const t = titres.map(simple);
  return {
    date: premier(t, /^date.*(comptab|exec|opera)|(boek|uitvoer|verricht).*datum|datum.*(boek|uitvoer)|booking date|execution date/, /^(date|datum)$/, /date|datum/),
    montant: premier(t, /^(montant|bedrag|amount)( eur)?$/, /^(montant|bedrag|amount)/), credit: premier(t, /^(credit|tegoed)/), debit: premier(t, /^(debit|debet)/),
    nom: premier(t, /(nom|naam|name).*(contrepartie|partie adverse|tegenpartij|counterparty)|(contrepartie|tegenpartij|counterparty).*(nom|naam|name)/, /^(contrepartie|tegenpartij|counterparty)$/),
    statut: premier(t, /^(statut|status)$/), devise: premier(t, /^(devise|munt|currency)/),
    textes: t.flatMap((x, i) => /communica|mededeling|message|bericht|libelle|detail|description|omschrijving|reference|remittance/.test(x) ? [i] : []),
  };
}
const utilisables = (c) => c.date >= 0 && (c.montant >= 0 || c.credit >= 0);

/** Les titres du fichier et ses lignes. Certaines banques écrivent quelques lignes avant les titres. */
export function ouvrirReleve(texte) {
  const propre = texte.replace(/^\ufeff/, "").replace(/^sep=.\r?\n/i, "");
  let meilleur = null;
  for (const s of [";", ",", "\t", "|"]) {
    const lignes = decouper(propre, s), rang = lignes.slice(0, 40).findIndex((l) => l.length > 2 && utilisables(colonnes(l)));
    if (rang >= 0) return { titres: lignes[rang], lignes: lignes.slice(rang + 1), colonnes: colonnes(lignes[rang]) };
    const large = lignes.findIndex((l) => l.length > 2);
    if (large >= 0 && (!meilleur || lignes[large].length > meilleur.titres.length)) meilleur = { titres: lignes[large], lignes: lignes.slice(large + 1), colonnes: null };
  }
  return meilleur; // sans colonnes reconnues : la page demande lesquelles prendre
}
/** L'argent reçu : { recu_le, montant, payeur, communication }. « depenses » et « refuses » disent combien de lignes sont laissées de côté. */
export function lireReleve({ lignes, colonnes: c }) {
  const recus = [];
  let depenses = 0, illisibles = 0;
  for (const l of lignes) {
    const recu = lireDate(l[c.date]), credit = c.credit >= 0 ? lireMontant(l[c.credit]) : null, debit = c.debit >= 0 ? lireMontant(l[c.debit]) : null;
    const montant = c.montant >= 0 ? lireMontant(l[c.montant]) : credit ? Math.abs(credit) : debit ? -Math.abs(debit) : null;
    if (!recu || montant === null) { illisibles++; continue; }
    if (montant <= 0) { depenses++; continue; }
    if ((c.statut >= 0 && /refus|geweig|reject|annul/i.test(l[c.statut] ?? "")) || (c.devise >= 0 && l[c.devise] && !/^eur$/i.test(l[c.devise]))) { illisibles++; continue; }
    // Un compte bancaire n'est pas un nom, et il ne sort pas du navigateur.
    const sansCompte = (t) => String(t ?? "").replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z]{4})?(?: ?\d{4}){2,6}(?: ?\d{1,3})?\b/g, " ").replace(/\s+/g, " ").trim();
    recus.push({ recu_le: recu, montant, payeur: (c.nom >= 0 ? sansCompte(l[c.nom]) : "").slice(0, 150), communication: [...new Set(c.textes.map((i) => sansCompte(l[i])).filter(Boolean))].join(" · ").slice(0, 500) });
  }
  return { recus, depenses, illisibles };
}

// ---------- À qui revient ce paiement ? ----------
const resteDe = (r) => arrondir((r.prix ?? 0) - (r.montant_paye || 0));
/** Prépare la recherche une seule fois pour toutes les lignes. « gens » : [{ r, nom, prenom, places }]. */
export function ouvrirRapprochement(gens) {
  const parCommunication = new Map(gens.map((g) => [communication(g.r).replace(/\D/g, ""), g])), parReference = gens.filter((g) => g.r.numero).map((g) => [simple(g.r.numero), g]);
  const attendus = gens.filter((g) => g.r.statut !== "annulee" && resteDe(g.r) > 0);
  /** { r, sur, pourquoi } ou { r: null, pourquoi }. « sur » : la communication est exacte. */
  return function chercher(m) {
    for (const [, ...suite] of m.communication.matchAll(/(?<!\d)(\d{3})[\s/.-]*(\d{4})[\s/.-]*(\d{5})(?!\d)/g)) {
      const g = parCommunication.get(suite.join(""));
      if (g) return { r: g.r, sur: true, pourquoi: "La communication est exacte" };
    }
    const mots = ` ${simple(m.communication)} `, tout = ` ${simple(m.payeur)}${mots}`, contient = (t, quoi) => Boolean(simple(quoi)) && t.includes(` ${simple(quoi)} `);
    const cite = parReference.filter(([ref]) => mots.includes(` ${ref} `));
    if (cite.length === 1) return { r: cite[0][1].r, sur: true, pourquoi: "La référence de la demande est exacte" };
    const juste = (g) => resteDe(g.r) === m.montant, complet = (g) => contient(tout, g.nom) && contient(tout, g.prenom);
    for (const [regle, pourquoi] of [
      [(g) => complet(g) && juste(g), "Même nom et même montant"], [(g) => juste(g) && g.places.some((p) => contient(mots, p)), "Même place et même montant"],
      [(g) => juste(g) && contient(tout, g.nom), "Même nom de famille et même montant"], [complet, "Même nom, mais un autre montant"],
    ]) {
      const trouves = attendus.filter(regle);
      if (trouves.length === 1) return { r: trouves[0].r, sur: false, pourquoi };
      if (trouves.length) return { r: null, pourquoi: `${trouves.length} personnes possibles` };
    }
    return { r: null, pourquoi: "" };
  };
}
