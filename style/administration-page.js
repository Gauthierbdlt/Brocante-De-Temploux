// « Sur la page » : on voit la page comme un visiteur, et on clique dessus pour la changer.
// administration-rendu.js dessine la page et dit d'où vient chaque texte. Ici : les clics, l'écriture et la petite barre d'outils.
import { creerRendu, enBlocs } from "./administration-rendu.js";
import { styleTaille } from "./filtres.js";
import { EXEMPLES, estImage } from "./administration-contenu.js";

const LANGUES = [["fr", "Français"], ["nl", "Nederlands"], ["en", "English"]];
// Des e-mails ou la loi y renvoient : ces pages restent toujours visibles.
export const JAMAIS_CACHEES = ["index", "mentions", "vie-privee", "plan-site", "recherche", "contact", "payer"];
// La rubrique de la liste qui règle chaque fichier de « reglages ».
const RUBRIQUES = { edition: "dates", evenements: "evenements", annonce: "annonce", site: "infos", affiches: "affiches", photos: "photos", partenaires: "partenaires", dessinateurs: "dessinateurs", videos: "videos", actualites: "actualites", horaires: "horaires" };
const STYLE = `
  html { scroll-behavior: auto; } *, *::before, *::after { animation: none !important; transition: none !important; }
  [data-texte], [data-point], [data-rang] > *, :is(p, h1, h2, h3, h4, blockquote)[data-bloc] { cursor: text; }
  [data-texte]:hover, [data-point]:hover, [data-rang] > :hover, :is(p, h1, h2, h3, h4, blockquote, [data-html])[data-bloc]:hover { outline: 2px dashed #2264c9; outline-offset: 3px; border-radius: 3px; }
  :is(.entete, .barre, .pied) [data-texte] { cursor: pointer; } :is(.entete, .barre) [data-texte]:hover { outline: 0; }
  img:is([data-image], [data-bloc] *) { cursor: pointer; } img:is([data-image], [data-bloc] *):hover { outline: 3px dashed #2264c9; outline-offset: -3px; }
  .plan svg, .dates, .chiffres, .avion { cursor: pointer; } :is(.plan-vue, .dates, .chiffres):hover { outline: 2px dashed #2264c9; outline-offset: 3px; }
  .visuel-choisi, .visuel-choisi:hover { outline: 3px solid #2264c9 !important; outline-offset: 3px; border-radius: 3px; }
  img.visuel-choisi { outline-offset: -3px; }
  [contenteditable]:focus { outline: 3px solid #2264c9 !important; outline-offset: 3px; }
  [data-mot] { border-radius: 3px; background: rgb(34 100 201 / .14); cursor: not-allowed; }
  .visuel-ajout { display: block; width: fit-content; min-height: 44px; margin: 16px 0; padding: 8px 18px; border: 2px dashed #2264c9; border-radius: 10px; background: #fff; color: #1b4f9e; font: 600 1rem/1.3 Texte, system-ui, sans-serif; cursor: pointer; grid-column: 1 / -1; }
  li > .visuel-ajout:only-child { margin: 0; }
  .visuel-ajout:hover, .visuel-ajout:focus-visible { background: #e8f0fc; }
  .visuel-cachee { padding: 12px 24px; background: #fff3cd; color: #2b1b33; font-weight: 600; text-align: center; }`;
const STYLE_OUTILS = `
  :host { all: initial; position: absolute; z-index: 2147483647; }
  div { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; width: max-content; max-width: min(620px, calc(100vw - 16px)); padding: 5px; border-radius: 10px; background: #2b1b33; box-shadow: 0 6px 24px rgb(43 27 51 / .35); font: 600 15px/1.2 Texte, system-ui, sans-serif; }
  button { min-height: 40px; padding: 6px 12px; border: 0; border-radius: 7px; background: none; color: #fff; font: inherit; cursor: pointer; }
  button:hover { background: rgb(255 255 255 / .16); } button:focus-visible { outline: 3px solid #ffc52e; }`;
const STYLE_POIGNEE = `
  :host { all: initial; position: absolute; z-index: 2147483646; }
  button { display: grid; place-items: center; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border: 0; background: none; cursor: nwse-resize; touch-action: none; }
  button::after { content: ""; width: 20px; height: 20px; border: 3px solid #fff; border-radius: 50%; background: #2264c9; box-shadow: 0 2px 8px rgb(43 27 51 / .5); }`;
