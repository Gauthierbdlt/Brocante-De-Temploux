// Page comite.html : les petits outils partagés par toutes ses parties.
import { euros as enEuros } from "./paiement.js";

export const $ = (s, ou = document) => ou.querySelector(s);
export const $$ = (s, ou = document) => [...ou.querySelectorAll(s)];
/** el("p", { className: "aide", "data-x": "1" }, "texte", autreElement) : les contenus vides sont ignorés. */
export function el(balise, proprietes = {}, ...contenu) {
  const e = document.createElement(balise);
  for (const [nom, v] of Object.entries(proprietes)) if (nom.includes("-")) e.setAttribute(nom, v); else e[nom] = v;
  e.append(...contenu.flat(Infinity).filter((c) => c != null && c !== false && c !== ""));
  return e;
}
/** Une ligne de tableau. Une cellule est un texte, un élément ou une liste. */
export const ligne = (...cellules) => el("tr", {}, ...cellules.map((c) => el("td", {}, c)));
export const tableau = (titres, lignes, classe = "") => el("table", { className: `comite-table ${classe}` }, el("thead", {}, el("tr", {}, titres.map((t) => el("th", {}, t)))), el("tbody", {}, lignes));
/** Une liste « titre : valeur ». Les valeurs vides disparaissent. */
export const definitions = (paires) => el("dl", {}, paires.filter(([, v]) => v !== "" && v != null && v !== false).map(([t, v]) => [el("dt", {}, t), el("dd", {}, v)]));
export const bouton = (texte, action, genre = "") => el("button", { type: "button", className: genre === "lien" ? "lien-efface" : `bouton petit ${genre}`, textContent: texte, onclick: (e) => action(e.currentTarget) });
export const lien = (texte, adresse) => el("a", { href: adresse, textContent: texte });

