// Montre une page du site telle qu'elle sera, avec les modifications pas encore publiées.
// Les vrais modèles (dossier modeles) tournent ici, dans le navigateur. Chaque texte venu d'un fichier est entouré de signes
// invisibles qui disent d'où il vient : l'éditeur (administration-page.js) sait ainsi quoi changer quand on clique dessus.
import { creerFiltres, redimensionner, retirerLiens } from "./filtres.js";
import { estImage } from "./administration-contenu.js";

// Signes réservés : début, séparation et fin d'un texte ; début, séparation et fin d'un mot entre accolades.
const [A, B, C, D, E, F] = ["\uE000", "\uE001", "\uE002", "\uE003", "\uE004", "\uE005"];
const SIGNES = /\uE000\d+(?:\uE001|(?=\uE002))|\uE002|\uE003[^\uE004]*\uE004|\uE005/g;
const nettoyer = (t) => t.replace(SIGNES, "");
// Ces valeurs choisissent, calculent ou relient : elles ne sont pas des textes de la page.
const PAS_UN_TEXTE = /^(cle|layout|lang|public|lien|lien_2|page|genre|signe|categorie|jours|fichier|formulaire|blocs|blocs_avant|plan_genres|guide_pdf|guide_photo|date|debut|fin|samedi|dimanche|jusqu_au|telephone_lien|adresse_web|adresse_projet|site_officiel|facebook|depot|couleur|source_carte)$/;
const LANGUES = ["fr", "nl", "en"];
export const enBlocs = (texte) => String(texte).trim().split(/\n\s*\n/);

