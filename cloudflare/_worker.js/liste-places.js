// Lit la liste officielle des places, exportée en CSV par le comité, et la prépare pour le Google Sheet.
// Les remarques contiennent des noms : elles vont dans le classeur et sur la page du comité, jamais sur une page publique.
import { Refus } from "./refus.js";

const COLONNES = { code: "emplacement", facade: "longueur", profondeur: "profondeur", remarque: "remarques", etat: "disponibilite", zone: "circuit" };
const MAXIMUM = 5000;
const simple = (t) => t.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const mesure = (t) => { const n = Number.parseFloat(String(t ?? "").replace(",", ".")); return n > 0 && n < 100 ? n : 0; };

function lignesCsv(texte) {
  const premiere = texte.split(/\r?\n/, 1)[0];
  const separateur = [",", ";", "\t"].sort((a, b) => premiere.split(b).length - premiere.split(a).length)[0];
  const lignes = [[""]];
  let cite = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i], ligne = lignes.at(-1);
    if (cite) {
      if (c !== '"') ligne[ligne.length - 1] += c;
      else if (texte[i + 1] === '"') { ligne[ligne.length - 1] += c; i++; }
      else cite = false;
    } else if (c === '"') cite = true;
    else if (c === separateur) ligne.push("");
    else if (c === "\n") lignes.push([""]);
    else if (c !== "\r") ligne[ligne.length - 1] += c;
  }
  return lignes.filter((l) => l.some((v) => v.trim()));
}

/** Donne { places, remarques } : une place = [numéro, zone, type, façade, profondeur, remarque, disponible, chapiteau]. */
export function lireListeOfficielle(texte) {
  const [titres = [], ...lignes] = lignesCsv(texte.replace(/^\ufeff/, ""));
  const noms = titres.map(simple);
  const ou = Object.fromEntries(Object.entries(COLONNES).map(([nom, titre]) => [nom, noms.indexOf(titre)]));
  const manque = Object.entries(COLONNES).filter(([nom]) => ou[nom] < 0).map(([, titre]) => titre.toUpperCase());
  if (manque.length) throw new Refus(400, `Ce fichier n'est pas la liste des places. Il manque : ${manque.join(", ")}`);
  if (lignes.length > MAXIMUM) throw new Refus(400, "Cette liste est trop longue");
  const vus = new Set(), places = [], sansZone = [], doubles = [], sansTaille = [];
  for (const l of lignes) {
    const lire = (nom) => (l[ou[nom]] ?? "").trim();
    let code = lire("code").toUpperCase().replace(/[,;|]/g, " ").slice(0, 20), remarque = lire("remarque").replace(/\s+/g, " ").slice(0, 200);
    if (!code) continue;
    const circuit = lire("zone"), chapiteau = /chapiteau/i.test(circuit);
    const zone = chapiteau ? "CH" : circuit.toUpperCase();
    if (!/^[A-Z]{1,2}$/.test(zone)) { sansZone.push(code); continue; }
    if (vus.has(code)) {
      doubles.push(code);
      let n = 2;
      while (vus.has(`${code}-${n}`)) n++;
      code += `-${n}`;
      remarque = ["Numéro en double dans la liste officielle", remarque].filter(Boolean).join(". ");
    }
    vus.add(code);
    const facade = mesure(lire("facade")), profondeur = mesure(lire("profondeur"));
    if (!facade || !profondeur) sansTaille.push(code);
    places.push([code, zone, chapiteau ? "Chapiteau" : "Circuit", facade, profondeur, remarque,
      facade > 0 && profondeur > 0 && !/^(pas|non|in)/i.test(lire("etat")), chapiteau ? circuit : ""]);
  }
  if (!places.length) throw new Refus(400, "Aucune place lue dans ce fichier");
  const remarques = [];
  if (doubles.length) remarques.push(`Numéro en double : ${doubles.join(", ")}. La deuxième place s'appelle ${doubles.map((c) => `${c}-2`).join(", ")}.`);
  if (sansTaille.length) remarques.push(`Taille absente ou nulle, place bloquée : ${sansTaille.join(", ")}.`);
  if (sansZone.length) remarques.push(`Sans zone, place ignorée : ${sansZone.join(", ")}.`);
  return { places, remarques };
}