export const simple = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const euros = (n) => n == null ? "" : enEuros(n, "fr");
export const metres = (n) => new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 2 }).format(n ?? 0);
export const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
export const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
const ecrire = (options) => { const f = new Intl.DateTimeFormat("fr-BE", { timeZone: "Europe/Brussels", ...options }); return (v) => v ? f.format(new Date(String(v).length === 10 ? `${v}T12:00Z` : v)) : ""; };
/** Acceptent « 2027-01-05 » et une date avec l'heure. */
export const jour = ecrire({ day: "numeric", month: "long" });
export const jourAn = ecrire({ day: "numeric", month: "long", year: "numeric" });
export const jourCourt = ecrire({ day: "numeric", month: "short" });
/** « 05/01/27 », pour les colonnes de chiffres. */
export const jourChiffres = ecrire({ day: "2-digit", month: "2-digit", year: "2-digit" });
export const moment = ecrire({ day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const dans = (jours) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(Date.now() + jours * 864e5));
export const COTES = { impair: "Côté impair", pair: "Côté pair" };
const MAISON = '<svg viewBox="0 0 40 34" aria-hidden="true"><path d="M20 1 39 15h-5v18H6V15H1z"/></svg>';
/**
 * La rue vue d'en haut : les impairs à gauche, les pairs à droite. « dessiner » donne le bouton d'une place.
 * « dessin » (comite-rue.js) met chaque place et chaque maison à sa vraie hauteur dans la rue. Sans lui, les numéros se suivent simplement.
 */
export function rue(titre, places, dessiner, dessin = null) {
  const rangs = new Map();
  for (const p of [...places].sort(dessin ? (a, b) => dessin.ordre.get(a.id) - dessin.ordre.get(b.id) : parNumero)) {
    const rang = dessin ? dessin.rangs.get(p.id) : Math.ceil(Number(/\d+/.exec(p.numero)?.[0] ?? 0) / 2);
    if (!rangs.has(rang)) rangs.set(rang, { impair: [], pair: [] });
    rangs.get(rang)[p.cote].push(p);
  }
  const maisons = (rang, cote) => el("div", { className: `maisons ${cote}` }, dessin.maisons.filter((m) => m.rang === rang && m.cote === cote).map((m) => el("span", { title: `${m.nom} ${m.numero}`, innerHTML: MAISON }, el("b", {}, el("span", { className: "cache" }, "Maison "), m.numero))));
  let nom = "";
  const lignes = [...rangs].sort(([a], [b]) => a - b).map(([rang, r]) => {
    const [impair, pair] = ["impair", "pair"].map((cote) => el("div", { className: cote }, r[cote].map(dessiner)));
    if (!dessin) return [impair, pair];
    const change = dessin.rues.get(rang) !== nom;
    nom = dessin.rues.get(rang);
    return [change && nom && el("p", { className: "nom-rue" }, el("span", {}, nom)), maisons(rang, "impair"), impair, pair, maisons(rang, "pair")];
  });
  return el("div", { className: `comite-rue${dessin ? " avec-maisons" : ""}`, role: "group", "aria-label": titre },
    el("div", { className: "comite-rue-tete" }, el("h4", {}, COTES.impair), el("strong", {}, titre), el("h4", {}, COTES.pair)), el("div", { className: "comite-chaussee" }, lignes));
}
/** Le choix du plan à regarder : un par jour. */
export const choisirJour = (jours, actuel, choisir) => el("div", { className: "comite-jours", role: "group", "aria-label": "Plan du jour" }, jours.map((j) => {
  const b = el("button", { type: "button", onclick: () => choisir(j) }, `Plan du ${j}`);
  b.setAttribute("aria-pressed", String(j === actuel));
  return b;
}));
export const titreCircuit = (circuit) => circuit.length === 1 ? `Circuit ${circuit}` : circuit || "Sans circuit";
/** Une réservation « Confirmée » dans Baserow a sa place : la page dit « Attribuée », car personne n'a encore été prévenu. */
export const nommerStatuts = (choix) => ({ ...choix, proposee: "À placer", confirmee: "Attribuée" });
export const parNumero = (a, b) => String(a.numero).localeCompare(String(b.numero), "fr", { numeric: true });

// ---------- Formulaires dans une fenêtre ----------
/**
 * Demande quelque chose dans une fenêtre : { titre, champs, contenu, oui, envoyer, classe }.
 * champs : [{ nom, titre, type, valeur, options, moitie, aide, ...attributs }]. type : text, email, number, date, textarea, select, checkbox.
 * « pret » : les champs sont déjà remplis, le curseur va sur le bouton et Entrée suffit.
 * « envoyer » reçoit les réponses et le bouton, et répond « true » pour fermer.
 */
export function fenetre({ titre, champs = [], contenu = [], oui = "Enregistrer", envoyer, classe = "", autres = [], pret = false }) {
  const erreur = el("p", { className: "erreur", role: "alert" });
  const f = el("form", { className: "formulaire" },
    el("header", {}, el("h2", { id: "fenetre-titre" }, titre), el("button", { type: "button", className: "rond", "aria-label": "Fermer", innerHTML: '<svg class="ico" aria-hidden="true"><use href="#i-croix"/></svg>', onclick: () => d.close() })),
    contenu, champs.filter(Boolean).map(champ), erreur,
    el("p", { className: "boutons" }, envoyer && el("button", { type: "submit", className: "bouton" }, oui), autres));
  const d = el("dialog", { className: `fiche-demande ${classe}`, "aria-labelledby": "fenetre-titre" }, f);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!envoyer || await envoyer(lire(f, champs), $("[type=submit]", f))) d.close();
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  if (pret) $("[type=submit]", d).focus();
  d.scrollTop = 0;
  return d;
}
function champ({ nom, titre, type = "text", valeur, options, moitie, aide, ...attributs }) {
  const id = `f-${nom}`;
  if (type === "checkbox") return el("div", { className: "champ" }, el("label", { className: "comite-radio" }, el("input", { type, name: nom, checked: Boolean(valeur) }), titre), aide && el("p", { className: "aide" }, aide));
  const e = type === "select" ? el("select", {}, Object.entries(options).map(([v, t]) => new Option(t, v, false, v === (valeur ?? "")))) : type === "textarea" ? el("textarea", { rows: 3 }) : el("input", { type });
  if (type !== "select") e.value = valeur ?? "";
  Object.assign(e, { id, name: nom, ...attributs });
  if (type === "number") { e.step = attributs.step ?? "0.01"; e.inputMode = "decimal"; }
  return el("div", { className: `champ${moitie ? " moitie" : ""}` }, el("label", { htmlFor: id }, titre), e, aide && el("p", { className: "aide" }, aide));
}
/** Les réponses : nombres en nombres, cases en oui ou non, vide pour un nombre ou une date absente. */
const lire = (f, champs) => Object.fromEntries(champs.filter(Boolean).map(({ nom, type }) => {
  const e = f.elements[nom], v = type === "checkbox" ? e.checked : e.value.trim();
  return [nom, type === "number" ? (v === "" ? null : Number(v)) : type === "date" ? v || null : v];
}));

// ---------- Comparer deux profils ----------
/**
 * L'ancien et le nouveau côte à côte : pour chaque information différente, on choisit laquelle garder.
 * « lignes » : [{ champ, titre, ancien, nouveau }], « choix » : { champ: "ancien" | "nouveau" | "deux" }, rempli ici au fil des clics.
 */