const net = (t) => String(t ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

export function creerEditeur({ sources, contenu, pages, groupes, outils }) {
  const { el, bouton, demander, choisirImage, choisirPdf, demanderLien, marquer, dire, fenetre, vueDansFenetre, champsElement, ouvrirVue, ajouterSuivante } = outils;
  const rendu = creerRendu({ sources, contenu, pages });
  const { md } = rendu;
  let page = pages.find((p) => p.cle === "index" && p.lang === "fr");
  let cadre, doc, cibles = [], actif = null, suspendu = false, telephone = false, pile = [], dernier = contenu.photographier();
  const places = new Map(); // où l'on était dans chaque page
  const reglage = (nom) => contenu.fichier(`reglages/${nom}.yml`);
  const fichier = (p = page) => contenu.fichier(p.chemin);
  /** La même page dans les trois langues, celle qu'on voit d'abord. */
  const soeurs = () => [page, ...pages.filter((p) => p.cle === page.cle && p !== page)];

  // ---------- Revenir en arrière ----------
  const pareil = (a, b) => a.size === b.size && [...a].every(([f, t]) => b.get(f) === t);
  /** À appeler après un changement : garde l'état d'avant. */
  function retenir(avant) {
    const etat = contenu.photographier();
    if (!pareil(avant, etat)) pile.push(avant);
    dernier = etat;
    marquer(); tete();
  }
  /** Fait un changement, le retient et redessine la page. */
  function changer(faire) { const avant = contenu.photographier(); faire(); retenir(avant); dessiner(); }
  function reculer() { lacher(); if (!pile.length) return; contenu.remettre(pile.pop()); dernier = contenu.photographier(); marquer(); dessiner(); tete(); }

  // ---------- La barre du haut ----------
  const entete = el("div", { className: "visuel-tete" });
  function tete() {
    const nom = (cle) => { const f = fichier(pages.find((p) => p.cle === cle && p.lang === "fr")); return `${f.lire("menu") ?? f.lire("titre")}${f.lire("cachee") ? " (cachée)" : ""}`; };
    const option = (cle) => new Option(nom(cle), cle, false, cle === page.cle);
    const rangees = new Set(["index", ...groupes.flatMap((g) => g.pages)]), groupe = (t, cles) => el("optgroup", { label: t }, cles.map(option));
    const choix = el("select", { ariaLabel: "Page à modifier", onchange: () => aller(pages.find((p) => p.cle === choix.value && p.lang === page.lang)) },
      option("index"), groupes.map((g) => groupe(g.titre.fr, g.pages)), groupe("Autres pages", pages.filter((p) => p.lang === "fr" && !rangees.has(p.cle)).map((p) => p.cle)));
    const langue = el("div", { className: "visuel-langues", role: "group", ariaLabel: "Langue" }, LANGUES.map(([l, n]) => {
      const b = bouton(l.toUpperCase(), () => aller(pages.find((p) => p.cle === page.cle && p.lang === l)), ""); b.title = n; b.setAttribute("aria-label", n);
      if (l === page.lang) b.setAttribute("aria-current", "true");
      return b;
    }));
    const cachee = Boolean(fichier().lire("cachee"));
    const reculerBouton = bouton("Annuler", reculer); reculerBouton.disabled = !pile.length; reculerBouton.title = "Annuler la dernière modification";
    entete.replaceChildren(choix, langue, menuAjouter(),
      !JAMAIS_CACHEES.includes(page.cle) && bouton(cachee ? "Remettre cette page" : "Cacher cette page", () => cacher(!cachee)) || "", reculerBouton,
      bouton(telephone ? "Voir en grand" : "Voir sur téléphone", () => { telephone = !telephone; cadre.classList.toggle("telephone", telephone); tete(); }, "bouton clair petit visuel-taille"));
  }
  async function cacher(oui) {
    lacher();
    const langues = soeurs();
    if (oui && !await demander({ titre: "Cacher cette page ?", oui: "Cacher la page", corps: [el("p", {}, "Une fois publié, les visiteurs ne la voient plus : elle quitte les menus, la recherche et les liens, dans les trois langues."), el("p", {}, "Rien n'est perdu. Vous pourrez la remettre quand vous voulez.")] })) return;
    changer(() => { for (const p of langues) fichier(p).ecrire(["cachee"], oui || null); });
    dire(oui ? "Page cachée. Publiez pour que les visiteurs ne la voient plus." : "Page remise. Publiez pour que les visiteurs la voient.");
  }
  function menuAjouter() {
    const faire = (action) => () => { menu.open = false; action(); };
    const ligne = (t, action) => bouton(t, faire(action), "");
    const sansPhoto = !fichier().lire("image") && page.cle !== "index";
    const menu = el("details", { className: "visuel-menu" }, el("summary", { className: "bouton petit" }, "Ajouter"), el("div", {},
      el("p", {}, "Sur cette page"), ligne("Une phrase", () => ajouterBloc(EXEMPLES[1])), ligne("Un titre", () => ajouterBloc(`## ${EXEMPLES[0]}`)), ligne("Une liste", () => ajouterBloc(`- ${EXEMPLES[1]}`)),
      ligne("Une photo", () => ajouterPhoto()), sansPhoto && ligne("Une photo d'en-tête", ajouterEnTete), ligne("Un document PDF", ajouterPdf),
      el("p", {}, "Sur le site"), ligne("Une date de brocante", () => vue("dates")), ligne("Un évènement", () => nouveau("evenements", { titre: { fr: "" } })), ligne("Une actualité", () => nouveau("actualites", { date: new Date().toLocaleDateString("sv-SE"), titre: { fr: "" }, texte: { fr: "" } })),
      ligne("Une affiche", async () => { const annee = Math.max(...reglage("affiches").lire().map((a) => a.annee)) + 1, image = await choisirImage("affiches", String(annee)); if (image) nouveau("affiches", { annee, image }); }),
      ligne("Un stand de nourriture", () => partir("lieux", { genre: "manger", poser: true })), ligne("Une annonce", () => vue("annonce"))));
    menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { menu.open = false; menu.firstChild.focus(); } });
    return menu;
  }
  const nouveau = (nom, objet) => vue(nom, 0, () => reglage(nom).ajouter([], objet, true));
  /** Ouvre une rubrique de la liste dans une fenêtre, au-dessus de la page. */
  async function vue(nom, rang, avantOuvrir) {
    lacher();
    const avant = contenu.photographier();
    avantOuvrir?.();
    suspendu = true;
    await vueDansFenetre(nom, rang);
    suspendu = false;
    retenir(avant); dessiner();
  }
  const partir = (nom, ou) => { lacher(); ouvrirVue(nom, ou); };

  // ---------- Dessiner ----------
  function aller(p) { lacher(); places.set(page.chemin, doc?.defaultView.scrollY ?? 0); page = p; dessiner(places.get(p.chemin) ?? 0); tete(); }
  function dessiner(haut = doc?.defaultView.scrollY ?? 0) {
    if (!doc) return;
    fermerOutils();
    let r;
    try { r = rendu.rendre(page); } catch (e) { console.error(e); dire("Cette page ne peut pas s'afficher. Annulez la dernière modification."); return; }
    cibles = r.cibles;
    doc.documentElement.lang = r.langue;
    doc.body.className = r.classe;
    const ouverts = [...doc.querySelectorAll("main details")].map((d) => d.open);
    doc.body.replaceChildren(...doc.adoptNode(r.corps).childNodes);
    if (ouverts.length === doc.querySelectorAll("main details").length) doc.querySelectorAll("main details").forEach((d, i) => { d.open = ouverts[i]; });
    if (fichier().lire("cachee")) doc.querySelector("main").prepend(Object.assign(doc.createElement("p"), { className: "visuel-cachee", textContent: "Cette page est cachée : les visiteurs ne la voient pas." }));
    proposerAjouts();
    doc.defaultView.scrollTo(0, haut);
  }
  /** Les éléments de la rubrique. La page s'affiche quand son cadre est prêt. */
  function montrer() {
    const maintenant = contenu.photographier();
    if (!pareil(dernier, maintenant)) { pile.push(dernier); dernier = maintenant; }
    actif = null;
    cadre = el("iframe", { className: `visuel-cadre${telephone ? " telephone" : ""}`, title: "La page du site, à modifier" });
    cadre.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style/site.css"><style>${STYLE}</style></head><body></body></html>`;
    cadre.addEventListener("load", () => {
      doc = cadre.contentDocument;
      doc.addEventListener("click", surClic, true);
      doc.addEventListener("submit", (e) => e.preventDefault(), true);
      doc.addEventListener("keydown", surTouche, true);
      doc.addEventListener("dragstart", (e) => e.preventDefault(), true);
      doc.addEventListener("paste", (e) => { if (!actif) return; e.preventDefault(); doc.execCommand("insertText", false, e.clipboardData.getData("text/plain").replace(/\s+/g, " ")); }, true);
      doc.addEventListener("drop", (e) => e.preventDefault(), true);
      doc.addEventListener("input", () => actif?.noter(), true);
      doc.defaultView.addEventListener("blur", () => { if (!suspendu) lacher(); });
      doc.defaultView.addEventListener("resize", () => placer());
      dessiner(places.get(page.chemin) ?? 0);
    }, { once: true });
    tete();
    return [entete, el("p", { className: "visuel-aide" }, "Cliquez sur un texte ou une photo pour le changer. Rien n'est en ligne avant « Publier »."), el("div", { className: "visuel-fond" }, cadre)];
  }

  // ---------- Les clics ----------
  function surClic(e) {
    const t = e.target;
    if (t === hote || t === poignee) return;
    if (t.closest(".entete summary")) return; // le menu du site s'ouvre
    e.preventDefault();
    const ajout = ajouts.get(t.closest(".visuel-ajout"));
    if (ajout) { lacher(); ajout(); return; }
    if (actif?.el.contains(t)) return;
    // Quitter un texte redessine la page : on retrouve ensuite l'élément cliqué à la même place.
    const selecteur = ["[data-texte]", "[data-bloc]", "[data-point]", "[data-rang]", "img", "a", "li", "svg", "main *"].find((s) => t.closest(s)), rang = selecteur ? [...doc.querySelectorAll(selecteur)].indexOf(t.closest(selecteur)) : -1;
    const dessous = doc.elementsFromPoint(e.clientX, e.clientY).find((x) => x.matches("img[data-image]")), rangImage = dessous ? [...doc.querySelectorAll("img")].indexOf(dessous) : -1;
    const cellule = t.closest("[data-rang] > *"), colonne = cellule ? [...cellule.parentNode.children].indexOf(cellule) : 0;
    if (lacher()) {
      const neuf = doc.querySelectorAll(selecteur ?? "nul")[rang];
      if (neuf) traiter(cellule ? neuf.children[colonne] ?? neuf : neuf, doc.querySelectorAll("img")[rangImage], e);
    } else traiter(t, dessous, e);
  }
  function traiter(t, dessous, e) {
    const lien = t.closest("a[href]"), image = t.closest("img");
    if (image && (image.dataset.image || image.closest("[data-bloc]")) && !image.closest(".entete")) return choisirPhoto(image);
    if (t.closest(".entete, .barre, .bandeau-projet, .evitement")) return lien ? suivre(lien) : undefined;
    if (t.closest(".pied")) return lien && !/^(tel|mailto):/.test(lien.getAttribute("href")) ? suivre(lien) : t.closest("address, a") ? vue("infos") : undefined;
    const question = t.closest("summary");
    if (question) question.parentNode.open = true;
    const texte = t.closest("[data-texte]"), point = t.closest("[data-point]"), bloc = t.closest("[data-rang] > *") ?? point ?? t.closest("[data-bloc]");
    if (texte) return ecrireTexte(texte, e);
    if (bloc) return ecrireBloc(bloc, e);
    if (dessous) return choisirPhoto(dessous);
    const carte = t.closest(".plan");
    if (carte) {
      const [, g, i] = /^#lieu-(\d+)-(\d+)$/.exec(lien?.getAttribute("href") ?? t.closest("li")?.id.replace(/^/, "#") ?? "") ?? [], zone = /^#?zone-([A-Z]+)$/.exec(lien?.getAttribute("href") ?? t.closest("li")?.id ?? "")?.[1];
      return g ? partir("lieux", { genre: reglage("plan").lire("lieux", g - 1, "genre"), point: `${g - 1}-${i - 1}` }) : zone ? partir("zones", { zone }) : partir("lieux", {});
    }
    if (t.closest(".dates, .banderole, .avion") && !t.closest(".envol")) return vue("dates");
    if (t.closest(".chiffres")) return vue("infos");
    if (t.closest(".annonce")) return vue("annonce");
    if (t.closest(".formulaire")) return dire("Les questions du formulaire ne se changent pas ici. Demandez à la personne qui s'occupe du programme.");
    const repere = t.closest("li, .galerie a")?.querySelector("[data-texte], [data-image]");
    if (repere) return details(cibles[repere.dataset.texte ?? repere.dataset.image]);
    if (lien) suivre(lien);
  }
  function suivre(lien) {
    const adresse = decodeURI(lien.getAttribute("href")).replace(/[#?].*$/, ""), p = pages.find((x) => x.adresse === adresse);
    if (p) aller(p); else dire(`Ce lien ouvre ${adresse || "un endroit de cette page"}.`);
  }

  // ---------- La petite barre, près de l'élément choisi ----------
  let hote = null, pres = null, poignee = null;
  function fermerOutils() { hote?.remove(); poignee?.remove(); poignee = null; pres?.classList.remove("visuel-choisi"); hote = pres = null; }
  function montrerOutils(element, actions) {
    fermerOutils();
    pres = element;
    element.classList.add("visuel-choisi");
    actions = actions.filter(Boolean);
    if (!actions.length) return;
    hote = doc.createElement("visuel-outils");
    const ombre = hote.attachShadow({ mode: "open" }), style = doc.createElement("style"), boite = doc.createElement("div");
    style.textContent = STYLE_OUTILS;
    boite.setAttribute("role", "toolbar");
    boite.setAttribute("aria-label", "Modifier cet élément");
    for (const [nom, action] of actions) {
      const b = Object.assign(doc.createElement("button"), { type: "button", textContent: nom });
      b.addEventListener("mousedown", (e) => e.preventDefault()); // le curseur reste dans le texte
      b.addEventListener("click", action);
      boite.append(b);
    }
    ombre.append(style, boite);
    doc.body.append(hote);
    placer();
  }
  function placer() {
    if (!hote || !pres?.isConnected) return;
    if (poignee) { const i = pres.getBoundingClientRect(); poignee.style.left = `${i.right + doc.defaultView.scrollX}px`; poignee.style.top = `${i.bottom + doc.defaultView.scrollY}px`; }
    const r = pres.getBoundingClientRect(), { innerWidth: l, innerHeight: h, scrollX: x, scrollY: y } = doc.defaultView, b = hote.shadowRoot.querySelector("div").getBoundingClientRect();
    // Au-dessus, sauf si l'en-tête du site ou le bord la cacherait.
    const haut = r.top - b.height - 12 > 76 ? r.top - b.height - 12 : Math.min(r.bottom + 12, h - b.height - 12);
    hote.style.top = `${haut + y}px`;
    hote.style.left = `${Math.max(8, Math.min(r.left, l - b.width - 8)) + x}px`;
  }

  // ---------- Écrire dans la page ----------
  /** Le texte d'un élément, avec ses mots entre accolades. « riche » garde le gras et les liens. */
  function lire(noeud, riche) {
    return [...noeud.childNodes].map((n) => {
      if (n.nodeType === 3) return riche === "page" ? n.data.replace(/[\\`*[\]<]/g, "\\$&") : n.data;
      if (n.nodeType !== 1 || n === hote) return "";
      if (n.dataset.mot) return `{${n.dataset.mot}}`;
      if (n.localName === "br") return riche === "page" ? "<br>" : " ";
      const dedans = lire(n, riche);
      if (!dedans.trim()) return dedans;
      if (riche && n.localName === "a") return `[${dedans.trim()}](${n.dataset.source ?? lireAdresse(n.getAttribute("href"))})`;
      const signe = riche === "page" && ({ b: "**", strong: "**", i: "*", em: "*" })[n.localName];
      return signe ? dedans.replace(/^(\s*)([\s\S]*?)(\s*)$/, `$1${signe}$2${signe}$3`) : dedans;
    }).join("");
  }
  const lireAdresse = (a) => { try { return decodeURI(a).replace(/[ ()]/g, encodeURIComponent); } catch { return a; } };
  /** Rend l'élément modifiable. ecrire(texte) range le nouveau texte dans son fichier. */
  function commencer(element, { riche, ecrire, entree, vide }, e) {
    const avant = contenu.photographier();
    let change = false, attente;
    element.contentEditable = riche === "page" ? "true" : "plaintext-only";
    if (!element.isContentEditable) element.contentEditable = "true"; // anciens navigateurs
    element.spellcheck = true;
    actif = {
      el: element, entree,
      noter() { change = true; ecrire(net(lire(element, riche))); placer(); clearTimeout(attente); attente = setTimeout(marquer, 250); },
      finir() {
        clearTimeout(attente);
        element.removeAttribute("contenteditable");
        if (change && !net(element.textContent) && !element.querySelector("img")) vide?.();
        if (change) retenir(avant);
        return change;
      },
    };
    element.focus({ preventScroll: true });
    const choix = doc.getSelection();
    if (EXEMPLES.includes(net(element.textContent))) choix.selectAllChildren(element);
    else if (e?.clientX !== undefined) {
      const ici = doc.caretPositionFromPoint?.(e.clientX, e.clientY), zone = ici ? null : doc.caretRangeFromPoint?.(e.clientX, e.clientY);
      const [n, o] = ici ? [ici.offsetNode, ici.offset] : zone ? [zone.startContainer, zone.startOffset] : [null, 0];
      if (n && element.contains(n)) choix.collapse(n, o); else { choix.selectAllChildren(element); choix.collapseToEnd(); }
    }
  }
  /** Termine l'écriture en cours. Rend vrai si la page a été redessinée. */
  function lacher() {
    if (!actif) { if (doc && pres) fermerOutils(); return false; }
    const a = actif;
    actif = null;
    fermerOutils();
    if (!a.finir()) return false;
    dessiner();
    return true;
  }
  function surTouche(e) {
    if (e.target === hote) return;
    if (!actif) { if (e.key === "Escape") fermerOutils(); return; }
    if (e.key === "Escape") { e.preventDefault(); lacher(); return; }
    if (e.key === "Enter") { e.preventDefault(); if (actif.entree && !e.isComposing) actif.entree(); else if (!e.isComposing) lacher(); }
    // Dans une question ou un bouton, l'espace ouvrirait ou enverrait.
    if (e.key === " " && actif.el.closest("summary, button")) { e.preventDefault(); doc.execCommand("insertText", false, " "); }
  }
  /** Coupe le texte au curseur : rend la fin, retirée de l'élément. */
  function couper(riche) {
    const s = doc.getSelection(), r = s.getRangeAt(0), boite = doc.createElement("div");
    r.deleteContents();
    r.setEndAfter(actif.el.lastChild ?? actif.el);
    boite.append(r.extractContents());
    actif.noter();
    return net(lire(boite, riche));
  }
  async function dansFenetre(titre, valeur, ecrire) {
    const avant = contenu.photographier(), zone = el("textarea", { value: valeur, rows: Math.min(18, Math.max(6, valeur.split("\n").length + 2)), id: "visuel-source", lang: page.lang });
    suspendu = true;
    const r = await demander({ titre, oui: "Garder", lire: () => zone.value, corps: el("div", { className: "champ" }, el("label", { htmlFor: zone.id }, "Texte"), zone, el("p", { className: "aide" }, "Une ligne vide sépare deux paragraphes. [texte](adresse) fait un lien.")) });
    suspendu = false;
    if (r === null || r === valeur) return;
    ecrire(r); retenir(avant); dessiner();
  }

  // ---------- Les textes des réglages et du haut des pages ----------
  const nomDe = (f) => /^reglages\/(\w+)\./.exec(f.chemin)?.[1];
  /** L'élément de liste qui contient un texte : { f, liste, rang, objet, total }. */
  function elementDe({ f, cle }) {
    const k = cle.findLastIndex((x) => typeof x === "number");
    if (k < 0) return null;
    const liste = cle.slice(0, k), tous = f.lire(...liste);
    return Array.isArray(tous) ? { f, liste, rang: cle[k], objet: tous[cle[k]], total: tous.length } : null;
  }
  function details(cible) {
    const x = elementDe(cible), nom = nomDe(cible.f);
    if (nom === "plan") return cible.cle[0] === "zones" ? partir("zones", { zone: cible.cle[1] }) : partir("lieux", { genre: cible.f.lire("lieux", cible.cle[1], "genre"), point: cible.cle[2] === "points" ? `${cible.cle[1]}-${cible.cle[3]}` : "" });
    if (nom === "horaires" && x) return vue("horaires", { jour: x.liste[0], rang: x.rang });
    if (RUBRIQUES[nom]) return vue(RUBRIQUES[nom], x?.rang);
    if (!x) return;
    lacher();
    const avant = contenu.photographier();
    suspendu = true;
    return fenetre("Détails de cet élément", champsElement(x.f, x.liste, x.rang)).then(() => { suspendu = false; retenir(avant); dessiner(); });
  }
  /** Les mêmes listes dans les deux autres langues, tant qu'elles se ressemblent encore. */
  const listesSoeurs = ({ f, liste, total }) => f.chemin.startsWith("contenu/") ? soeurs().concat(pages.filter((p) => p.chemin === f.chemin)).length && pages.filter((p) => p.cle === pages.find((q) => q.chemin === f.chemin)?.cle).map((p) => fichier(p)).filter((g) => g === f || g.lire(...liste)?.length === total) : [f];
  function actionsListe(cible) {
    const x = elementDe(cible);
    if (!x) return [];
    const nom = nomDe(x.f), triee = ["evenements", "actualites"].includes(nom), plan = nom === "plan";
    const bouger = (pas) => () => { lacher(); changer(() => { for (const g of listesSoeurs(x)) g.deplacer(x.liste, x.rang, pas); }); reprendre(x, x.rang + pas, cible); };
    return [
      !triee && !plan && x.rang > 0 && ["Monter", bouger(-1)], !triee && !plan && x.rang < x.total - 1 && ["Descendre", bouger(1)],
      ["+ Ajouter", () => plan ? partir("lieux", { genre: x.f.lire("lieux", x.liste[1], "genre"), poser: true }) : ajouterApres(x)],
      (typeof x.objet === "object") && ["Détails", () => details(cible)],
      ["Retirer", async () => {
        lacher();
        if (!await demander({ titre: "Retirer cet élément ?", oui: "Retirer", corps: el("p", {}, "Il disparaît du site quand vous publierez. « Annuler » le remet tout de suite.") })) return;
        changer(() => { for (const g of listesSoeurs(x)) g.retirer(x.liste, x.rang); });
      }]];
  }
  const chercher = (x, rang, attribut) => [...doc.querySelectorAll(`[data-${attribut}]`)].find((e) => { const c = cibles[e.dataset[attribut]]; return c?.f === x.f && c.cle.length > x.liste.length && x.liste.every((v, i) => c.cle[i] === v) && c.cle[x.liste.length] === rang; });
  /** Après un changement dans une liste, rechoisit l'élément, s'il est sur la page. */
  function reprendre(x, rang, cible, ecrire = false) {
    const e = chercher(x, rang, cible && estImage(cible.cle.at(-1)) ? "image" : "texte") ?? chercher(x, rang, "image");
    if (!e) return;
    e.scrollIntoView({ block: "center" });
    if (e.localName === "img") choisirPhoto(e); else if (ecrire) ecrireTexte(e); else montrerOutils(e, actionsListe(cibles[e.dataset.texte]));
  }
  async function ajouterApres(x) {
    lacher();
    const nom = nomDe(x.f);
    if (typeof x.objet !== "object") { changer(() => x.f.inserer(x.liste, x.rang + 1, EXEMPLES[1])); return reprendre(x, x.rang + 1, null, true); }
    const cleImage = Object.keys(x.objet).find(estImage), dossier = { affiches: "affiches", photos: "photos", partenaires: "partenaires", dessinateurs: "dessinateurs", videos: "videos" }[nom] ?? "";
    if (x.objet.fichier !== undefined) { const pdf = await choisirPdf(); if (pdf) changer(() => x.f.inserer(x.liste, x.rang + 1, { titre: pdf.titre, fichier: pdf.nom })); return; }
    let image = "";
    if (cleImage) { suspendu = true; image = await choisirImage(dossier); suspendu = false; if (!image) return; }
    const neuf = (k, v) => k === cleImage ? image : ["lien", "page", "genre", "categorie", "jours", "debut", "date", "annee", "source"].includes(k) ? v
      : typeof v === "string" ? { titre: EXEMPLES[0], question: EXEMPLES[0], texte: EXEMPLES[1], reponse: EXEMPLES[1] }[k] ?? ""
      : Array.isArray(v) ? v.length ? [typeof v[0] === "object" ? Object.fromEntries(Object.entries(v[0]).map(([a, b]) => [a, neuf(a, b)])) : EXEMPLES[1]] : [] : v && typeof v === "object" && "fr" in v ? { fr: { titre: EXEMPLES[0], texte: EXEMPLES[1] }[k] ?? "" } : undefined;
    if (nom === "affiches" && image) Object.assign(x, { objet: { annee: Math.max(...x.f.lire().map((a) => a.annee)) + 1, image } });
    const objet = Object.fromEntries(Object.entries(x.objet).map(([k, v]) => [k, neuf(k, v)]).filter(([, v]) => v !== undefined));
    const placer = () => x.f.inserer(x.liste, x.rang + 1, objet);
    if (RUBRIQUES[nom]) return vue(RUBRIQUES[nom], nom === "horaires" ? { jour: x.liste[0], rang: x.rang + 1 } : x.rang + 1, placer);
    changer(placer);
    dire("Ajouté dans cette langue. Pensez aux deux autres : boutons FR, NL et EN.");
    reprendre(x, x.rang + 1, null, true);
  }
  function ecrireTexte(element, e) {
    const cible = cibles[element.dataset.texte], { f, cle } = cible, nom = nomDe(f);
    if (nom === "site") return vue("infos");
    const montre = cle.at(-1), origine = f.lire(...cle), source = String(origine ?? f.lire(...cle.slice(0, -1), "fr") ?? "");
    const i = element.dataset.paragraphe, riche = i !== undefined && "liens";
    const ranger = (v) => f.ecrire(cle, v, true);
    if (net(lire(element, riche)) !== net(i === undefined ? source : enBlocs(source)[i])) return dansFenetre("Modifier ce texte", source, ranger);
    const ecrire = i === undefined ? ranger : (v) => { const b = enBlocs(f.lire(...cle) ?? source); b[i] = v; ranger(b.join("\n\n")); };
    commencer(element, { riche, ecrire,
      vide: () => {
        if (i !== undefined && enBlocs(source).length > 1) return ranger(enBlocs(source).filter((_, k) => k !== Number(i)).join("\n\n"));
        if (["titre", "nom", "question", "accroche"].includes(typeof montre === "string" && LANGUES.some(([l]) => l === montre) ? cle.at(-2) : montre)) { ranger(source); dire("Ce texte ne peut pas être vide. Pour enlever l'élément, appuyez sur « Retirer »."); }
      },
      entree: riche && (() => {
        const suite = couper(riche) || EXEMPLES[1], b = enBlocs(f.lire(...cle)), rang = Number(i);
        b.splice(rang + 1, 0, suite); ranger(b.join("\n\n"));
        lacher();
        const [meme] = [...doc.querySelectorAll(`[data-paragraphe="${rang + 1}"]`)].filter((x) => { const c = cibles[x.dataset.texte]; return c.f === f && c.cle.join() === cle.join(); });
        if (meme) ecrireTexte(meme);
      }) }, e);
    const lien = element.closest("a[href]"), parent = cle.slice(0, LANGUES.some(([l]) => l === montre) ? -2 : -1), cleLien = typeof (parent.length ? f.lire(...parent, "lien") : undefined) === "string" && [...parent, "lien"];
    montrerOutils(element, [...actionsListe(cible),
      lien && ["Ouvrir la page", () => suivre(lien)],
      cleLien && ["Changer le lien", async () => {
        lacher();
        const r = await demanderLien({ lang: page.lang, adresse: f.lire(...cleLien), seulement: true });
        if (r) changer(() => f.ecrire(cleLien, r.adresse, true));
      }]]);
  }

  // ---------- « Ajouter », au bout de chaque liste ----------
  const ajouts = new WeakMap(); // le bouton, et ce qu'il fait
  const NOMS_AJOUT = { horaires: "une activité", evenements: "un évènement", actualites: "une actualité", affiches: "une affiche", photos: "une photo", partenaires: "un partenaire", dessinateurs: "un dessinateur", videos: "une vidéo",
    galerie: "une photo", chine: "une photo", liste: "une question", questions: "un thème de questions", deroule: "une étape", essentiel: "une information", cocher: "une ligne à cocher", etapes: "une étape", documents: "un document", cartes: "une carte", choix: "un choix" };
  function proposer(apres, nom, action, dedans = false) {
    const b = Object.assign(doc.createElement("button"), { type: "button", className: "visuel-ajout", textContent: `+ Ajouter ${nom}` });
    ajouts.set(b, action);
    if (dedans) apres.append(b); else apres.after(b);
  }
  function proposerAjouts() {
    // Chaque liste affichée : les éléments d'un même rang vont ensemble, et leur boîte commune reçoit le bouton.
    const listes = new Map();
    for (const e of doc.querySelectorAll("main :is([data-texte], [data-image])")) {
      if (e.closest("svg, .envol, .bande")) continue;
      const { f, cle } = cibles[e.dataset.image ?? e.dataset.texte];
      cle.forEach((rang, k) => {
        if (typeof rang !== "number" || !Array.isArray(f.lire(...cle.slice(0, k)))) return;
        const nom = `${f.chemin} ${cle.slice(0, k).join("/")}`;
        if (!listes.has(nom)) listes.set(nom, { f, liste: cle.slice(0, k), membres: new Map() });
        listes.get(nom).membres.set(e, rang);
      });
    }
    for (const { f, liste, membres } of listes.values()) {
      const boites = new Map();
      for (const [e, rang] of membres) {
        // Monte jusqu'à la boîte qui contient aussi d'autres éléments de la liste. S'il n'y en a qu'un, il s'arrête à sa propre boîte.
        let item = e, seul = null;
        while (item.parentNode.localName !== "main" && [...membres].every(([x, r]) => r === rang || !item.parentNode.contains(x))) {
          if (!seul && item.matches("li, article, details, .galerie > a")) seul = item;
          item = item.parentNode;
        }
        if (seul && new Set(membres.values()).size === 1) item = seul;
        boites.set(item.parentNode, item);
      }
      for (const [boite, dernier] of boites) {
        const genre = nomDe(f) === "plan" && liste[0] === "lieux" && f.lire("lieux", liste[1], "genre");
        if (nomDe(f) === "plan" && !genre) continue;
        if (nomDe(f) === "plan" && liste.length < 3) continue; // les sortes de lieux elles-mêmes
        if (liste[0] === "questions" && liste.length === 1 && page.cle !== "faq") continue; // ici, un seul thème de la page FAQ
        const cle = liste.at(-1) ?? nomDe(f), nom = genre ? genre === "manger" ? "un stand de nourriture" : "un point sur le plan" : cle === "fiches" && page.cle === "manger" ? "un stand" : NOMS_AJOUT[cle] ?? NOMS_AJOUT[nomDe(f)] ?? "un élément";
        // À côté de la liste et non dedans, pour ne pas casser sa mise en page.
        proposer(boite.matches("ul, ol") || boite.matches(".galerie, .photos") ? boite : dernier, nom, () => {
          const tous = f.lire(...liste), recentDabord = !liste.length && ["evenements", "actualites", "affiches"].includes(nomDe(f));
          if (genre) return partir("lieux", { genre, poser: true });
          ajouterApres({ f, liste, rang: recentDabord ? -1 : tous.length - 1, objet: tous.at(recentDabord ? 0 : -1), total: tous.length });
        });
      }
    }
    for (const d of doc.querySelectorAll("main .dates")) {
      const li = doc.createElement("li");
      d.querySelector(".liste").append(li);
      proposer(li, "une brocante", () => vue("dates", reglage("edition").lire("suivantes").length, ajouterSuivante), true);
    }
    const vide = doc.querySelector("main .agenda[data-vide]");
    if (vide) proposer(vide, "un évènement", () => nouveau("evenements", { titre: { fr: "" } }), true);
    // Les listes et les tableaux du grand texte.
    for (const l of doc.querySelectorAll(".texte > :is(ul, ol)[data-bloc]")) proposer(l, "à la liste", () => {
      const [debut, fin] = bornes(l.lastElementChild), signe = /^\s*(?:[-*+]|\d+[.)])\s+/.exec(lignes()[debut])?.[0] ?? "- ";
      ajouterBloc(signe + EXEMPLES[1], fin, false);
    });
    for (const t of doc.querySelectorAll(".texte > table[data-bloc]")) proposer(t, "une ligne", () => {
      const [, fin] = bornes(t), colonnes = t.rows[0].cells.length;
      ajouterBloc(`| ${[EXEMPLES[1], ...Array(colonnes - 1).fill("…")].join(" | ")} |`, fin, false);
    });
  }

  // ---------- Le grand texte de la page ----------
  const lignes = () => fichier().corps.replace(/\n+$/, "").split("\n");
  const ecrireLignes = (l) => { fichier().corps = `${l.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\s+$/g, "")}\n`; };
  /** Où est un bloc dans le fichier : de la ligne « debut » à la ligne « fin », non comprise. */
  function bornes(element) {
    const [debut, fin] = (element.dataset.point ?? element.dataset.bloc).split(",").map(Number), l = lignes();
    let f = Math.min(fin, l.length);
    while (f > debut + 1 && !l[f - 1].trim()) f--;
    return [debut, f];
  }
  const proteger = (v) => v.replace(/^(#{1,6} |[-+>]|={3,}|-{3,})/, "\\$1").replace(/^(\d+)([.)]) /, "$1\\$2 ");
  function ecrireBloc(element, e) {
    const f = fichier(), bloc = element.closest("[data-bloc]"), cellule = element.matches("td, th");
    const [debut, fin] = cellule ? [Number(element.parentNode.dataset.rang), Number(element.parentNode.dataset.rang) + 1] : bornes(element);
    const source = lignes().slice(debut, fin).join("\n"), prefixe = cellule ? "" : (element.dataset.point ? /^\s*(?:[-*+]|\d+[.)])\s+/ : /^#{1,6}\s+/).exec(source)?.[0] ?? "";
    const colonnes = cellule && source.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()), colonne = cellule && [...element.parentNode.children].indexOf(element);
    const texte = cellule ? colonnes[colonne] ?? "" : source.slice(prefixe.length), meme = (a, b) => net(md.renderInline(a)) === net(md.renderInline(b));
    const actions = actionsBloc(element, bloc);
    if (element.matches("[data-html], pre, hr, ol, ul, table") || !meme(lire(element, "page"), texte)) {
      if (element.querySelector(":scope > img") && !net(element.textContent)) return choisirPhoto(element.querySelector("img"));
      montrerOutils(element, [["Modifier le texte", () => { lacher(); dansFenetre("Modifier ce passage", source, (v) => { const l = lignes(); l.splice(debut, fin - debut, ...v.split("\n")); ecrireLignes(l); }); }], ...actions]);
      return;
    }
    let nombre = fin - debut;
    const ecrire = (v) => {
      const l = f.corps.replace(/\n+$/, "").split("\n");
      if (cellule) colonnes[colonne] = v.replace(/\|/g, "\\|");
      l.splice(debut, nombre, cellule ? `| ${colonnes.join(" | ")} |` : prefixe + (prefixe ? v : proteger(v)));
      nombre = 1;
      f.corps = `${l.join("\n")}\n`;
    };
    commencer(element, { riche: "page", ecrire, vide: () => { if (!cellule) { const l = lignes(); l.splice(debut, 1); ecrireLignes(l); } },
      entree: !cellule && (() => {
        const suite = couper("page") || EXEMPLES[1], l = lignes();
        l.splice(debut + 1, 0, ...(element.dataset.point ? [prefixe + suite] : ["", proteger(suite)]));
        f.corps = `${l.join("\n")}\n`;
        lacher();
        reprendreLigne(debut + (element.dataset.point ? 1 : 2));
      }) }, e);
    const gras = () => { doc.execCommand("styleWithCSS", false, false); doc.execCommand("bold"); actif?.noter(); };
    montrerOutils(element, [!/^H\d$/.test(element.tagName) && ["Gras", gras], ["Lien", () => lierSelection()], ...actions]);
  }
  /** Met un lien sur le texte choisi, ou change le lien où se trouve le curseur. */
  async function lierSelection() {
    const s = doc.getSelection();
    if (!actif || !s.rangeCount) return;
    const ecrit = actif, zone = s.getRangeAt(0).cloneRange(), depart = zone.startContainer, a = (depart.nodeType === 1 ? depart : depart.parentNode).closest("a");
    const ancien = a && actif.el.contains(a) ? a : null;
    suspendu = true;
    const r = await demanderLien({ lang: page.lang, texte: ancien?.textContent ?? zone.toString(), adresse: ancien ? ancien.dataset.source ?? lireAdresse(ancien.getAttribute("href")) : "" });
    suspendu = false;
    if (actif !== ecrit) return;
    if (r) {
      const neuf = ancien ?? doc.createElement("a");
      neuf.setAttribute("href", r.adresse); delete neuf.dataset.source;
      neuf.textContent = r.texte;
      if (!ancien) { zone.deleteContents(); zone.insertNode(neuf); }
      actif.noter();
    }
    actif.el.focus({ preventScroll: true });
  }
  function actionsBloc(element, bloc) {
    const point = element.closest("[data-point]"), a = point ?? bloc, tous = point ? [...point.parentNode.children] : [...doc.querySelectorAll(".texte > [data-bloc]")], rang = tous.indexOf(a);
    const bouger = (pas) => () => {
      const ou = tous.indexOf(a) + pas;
      lacher();
      const freres = point ? null : [...doc.querySelectorAll(".texte > [data-bloc]")];
      const [x, y] = [Math.min(ou, ou - pas), Math.max(ou, ou - pas)].map((n) => bornes(point ? listeA(bloc)[n] : freres[n]));
      changer(() => { const l = lignes(), haut = l.slice(...x), entre = l.slice(x[1], y[0]), bas = l.slice(...y); l.splice(x[0], y[1] - x[0], ...bas, ...entre, ...haut); ecrireLignes(l); });
      const apres = point ? listeA(bloc)[ou] : doc.querySelectorAll(".texte > [data-bloc]")[ou];
      if (apres) { apres.scrollIntoView({ block: "center" }); montrerOutils(apres, actionsBloc(apres, apres.closest("[data-bloc]"))); }
    };
    const rangListe = [...doc.querySelectorAll(".texte > [data-bloc]")].indexOf(bloc), listeA = () => [...doc.querySelectorAll(".texte > [data-bloc]")[rangListe].querySelectorAll(":scope > [data-point]")];
    const titre = /^H[2-4]$/.test(element.tagName), simple = element.tagName === "P" && !element.querySelector("img");
    return [
      (titre || simple) && [titre ? "Texte normal" : "En titre", () => {
        lacher();
        changer(() => { const b = doc.querySelectorAll(".texte > [data-bloc]")[rangListe], [d, f] = bornes(b), l = lignes(), t = l.slice(d, f).join(" "); l.splice(d, f - d, titre ? t.replace(/^#+\s+/, "") : `## ${t}`); ecrireLignes(l); });
      }],
      rang > 0 && ["Monter", bouger(-1)], rang < tous.length - 1 && ["Descendre", bouger(1)],
      ["+ Ajouter", () => { lacher(); const b = point ? listeA()[rang] : doc.querySelectorAll(".texte > [data-bloc]")[rangListe], [d, f] = bornes(b); ajouterBloc(point ? (/^\s*(?:[-*+]|\d+[.)])\s+/.exec(lignes()[d])?.[0] ?? "- ") + EXEMPLES[1] : EXEMPLES[1], f, !point); }],
      !point && ["+ Photo", () => { lacher(); ajouterPhoto(bornes(doc.querySelectorAll(".texte > [data-bloc]")[rangListe])[1]); }],
      ["Retirer", () => { lacher(); changer(() => { const b = point ? listeA()[rang] : doc.querySelectorAll(".texte > [data-bloc]")[rangListe], [d, f] = bornes(b), l = lignes(); l.splice(d, f - d); ecrireLignes(l); }); dire("Retiré. « Annuler », en haut, le remet."); }]];
  }
  /** Ajoute un passage, à la fin du texte de la page ou après la ligne « ou ». */
  function ajouterBloc(source, ou = null, seul = true) {
    lacher();
    let debut = 0;
    changer(() => {
      const l = fichier().corps.trim() ? lignes() : [];
      const place = ou ?? l.length, morceau = seul ? [...(place ? [""] : []), source, ...(place < l.length ? [""] : [])] : [source];
      l.splice(place, 0, ...morceau);
      debut = place + (seul && place ? 1 : 0);
      fichier().corps = `${l.join("\n")}\n`;
    });
    reprendreLigne(debut);
  }
  function reprendreLigne(ligne) {
    const e = [...doc.querySelectorAll("[data-point], [data-bloc]")].filter((x) => Number((x.dataset.point ?? x.dataset.bloc).split(",")[0]) === ligne).at(-1);
    if (!e) return;
    e.scrollIntoView({ block: "center" });
    ecrireBloc(e);
  }
  async function decrire(image, langues) {
    return demander({ titre: "Que voit-on sur la photo ?", oui: "Garder", corps: [el("img", { className: "admin-apercu", src: contenu.url(image), alt: "" }), el("p", { className: "aide" }, "Cette phrase est lue aux personnes aveugles, et par Google."),
      ...langues.map((l) => el("div", { className: "champ" }, el("label", { htmlFor: `v-${l}` }, LANGUES.find(([x]) => x === l)[1]), el("input", { id: `v-${l}`, lang: l })))],
    lire: () => {
      const r = Object.fromEntries(langues.map((l) => [l, document.getElementById(`v-${l}`).value.trim().replace(/[[\]]/g, "")]));
      if (Object.values(r).some((x) => !x)) throw new Error("Écrivez une courte phrase dans chaque langue.");
      return r;
    } });
  }
  async function ajouterPhoto(ou = null) {
    lacher();
    const image = await choisirImage(""), d = image && await decrire(image, [page.lang]);
    if (d) ajouterBloc(`![${d[page.lang]}](images/${encodeURI(image)})`, ou);
  }
  async function ajouterEnTete() {
    lacher();
    const image = await choisirImage(""), d = image && await decrire(image, LANGUES.map(([l]) => l));
    if (d) { changer(() => { for (const p of soeurs()) { fichier(p).ecrire(["image"], image); fichier(p).ecrire(["image_texte"], d[p.lang]); } }); doc.defaultView.scrollTo(0, 0); }
  }
  async function ajouterPdf() { lacher(); const r = await choisirPdf(); if (r) ajouterBloc(`[${r.titre}](documents/${r.nom})`); }

  // ---------- Les photos ----------
  function choisirPhoto(image) {
    const cible = cibles[image.dataset.image], src = decodeURI(image.getAttribute("src"));
    // « nomPage » : le nom complet, avec son dossier, comme dans la page.
    const nomPage = /^images\//.test(src) ? src.slice(7) : [...contenu.nouveaux].find(([, n]) => n.url === src)?.[0].slice(15);
    const nomActuel = cible ? cible.f.lire(...cible.cle) : nomPage;
    const bloc = !cible && image.closest("[data-bloc]");
    const garderTaille = (nouvelle) => { for (const p of soeurs()) { const f = fichier(p), t = f.lire("tailles")?.[nomPage]; if (t) { ecrireTaille(f, nomPage, null); ecrireTaille(f, nouvelle, t); } } };
    const remplacer = async () => {
      lacher();
      // « 2026.jpg » dans la liste des affiches, « photos/3.jpg » dans une page.
      const dossier = cible && ({ affiches: "affiches", photos: "photos", partenaires: "partenaires", dessinateurs: "dessinateurs", videos: "videos" })[nomDe(cible.f)] || "";
      const nouvelle = await choisirImage(dossier);
      if (!nouvelle || nouvelle === nomActuel) return;
      if (!cible) {
        const d = await decrire(nouvelle, soeurs().filter((p) => fichier(p).corps.includes(`(images/${encodeURI(nomActuel)})`) || fichier(p).corps.includes(`(images/${nomActuel})`)).map((p) => p.lang));
        if (d) changer(() => { garderTaille(nouvelle); for (const p of soeurs()) if (d[p.lang]) { const f = fichier(p); f.corps = f.corps.replace(/!\[[^\]]*\]\(images\/([^)\s]+)\)/g, (tout, i) => decodeURI(i) === nomActuel ? `![${d[p.lang]}](images/${encodeURI(nouvelle)})` : tout); } });
        return;
      }
      const { f, cle } = cible, k = cle.at(-1), parent = cle.slice(0, -1), objet = (g) => parent.length ? g.lire(...parent) : g.lire();
      const voisins = f.chemin.startsWith("contenu/") ? pages.filter((p) => p.cle === pages.find((q) => q.chemin === f.chemin).cle).filter((p) => fichier(p).lire(...cle) === nomActuel) : [];
      // « image » et « image_texte », ou « image » et « texte » dans une galerie.
      const phrase = `${k}_texte` in (objet(f) ?? {}) ? `${k}_texte` : f.chemin.startsWith("contenu/") && objet(f)?.texte !== undefined && objet(f).titre === undefined ? "texte" : "";
      const d = phrase ? await decrire(nouvelle, voisins.map((p) => p.lang)) : {};
      if (!d) return;
      changer(() => {
        garderTaille(dossier ? `${dossier}/${nouvelle}` : nouvelle);
        if (!voisins.length) return f.ecrire(cle, nouvelle);
        for (const p of voisins) { fichier(p).ecrire(cle, nouvelle); if (phrase) fichier(p).ecrire([...parent, phrase], d[p.lang]); }
      });
    };
    const lire = () => fichier().lire("tailles")?.[nomPage], ranger = (v) => {
      changer(() => { for (const p of soeurs()) ecrireTaille(fichier(p), nomPage, v); });
      const neuve = [...doc.querySelectorAll("main img")].find((i) => i.getAttribute("src") === image.getAttribute("src"));
      if (neuve) { neuve.scrollIntoView({ block: "nearest" }); choisirPhoto(neuve); }
    };
    // Ces images remplissent un dessin ou un défilé : leur taille vient de la page.
    const fixe = !nomPage || image.closest(".village, .defile, .envol, .pied"), petite = image.closest(".logos, .choix, .videos, .dessinateurs, .agenda, .journee");
    const mesure = () => { const { width: l, height: h } = image.getBoundingClientRect(), b = image.closest("picture")?.parentNode ?? image.parentNode, c = doc.defaultView.getComputedStyle(b); return { l, h, place: b.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) }; };
    /** La taille à écrire pour une largeur voulue, en pixels sur cet écran. */
    const enTaille = (largeur) => {
      const { l, h, place } = mesure();
      if (petite) { const x = Math.round(Math.max(40, Math.min(400, largeur))); return `${x}x${Math.round(x * h / l)}`; }
      const part = Math.round(Math.max(10, Math.min(100, largeur / place * 100)) / 5) * 5;
      return String(lire() ?? "").endsWith("centre") && part < 100 ? `${part} centre` : part;
    };
    const taille = fixe ? undefined : lire(), part = Math.round(mesure().l / mesure().place * 100);
    const pas = (k) => () => ranger(enTaille(petite ? mesure().l * k : mesure().l + mesure().place * (k > 1 ? .1 : -.1)));
    montrerOutils(image, [["Changer la photo", remplacer], !fixe && ["Plus petite", pas(1 / 1.2)], !fixe && (petite || part < 99) && ["Plus grande", pas(1.2)],
      !fixe && !petite && part < 99 && (String(taille).endsWith("centre") ? ["À gauche", () => ranger(parseInt(taille, 10))] : ["Au milieu", () => ranger(`${parseInt(enTaille(mesure().l), 10)} centre`)]),
      taille !== undefined && ["Taille d'origine", () => ranger(null)], ...(cible ? actionsListe(cible) : bloc ? actionsBloc(bloc, bloc) : [])]);
    if (!fixe) tirer(image, enTaille, ranger);
  }
  function ecrireTaille(f, image, v) {
    f.ecrire(["tailles", image], v);
    if (!Object.keys(f.lire("tailles") ?? {}).length) f.ecrire(["tailles"], null);
  }
  /** Le rond bleu au coin d'une image : on le tire pour changer la taille. */
  function tirer(image, enTaille, ranger) {
    poignee = doc.createElement("visuel-poignee");
    const ombre = poignee.attachShadow({ mode: "open" }), style = doc.createElement("style"), b = Object.assign(doc.createElement("button"), { type: "button", tabIndex: -1, title: "Tirez pour changer la taille" });
    style.textContent = STYLE_POIGNEE;
    b.setAttribute("aria-label", "Tirez pour changer la taille");
    ombre.append(style, b);
    doc.body.append(poignee);
    let depart = null, voulue = null;
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); depart = { x: e.clientX, l: image.getBoundingClientRect().width }; });
    b.addEventListener("pointermove", (e) => {
      if (!depart || Math.abs(e.clientX - depart.x) < 3) return;
      voulue = enTaille(depart.l + e.clientX - depart.x);
      image.style.cssText = styleTaille(voulue);
      placer();
    });
    b.addEventListener("pointerup", () => { depart = null; if (voulue !== null) ranger(voulue); });
    b.addEventListener("pointercancel", () => { depart = null; dessiner(); });
    placer();
  }

  return { montrer, lacher, oublier() { pile = []; dernier = contenu.photographier(); }, ouvrirPage: (p) => { page = p; }, get page() { return page; }, rendu };
}