export function creerRendu({ sources, contenu, pages }) {
  const md = window.markdownit({ html: true });
  const filtres = creerFiltres({ mot: (nom, valeur) => `${D}${nom}${E}${valeur}${F}` });
  Object.assign(filtres, { poids: (fichier) => fichier.split(".").pop().toUpperCase(), compteEssai: () => false });
  const env = new window.nunjucks.Environment([{ getSource: (nom) => ({ src: sources.modeles[nom], path: nom, noCache: false }) }], { autoescape: true });
  for (const [nom, faire] of Object.entries(filtres)) env.addFilter(nom, faire);

  let cibles = []; // ce que veut dire chaque numéro : { f, cle }
  const noter = (f, cle) => cibles.push({ f, cle }) - 1;
  const signer = (v, f, cle, nom) => {
    if (typeof v === "string") {
      if (!v.trim() || PAS_UN_TEXTE.test(nom)) return v;
      return estImage(nom) ? `${v}${A}${noter(f, cle)}${C}` : `${A}${noter(f, cle)}${B}${v}${C}`;
    }
    if (Array.isArray(v)) return PAS_UN_TEXTE.test(nom) ? v : v.map((x, i) => signer(x, f, [...cle, i], nom));
    if (!v || typeof v !== "object") return v;
    const copie = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, signer(x, f, [...cle, k], LANGUES.includes(k) ? nom : k)]));
    // Une traduction absente montre le français. Si on la change, c'est la traduction qui s'écrit.
    if (typeof v.fr === "string" && v.fr.trim()) for (const l of LANGUES) if (v[l] == null) copie[l] = signer(v.fr, f, [...cle, l], nom);
    return copie;
  };

  /** Le grand texte d'une page. Chaque bloc porte ses lignes, pour retrouver ce qu'on change. */
  function corps(f) {
    const site = contenu.fichier("reglages/site.yml").lire();
    const avecMots = f.corps.replace(/\]\([^)]*\)|\{(adresse_\w+)\}/g, (tout, nom) => nom && site[nom] ? `${D}${nom}${E}${site[nom]}${F}` : tout);
    const jetons = md.parse(filtres.ecrirePrix(avecMots, site.prix, langue(f)), {});
    for (const t of jetons) {
      if (!t.map) continue;
      if (t.type === "html_block") t.content = `<div data-bloc="${t.map}" data-html>${t.content}</div>\n`;
      else if (t.level === 0 && t.nesting >= 0) t.attrSet("data-bloc", t.map.join(","));
      else if (t.type === "list_item_open" && t.level === 1) t.attrSet("data-point", t.map.join(","));
      else if (t.type === "tr_open") t.attrSet("data-rang", String(t.map[0]));
    }
    return md.renderer.render(jetons, md.options, {});
  }
  const langue = (f) => pages.find((p) => p.chemin === f.chemin)?.lang ?? "fr";

  /** Rend { classe, corps, cibles } : le contenu de <body>, prêt à afficher, et la liste des textes. */
  function rendre(page) {
    cibles = [];
    const reglages = { ...sources.donnees };
    for (const f of contenu.tous()) {
      const nom = /^reglages\/(\w+)\.(yml|json)$/.exec(f.chemin);
      if (nom) reglages[nom[1]] = nom[2] === "json" ? f.donnees : ["edition", "annonce"].includes(nom[1]) ? f.lire() : signer(f.lire() ?? [], f, [], nom[1]);
    }
    const a = contenu.fichier("reglages/annonce.yml");
    reglages.annonce = { ...a.lire(), texte: signer(a.lire("texte"), a, ["texte"], "texte") };
    const liste = pages.map((p) => {
      const f = contenu.fichier(p.chemin);
      return { url: p.adresse === "index.html" ? "/" : `/${p.adresse}`, inputPath: p.chemin, content: "", data: { ...signer(f.lire(), f, [], ""), lang: p.lang, chemin: p.chemin } };
    });
    const ici = liste.find((p) => p.data.chemin === page.chemin), f = contenu.fichier(page.chemin);
    const brut = env.render(ici.data.layout ?? "page.njk", { ...reglages, ...ici.data, page: { url: ici.url, inputPath: ici.inputPath }, collections: { pages: liste }, content: f.corps.trim() ? corps(f) : "", apercu_editeur: true });
    const cachees = liste.filter((p) => p.data.cachee && p !== ici).map((p) => p.url.slice(1));
    const doc = new DOMParser().parseFromString(redimensionner(retirerLiens(brut, cachees), f.lire("tailles")), "text/html");
    for (const s of doc.querySelectorAll("script, dialog")) s.remove();
    reperer(doc);
    return { classe: doc.body.className, langue: page.lang, corps: doc.body, cibles };
  }

  /** Transforme les signes invisibles en attributs : data-texte, data-image, data-mot. */
  function reperer(doc) {
    for (const e of doc.body.querySelectorAll("*")) {
      delete e.dataset?.texte; // un vrai attribut du site, sans usage ici
      for (const { name, value } of [...e.attributes]) {
        if (!/[\uE000-\uE005]/.test(value)) continue;
        const numero = /\uE000(\d+)/.exec(value)?.[1];
        if (e.localName === "img" && numero && name === "src") e.dataset.image = numero;
        if (e.localName === "img" && numero && name === "alt") e.dataset.description = numero;
        e.setAttribute(name, nettoyer(value));
      }
      if (e.localName === "img") {
        const nom = decodeURI(e.getAttribute("src") ?? "").replace(/^images\//, "");
        if (contenu.nouveaux.has(`contenu/images/${nom}`)) e.setAttribute("src", contenu.url(nom));
        if (!e.hasAttribute("loading")) e.setAttribute("loading", "lazy");
      }
      const href = e.localName === "a" && e.getAttribute("href");
      if (href && /%7B\w+%7D/i.test(href)) {
        e.dataset.source = decodeURI(href); // l'adresse telle qu'elle est écrite : mailto:{adresse_general}
        e.setAttribute("href", e.dataset.source.replace(/\{(\w+)\}/g, (tout, nom) => contenu.fichier("reglages/site.yml").lire(nom) ?? tout));
      }
    }
    const textes = [], marche = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    while (marche.nextNode()) if (/[\uE000-\uE005]/.test(marche.currentNode.data)) textes.push(marche.currentNode);
    let ouvert = null;
    for (const t of textes) {
      // Coupe le texte à chaque signe, et garde les morceaux entre les signes.
      const morceaux = t.data.split(/(\uE000\d+\uE001|\uE002|\uE003[^\uE004]*\uE004[^\uE005]*\uE005)/);
      const noeuds = [];
      for (const m of morceaux) {
        if (m[0] === A) ouvert = { numero: m.slice(1, -1), premier: noeuds.length, texte: t };
        else if (m === C) {
          if (ouvert?.texte === t) {
            const dedans = noeuds.splice(ouvert.premier), s = doc.createElement("span");
            s.dataset.texte = ouvert.numero;
            s.append(...dedans);
            noeuds.push(s);
          } else if (ouvert) plusieurs(ouvert.premierNoeud, t, ouvert.numero);
          ouvert = null;
        } else if (m[0] === D) {
          const [, nom, valeur] = /^\uE003([^\uE004]*)\uE004([^\uE005]*)/.exec(m), s = doc.createElement("span");
          s.dataset.mot = nom;
          s.contentEditable = "false";
          s.textContent = valeur;
          noeuds.push(s);
        } else if (m) noeuds.push(doc.createTextNode(m));
      }
      if (ouvert?.texte === t) ouvert.premierNoeud = { parent: t.parentNode, avant: t };
      // Un texte seul dans sa balise : c'est la balise qui se change, sans « span » en plus.
      const pleins = noeuds.filter((n) => n.nodeType === 1 || n.data.trim());
      if (t.parentNode.childNodes.length === 1 && pleins.length === 1 && pleins[0].dataset?.texte) {
        t.parentNode.dataset.texte = pleins[0].dataset.texte;
        noeuds.splice(0, noeuds.length, ...pleins[0].childNodes);
      }
      // t reste en place, vide, pour que « plusieurs » le retrouve.
      t.before(...noeuds);
      t.data = "";
    }
    for (const t of textes) t.remove();
  }
  /** Un texte de plusieurs paragraphes, ou avec des liens : chaque paragraphe se change à part. */
  function plusieurs(debut, fin, numero) {
    const portee = fin.ownerDocument.createRange();
    portee.setStartBefore(debut.avant);
    portee.setEndAfter(fin);
    let haut = portee.commonAncestorContainer;
    if (haut.nodeType === 3) haut = haut.parentNode;
    const dans = (n) => { while (n.parentNode !== haut) n = n.parentNode; return n; };
    if (debut.parent === haut || fin.parentNode === haut) { haut.dataset.texte = numero; if (haut.localName === "p") haut.dataset.paragraphe = 0; return; }
    let n = dans(debut.avant), i = 0;
    for (const dernier = dans(fin); n; n = n.nextSibling) {
      if (n.nodeType === 1) { n.dataset.texte = numero; n.dataset.paragraphe = i++; }
      if (n === dernier) break;
    }
  }
  return { rendre, md, filtres };
}