export function comparer({ lignes, choix, titres, deux = [] }) {
  const texte = (v) => String(v ?? "").trim() || "Rien";
  const differentes = lignes.filter((l) => texte(l.ancien) !== texte(l.nouveau)), pareilles = lignes.filter((l) => texte(l.ancien) === texte(l.nouveau) && texte(l.ancien) !== "Rien");
  const groupe = `choix-${Math.random().toString(36).slice(2, 8)}`;
  const boutons = [];
  const radio = (l, cote, contenu) => {
    const input = el("input", { type: "radio", name: `${groupe}-${l.champ}`, checked: choix[l.champ] === cote, onchange: () => { choix[l.champ] = cote; } });
    boutons.push([l.champ, cote, input]);
    return el("label", { className: "comite-option" }, input, el("span", {}, contenu));
  };
  const tout = (cote) => bouton(cote === "ancien" ? "Tout garder de l'ancien" : "Tout garder du nouveau", () => { for (const [champ, c, input] of boutons) if (c === cote) { input.checked = true; choix[champ] = cote; } }, "lien");
  for (const l of differentes) choix[l.champ] ??= texte(l.nouveau) === "Rien" ? "ancien" : "nouveau";
  return el("div", { className: "comite-comparer" },
    el("div", { className: "comite-comparer-titres" }, ["ancien", "nouveau"].map((cote) => el("div", {}, el("strong", {}, cote === "ancien" ? "Ancien" : "Nouveau"), el("small", {}, titres[cote]), differentes.length > 1 && tout(cote)))),
    differentes.map((l) => el("fieldset", {}, el("legend", {}, l.titre), el("div", {}, radio(l, "ancien", texte(l.ancien)), radio(l, "nouveau", texte(l.nouveau)),
      deux.includes(l.champ) && texte(l.ancien) !== "Rien" && texte(l.nouveau) !== "Rien" && radio(l, "deux", "Garder les deux textes")))),
    !differentes.length && el("p", {}, "Toutes les informations sont identiques."),
    pareilles.length > 0 && el("p", { className: "aide" }, `Identique : ${pareilles.map((l) => l.titre.toLowerCase()).join(", ")}.`));
}

// ---------- Listes ----------
/** Une liste à gauche, une fiche à droite. « rendre » dessine la fiche d'une ligne ; l'adresse garde la fiche ouverte. */
export function ouvrirListe({ page, vue, titre, intro, onglets = null, filtres = [], ajouter, ligne: dessiner, texte, trier, exporter, rendre, vide }) {
  const PAR_PAGE = 60;
  let onglet = onglets?.()[0]?.cle ?? "", visibles = PAR_PAGE, lignes = [], ouverte = null, contexte = null;
  const compte = el("p", { className: "compte", role: "status" });
  const cherche = el("input", { type: "search", placeholder: "Chercher un nom, un numéro…", "aria-label": `Chercher dans ${titre.toLowerCase()}` });
  const selects = Object.fromEntries(filtres.map((f) => [f.cle, el("select", {}, [["", "Tous"], ...Object.entries(f.choix)].map(([v, t]) => new Option(t, v)))]));
  const barre = el("div", { className: "comite-onglets", role: "group", "aria-label": "Montrer" });
  const ul = el("ul"), rien = el("p", { className: "vide" });
  const suite = bouton("Voir les suivantes", () => { visibles += PAR_PAGE; afficher(); }, "clair");
  const fiche = el("article", { className: "comite-fiche", tabIndex: -1 });
  page.classList.add("comite-demandes");
  page.append(el("div", { className: "comite-liste" }, el("div", { className: "comite-barre" }, el("h2", {}, titre), ajouter && bouton("Ajouter", ajouter, "clair")), intro && el("p", { className: "comite-intro" }, intro), barre, el("label", { className: "comite-cherche" }, cherche),
    el("details", { className: "comite-plus" }, el("summary", {}, filtres.length ? "Filtrer, exporter" : "Exporter"), el("div", { className: "comite-outils" },
      filtres.map((f) => el("label", {}, f.titre, selects[f.cle])), bouton("Exporter vers Excel", (b) => exporter(choisies(), b), "clair"))),
    compte, ul, rien, suite), fiche);
  const recommencer = () => { visibles = PAR_PAGE; afficher(); };
  cherche.addEventListener("input", recommencer);
  for (const s of Object.values(selects)) s.addEventListener("change", recommencer);

  function choisies() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    const o = onglets?.().find((x) => x.cle === onglet);
    // Une recherche regarde partout, pas seulement dans l'onglet ouvert.
    return lignes.filter((l) => (mots.length ? mots.every((m) => simple(texte(l)).includes(m)) : !o?.garder || o.garder(l)) && filtres.every((f) => !selects[f.cle].value || f.garder(l, selects[f.cle].value))).sort(trier);
  }
  function afficher() {
    const liste = choisies();
    if (onglets) barre.replaceChildren(...onglets().map((o) => {
      const b = el("button", { type: "button", onclick: () => { onglet = o.cle; cherche.value = ""; recommencer(); } }, el("span", {}, o.titre), el("strong", {}, String(lignes.filter((l) => !o.garder || o.garder(l)).length)));
      if (o.cle === onglet && !cherche.value) b.setAttribute("aria-current", "true");
      return b;
    }));
    compte.textContent = cherche.value ? `${liste.length} sur ${lignes.length}` : "";
    ul.replaceChildren(...liste.slice(0, visibles).map((l) => {
      const { titre: t, detail, repere } = dessiner(l);
      const b = el("button", { type: "button", onclick: () => { location.hash = `${vue}/${l.id}`; } }, el("span", {}, el("strong", {}, t), detail && el("small", {}, detail)), repere && el("span", { className: "repere" }, repere));
      if (l.id === ouverte) b.setAttribute("aria-current", "true");
      return el("li", {}, b);
    }));
    rien.hidden = liste.length > 0;
    rien.textContent = cherche.value ? "Rien ne correspond." : vide(onglet);
    suite.hidden = liste.length <= visibles;
  }
  function afficherFiche(changee) {
    const l = lignes.find((x) => x.id === ouverte);
    page.classList.toggle("fiche-ouverte", Boolean(l));
    fiche.replaceChildren(...(l ? [el("button", { type: "button", className: "comite-retour", onclick: () => { location.hash = vue; } }, "Retour à la liste"), el("div", {}, rendre(l))]
      : [el("div", { className: "comite-vide" }, el("p", {}, "Choisissez une ligne dans la liste."))]));
    if (changee) { fiche.scrollTop = 0; if (l) fiche.focus({ preventScroll: true }); }
  }
  return {
    /** « id » est la fiche demandée par l'adresse de la page. */
    afficher(nouvelles, id) {
      const changee = id !== ouverte || contexte !== vue;
      contexte = vue; lignes = nouvelles; ouverte = id;
      afficher(); afficherFiche(changee);
    },
    montrer(cle) { onglet = cle; cherche.value = ""; visibles = PAR_PAGE; },
  };
}

