// Lit la liste officielle des places, exportée en CSV de l'ancienne base du comité.
// Les remarques contiennent des noms : elles vont dans Baserow et sur la page du comité, jamais sur une page publique.
import { Refus } from "./refus.js";
import { CIRCUITS } from "./tableaux.js";

const COLONNES = { numero: "emplacement", longueur: "longueur", profondeur: "profondeur", remarques: "remarques", statut: "disponibilite", circuit: "circuit" };
const FACULTATIVES = { cote: "pair", adresse: "adresse", carte: "google maps" };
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

/** Donne { places, remarques } : des places prêtes à enregistrer, et ce que le comité doit vérifier. */
export function lireListeOfficielle(texte) {
  const [titres = [], ...lignes] = lignesCsv(texte.replace(/^\ufeff/, ""));
  const noms = titres.map(simple);
  const ou = Object.fromEntries(Object.entries({ ...COLONNES, ...FACULTATIVES }).map(([nom, titre]) => [nom, noms.indexOf(titre)]));
  const manque = Object.keys(COLONNES).filter((nom) => ou[nom] < 0).map((nom) => COLONNES[nom].toUpperCase());
  if (manque.length) throw new Refus(400, `Ce fichier n'est pas la liste des places. Il manque : ${manque.join(", ")}`);
  if (lignes.length > MAXIMUM) throw new Refus(400, "Cette liste est trop longue");
  const vus = new Set(), places = [], sansCircuit = [], doubles = [], sansTaille = [];
  for (const l of lignes) {
    const lire = (nom) => (l[ou[nom]] ?? "").trim();
    let numero = lire("numero").toUpperCase().replace(/[,;|]/g, " ").slice(0, 20), remarques = lire("remarques").replace(/\s+/g, " ").slice(0, 500);
    if (!numero) continue;
    if (vus.has(numero)) {
      doubles.push(numero);
      let n = 2;
      while (vus.has(`${numero}-${n}`)) n++;
      numero += `-${n}`;
      remarques = ["Numéro en double dans la liste officielle", remarques].filter(Boolean).join(". ");
    }
    vus.add(numero);
    const circuit = Object.keys(CIRCUITS).find((c) => simple(c) === simple(lire("circuit"))) ?? "";
    if (!circuit) sansCircuit.push(numero);
    const longueur = mesure(lire("longueur")), profondeur = mesure(lire("profondeur"));
    if (!longueur || !profondeur) sansTaille.push(numero);
    places.push({
      numero, circuit, longueur, profondeur, remarques, adresse: lire("adresse").slice(0, 200), carte: lire("carte").slice(0, 300),
      statut: longueur && profondeur && circuit && !/^(pas|non|in)/i.test(lire("statut")) ? "disponible" : "indisponible",
      jours: /(2|deux) jours?/i.test(remarques) ? "deux_jours" : /samedi seulement/i.test(remarques) ? "samedi" : "tous",
      cote: /^(true|vrai|oui|pair)$/i.test(lire("cote")) ? "pair" : /^(false|faux|non|impair)$/i.test(lire("cote")) ? "impair" : "",
    });
  }
  if (!places.length) throw new Refus(400, "Aucune place lue dans ce fichier");
  const remarques = [];
  if (doubles.length) remarques.push(`Numéro en double : ${doubles.join(", ")}. La deuxième place s'appelle ${doubles.map((c) => `${c}-2`).join(", ")}.`);
  if (sansTaille.length) remarques.push(`Taille absente ou nulle, donc « Pas disponible » : ${sansTaille.join(", ")}.`);
  if (sansCircuit.length) remarques.push(`Sans circuit, donc « Pas disponible » : ${sansCircuit.join(", ")}.`);
  return { places, remarques };
}