/** Une fiche dans le panneau de droite. « rendre » dessine la fiche d'une ligne, « tiroir » est ce qui défile. */
export function ouvrirFiche(page, tiroir, trouver, rendre) {
  let ouverte = "";
  return (id) => {
    let fiche = $(".comite-fiche", page);
    if (!fiche) page.append(fiche = el("article", { className: "comite-fiche", tabIndex: -1 }));
    const l = trouver(id), cle = `${id} ${l?.statut}`, rue = $(".haute", fiche)?.scrollTop ?? 0, meme = cle === ouverte && fiche.dataset.cle === cle;
    fiche.replaceChildren(el("div", {}, l ? rendre(l) : el("p", { className: "vide" }, "Cette fiche n'existe plus.")));
    // Une autre personne ou une étape de plus : la fiche repart du haut, là où l'avancement se voit.
    if (!meme) { tiroir.scrollTop = 0; fiche.focus({ preventScroll: true }); } else if ($(".haute", fiche)) $(".haute", fiche).scrollTop = rue;
    ouverte = fiche.dataset.cle = cle;
  };
}

// ---------- Excel ----------
/** colonnes : [["Titre", largeur, (ligne) => valeur, format]]. Un nombre reste un nombre, une Date une date. */
export async function exporter(colonnes, choix, titre, feuille) {
  if (!window.writeXlsxFile) await new Promise((ok, non) => document.head.append(el("script", { src: new URL("write-excel-file.min.js", import.meta.url), onload: ok, onerror: non })));
  const entete = colonnes.map(([value]) => ({ value, fontWeight: "bold", textColor: "#ffffff", backgroundColor: "#2b1b33" }));
  const lignes = choix.map((d) => colonnes.map(([, , lire, format]) => {
    const value = lire(d);
    return value === "" || value == null ? null : { value, type: value.constructor, ...(format && { format }) };
  }));
  await window.writeXlsxFile([entete, ...lignes], {
    sheet: feuille, columns: colonnes.map(([, width]) => ({ width })), stickyRowsCount: 1,
    autoFilter: { from: { row: 1, column: 1 }, to: { row: lignes.length + 1, column: colonnes.length } },
  }).toFile(`${titre}-temploux-${aujourdhui()}.xlsx`);
}
