// Écrit les guides en LaTeX à partir des textes du site, puis en fait des PDF dans contenu/documents.
// « npm run guides ». Il faut XeLaTeX (voir README.md). Sur GitHub, .github/workflows/guides.yml le fait tout seul.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import MarkdownIt from "markdown-it";
import { load as yaml } from "js-yaml";
import { creerFiltres } from "../style/filtres.js";

const ici = import.meta.dirname, racine = path.join(ici, "..");
const lire = (f) => fs.readFileSync(path.join(racine, f), "utf8"), reglage = (n) => yaml(lire(`reglages/${n}.yml`));
const site = reglage("site"), edition = reglage("edition"), plan = reglage("plan"), horaires = reglage("horaires"), textes = reglage("textes"), fond = JSON.parse(lire("reglages/plan_fond.json"));
const F = creerFiltres(), langues = { fr: "french", en: "british", nl: "dutch,shorthands=off" };
const mots = {
  sommaire: { fr: "Sommaire", en: "Contents", nl: "Inhoud" },
  prix: { fr: "Les prix", en: "Prices", nl: "De prijzen" },
  edition: { fr: (n) => `${n}\\ieme{} édition, Temploux`, en: (n) => `${F.ordinal(n, "en")} edition, Temploux`, nl: (n) => `${n}e editie, Temploux` },
  legende: { fr: "Les numéros renvoient à la liste des lieux utiles.", en: "The numbers refer to the list of useful places.", nl: "De nummers verwijzen naar de lijst met nuttige plaatsen." },
  ligne: { fr: "La dernière version de ce guide est toujours sur le site :", en: "The latest version of this guide is always on the website:", nl: "De laatste versie van deze gids staat altijd op de site:" },
};
const adresseSite = site.mode_projet ? site.adresse_projet : site.adresse_web;
const COULEURS = { entree: "encre", lieux: "teinte4", wc: "teinte1", manger: "teinte0", parking: "teinte3" };

// ---------- Du texte du site au LaTeX ----------
const SPECIAUX = { "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "%": "\\%", "&": "\\&", "#": "\\#", $: "\\$", _: "\\_", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}", "'": "’", "²": "\\textsuperscript{2}", "★": "$\\star$", "\u202f": "\\,", "\u00a0": "~" };
const tex = (t) => String(t).replace(/(\d) (?=(h|m|km|m²|€|uur|a\.m\.|p\.m\.)(?![\p{L}\d]))/gu, "$1\u00a0").replace(/[\\{}%&#$_~^'²★\u202f\u00a0]/g, (c) => SPECIAUX[c]);
const lien = (adresse, texte) => adresse === "#plan-interactif" ? `\\hyperref[plan]{${texte}}`
  : `\\href{${new URL(adresse, adresseSite).href.replace(/[%#&]/g, "\\$&")}}{${texte}}`;
const md = new MarkdownIt();
function enLigne(jetons) {
  const liens = [];
  return jetons.map((j) => {
    switch (j.type) {
      case "text": return tex(j.content);
      case "softbreak": return " ";
      case "hardbreak": return "\\\\ ";
      case "strong_open": return "\\textbf{";
      case "em_open": return "\\emph{";
      case "strong_close": case "em_close": return "}";
      case "link_open": liens.push(j.attrGet("href")); return "\u0001";
      case "link_close": return "\u0002";
      case "image": return `\\photo{../contenu/${decodeURI(j.attrGet("src"))}}{${tex(j.content)}}`;
      default: throw new Error(`Mise en forme non prévue dans les guides : ${j.type}`);
    }
  }).join("").replace(/\u0001([^\u0002]*)\u0002/g, (_, t) => lien(liens.shift(), t));
}
const phrase = (t) => enLigne(md.parseInline(String(t), {})[0].children);
function blocs(texte) {
  let s = "", rangee = [], cellule = false, entete = false;
  for (const j of md.parse(texte, {})) {
    switch (j.type) {
      case "heading_open": s += "\n\\section{"; break;
      case "heading_close": s += "}\n"; break;
      case "paragraph_open": break;
      case "paragraph_close": s += j.hidden ? "" : "\n\n"; break;
      case "bullet_list_open": s += "\\begin{itemize}\n"; break;
      case "bullet_list_close": s += "\\end{itemize}\n\n"; break;
      case "ordered_list_open": s += "\\begin{enumerate}\n"; break;
      case "ordered_list_close": s += "\\end{enumerate}\n\n"; break;
      case "list_item_open": s += "\\item "; break;
      case "list_item_close": s += "\n"; break;
      case "table_open": s += "\u0003"; break;
      case "tr_open": rangee = []; break;
      case "th_open": case "td_open": cellule = true; entete = j.type === "th_open"; break;
      case "th_close": case "td_close": cellule = false; break;
      case "tr_close": if (rangee.some(Boolean)) s += `${rangee.map((c, i) => (i && !entete ? c : `\\textbf{${c}}`)).join(" & ")} \\\\\n`; s = s.replace("\u0003", tableau(rangee.length)); break;
      case "table_close": s += "\\bottomrule\n\\end{longtable}\n\n"; break;
      case "thead_open": case "thead_close": case "tbody_open": case "tbody_close": break;
      case "inline": if (cellule) rangee.push(enLigne(j.children)); else s += enLigne(j.children); break;
      case "html_block": break;
      default: throw new Error(`Mise en page non prévue dans les guides : ${j.type}`);
    }
  }
  return s;
}
const LARGEURS = { 2: [0.27, 0.7], 3: [0.27, 0.36, 0.31] };
const tableau = (n) => `\\begin{longtable}{@{}${(LARGEURS[n] ?? Array(n).fill(0.92 / n)).map((l) => `L{${l}\\textwidth}`).join("")}@{}}\n\\toprule\n`;

// ---------- Le plan du village, dessiné en traits ----------
// « M10 20L30 40l5 5z » devient « (10,20) -- (30,40) -- ++(5,5) -- cycle ».
function trait(d) {
  let s = "";
  for (const [, lettre, nombres] of d.matchAll(/([MLlz])([^MLlz]*)/g)) {
    const n = nombres.match(/-?[\d.]+/g) ?? [];
    if (lettre === "z") s += " -- cycle";
    for (let i = 0; i < n.length; i += 2) s += `${lettre === "M" && !i ? " " : " -- "}${lettre === "l" ? "++" : ""}(${n[i]},${n[i + 1]})`;
  }
  return s;
}
function carte(page, lang) {
  const [x, y, l, h] = fond.cadre, e = 156 / l, traits = (style, d) => `\\draw[${style}] ${trait(d)};`;
  const lieux = plan.lieux.filter((g) => !page.plan_genres || page.plan_genres.includes(g.genre));
  const fixes = page.plan_sans_zones ? [] : Object.values(fond.circuits).map((c) => F.surPlan([c.latitude, c.longitude], fond.origine));
  // Deux numéros au même endroit s'écartent ; un trait les relie à leur vraie place.
  let n = 0;
  const points = lieux.flatMap((g) => g.points.map((p) => { const [a, b] = F.surPlan(p.ou, fond.origine); return { n: ++n, genre: g.genre, p, a, b, x: a, y: b }; }));
  for (let tour = 0; tour < 300; tour++) for (const p of points) {
    for (const q of [...points, ...fixes.map(([a, b]) => ({ x: a, y: b, fixe: true }))]) {
      if (q === p) continue;
      const dx = p.x - q.x || 0.1, dy = p.y - q.y || 0.1 * p.n, d = Math.hypot(dx, dy), manque = (q.fixe ? 74 : 64) - d;
      if (manque > 0) { p.x += dx / d * manque / 2; p.y += dy / d * manque / 2; }
    }
  }
  const dessin = [
    `\\clip (${x},${y}) rectangle (${x + l},${y + h});`, `\\fill[fond] (${x},${y}) rectangle (${x + l},${y + h});`,
    `\\fill[filet!55] ${trait(fond.batiments)};`,
    ...["chemin", "rue", "grande"].flatMap((genre) => fond.rues.filter((r) => r.genre === genre).map((r) => traits(`filet!80!encre!${genre === "chemin" ? 45 : 70},line width=${{ chemin: 0.3, rue: 0.7, grande: 2 }[genre]}pt`, r.trace))),
    ...Object.entries(fond.circuits).map(([z, c]) => traits(`teinte${page.plan_sans_zones ? 0 : plan.zones[z].couleur},line width=2.6pt,line cap=round,line join=round`, c.trace)),
    // Avec les zones, leurs rues sont dans le tableau sous le plan : les écrire aussi sur le plan le rendrait illisible.
    ...fond.noms.filter((r) => page.plan_sans_zones || /Nivelles|Rhisnes/.test(r.nom)).map((r) => `\\node[rotate=${-r.angle},font=\\fontsize{6.2}{7}\\selectfont\\itshape,text=encre,inner sep=0pt] at (${r.x},${r.y}) {${tex(r.nom)}};`),
    ...points.filter((p) => Math.hypot(p.x - p.a, p.y - p.b) > 12).map((p) => `\\draw[${COULEURS[p.genre]},line width=.5pt] (${p.a},${p.b}) circle[radius=6] -- (${p.x.toFixed(1)},${p.y.toFixed(1)});`),
    ...(page.plan_sans_zones ? [] : Object.entries(fond.circuits).map(([z], i) => `\\node[fill=teinte${plan.zones[z].couleur},text=surteinte${plan.zones[z].couleur},draw=white,font=\\bfseries\\footnotesize,minimum size=4.6mm,inner sep=.6pt] at (${fixes[i]}) {${z}};`)),
    ...points.map((p) => `\\node[circle,fill=${COULEURS[p.genre]},draw=white,line width=.4pt,text=white,font=\\bfseries\\fontsize{6.4}{7}\\selectfont,minimum size=4mm,inner sep=0pt] at (${p.x.toFixed(1)},${p.y.toFixed(1)}) {${p.n}};`),
  ];
  const tr = (v) => tex(F.tr(v, lang)), pt = plan.textes;
  let s = `\\needspace{115mm}\n\\section{${phrase(page.plan_titre)}}\\label{plan}\n\\noindent\\begin{tikzpicture}[x=${e}mm,y=-${e}mm]\n\\pgfsetxvec{\\pgfpoint{${e}mm}{0mm}}\\pgfsetyvec{\\pgfpoint{0mm}{-${e}mm}}\n${dessin.join("\n")}\n\\end{tikzpicture}\n\n{\\small ${mots.legende[lang]} ${tr(pt.source)} © OpenStreetMap.}\n`;
  if (!page.plan_sans_zones) {
    s += `\n\\subsection{${tr(pt.titre_zones)}}\n{\\small\\begin{longtable}{@{}L{.07\\textwidth}L{.34\\textwidth}L{.53\\textwidth}@{}}\n\\toprule\n`
      + Object.entries(fond.circuits).map(([z]) => { const i = plan.zones[z]; return `\\zone{${i.couleur}}{${z}} & ${tex(i.rue)} & ${tr(i.limites)}.${i.note ? ` \\emph{${tr(i.note)}.}` : ""}${i.a_confirmer ? ` \\emph{${tr(pt.confirmer)}.}` : ""} \\\\`; }).join("\n") + "\n\\bottomrule\n\\end{longtable}}\n";
  }
  s += `\n\\subsection{${tr(pt.titre_lieux)}}\n\\begin{multicols}{2}\\raggedcolumns\\raggedright\\small\n` + lieux.map((g) => `{\\bfseries\\normalsize\\color{${COULEURS[g.genre]}}${tr(g.titre)}}\\nopagebreak\n\\begin{itemize}[leftmargin=7mm,labelsep=2mm,topsep=0pt]\n`
    + points.filter((p) => p.genre === g.genre).map(({ n, p }) => `\\item[\\numero{${COULEURS[g.genre]}}{${n}}] ${tr(p.titre)}${p.texte ? `. ${tr(p.texte)}` : ""}`).join("\n") + "\n\\end{itemize}\n").join("\n") + "\\end{multicols}\n";
  return s;
}

// ---------- Un guide ----------
const pagesDe = (lang) => fs.readdirSync(path.join(racine, "contenu", lang)).filter((f) => f.endsWith(".md")).map((f) => {
  const [, entete, corps] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(lire(`contenu/${lang}/${f}`).replaceAll("\r\n", "\n"));
  const mettre = (t) => F.ecrirePrix(t, site.prix, lang).replace(/\{(adresse_\w+)\}/g, (_, nom) => site[nom]);
  return { ...yaml(mettre(entete)), adresse: f.replace(/\.md$/, ".html"), brut: corps, corps: mettre(corps) };
});
function guide(page, lang, pages) {
  const tr = (v) => tex(F.tr(v, lang)), dates = tex(F.weekend(edition, lang)), section = (t) => `\n\\section{${phrase(t)}}\n`;
  const etapes = (liste) => liste.map((e) => `\\etape{${phrase(e.quand)}}{${phrase(e.titre)}}{${phrase(e.texte)}}`).join("\n") + "\n";
  const morceaux = {
    essentiel: () => `\\begin{essentiel}{${phrase(page.essentiel_titre)}}\n\\renewcommand{\\arraystretch}{1.35}\\begin{tabular}{@{}L{.36\\linewidth}L{.58\\linewidth}@{}}\n${page.essentiel.map((e) => `\\textbf{${phrase(e.titre)}} & ${phrase(e.texte)} \\\\`).join("\n")}\n\\end{tabular}\n\\end{essentiel}\n\\vspace{6mm}{\\large\\bfseries ${mots.sommaire[lang]}\\par}\\vspace{1mm}\n\\makeatletter\\@starttoc{toc}\\makeatother\n\\vfill{\\small ${mots.ligne[lang]}\\\\ \\href{${adresseSite}${page.adresse}}{${tex((adresseSite + page.adresse).replace("https://", ""))}}\\par}\n\\clearpage\n`,
    "deux-temps": () => section(page.etapes_titre) + etapes(page.etapes) + section(page.deroule_titre) + etapes(page.deroule),
    journee: () => section(F.tr(textes.programme_jours, lang))
      + (edition.programme_confirme ? "" : edition.programme_affiche >= F.annee(edition.samedi) ? `\\emph{${tr(textes.programme_provisoire)}}\n\n` : `\\emph{${tr(textes.programme_passe)} ${edition.programme_affiche}${lang === "fr" ? "." : ""} ${tr(textes.programme_attente)}}\n\n`)
      + ["samedi", "dimanche"].map((j) => `\\subsection{${tr(textes[j])}}\n{\\small\\begin{longtable}{@{}L{.2\\textwidth}L{.77\\textwidth}@{}}\n\\toprule\n`
        + horaires[j].map((a) => `\\textcolor{rouge}{${a.debut ? tex(F.heure(a.debut, lang)) + (a.fin ? `~-- ${tex(F.heure(a.fin, lang))}` : "") : tr(a.quand)}} & \\textbf{${tr(a.titre)}}. \\emph{${tr(a.lieu)}.} ${tr(a.texte)} \\\\`).join("\n") + "\n\\bottomrule\n\\end{longtable}}\n").join("\n"),
    cocher: () => "\\needspace{62mm}" + section(page.cocher_titre) + `\\begin{multicols}{2}\\raggedright\n\\begin{itemize}[leftmargin=7mm,labelsep=2.5mm,itemsep=5pt]\n${page.cocher.map((c) => `\\cocher{${phrase(c.texte)}}`).join("\n")}\n\\end{itemize}\n\\end{multicols}\n`,
    plan: () => carte(page, lang),
    faq: () => section(page.faq_titre) + pages.find((p) => p.cle === "faq").questions[page.faq_theme].liste.map((q) => `\\needspace{3\\baselineskip}\\textbf{${phrase(q.question)}}\\\\${blocs(q.reponse)}`).join("\n"),
  };
  const avant = (page.blocs_avant ?? []).map((b) => morceaux[b]?.() ?? "").join("\n"), apres = (page.blocs ?? []).map((b) => morceaux[b]?.() ?? "").join("\n");
  // Les prix : le tableau de la page des réservations, qui suit les prix du site.
  const tarifs = page.cle === "brocanteur" && pages.find((p) => p.cle === "reservations");
  const rang = tarifs && tarifs.brut.split(/\n\s*\n/).findIndex((b) => b.startsWith("|") && b.includes("{prix_"));
  const prix = tarifs && rang >= 0 ? section(mots.prix[lang]) + tarifs.corps.split(/\n\s*\n/).filter((b, i) => i === rang || (i === rang - 2 && b.startsWith("**"))).map(blocs).join("\n") : "";
  return `% Fichier écrit par composer.mjs à partir du site : changez le texte sur le site, pas ici.
\\documentclass[11pt]{article}
\\usepackage{guide}
\\usepackage[${langues[lang]}]{babel}
\\newcommand{\\leTitre}{${phrase(page.titre)}}
\\newcommand{\\lesDates}{${tex(site.nom)}, ${dates}}
\\hypersetup{pdftitle={${tex(page.titre)}},pdfauthor={${tex(site.nom)}},pdflang={${lang}}}
\\begin{document}
\\couverture{../contenu/images/${page.guide_photo}}{${phrase(page.titre)}}{${phrase(page.intro)}}{${dates}}{${mots.edition[lang](edition.numero)}}
${avant}
${blocs(page.corps)}
${prix}
${apres}
\\end{document}
`.replace(/\n{3,}/g, "\n\n");
}

for (const lang of Object.keys(langues)) {
  const pages = pagesDe(lang);
  for (const page of pages.filter((p) => p.guide_pdf)) {
    const nom = page.guide_pdf.replace(/\.pdf$/, ""), fichier = path.join(ici, `${nom}.tex`), texte = guide(page, lang, pages);
    fs.writeFileSync(fichier, texte);
    const sortie = path.join(ici, "sortie");
    fs.mkdirSync(sortie, { recursive: true });
    try {
      execFileSync("latexmk", ["-g", "-xelatex", "-interaction=nonstopmode", "-halt-on-error", "-outdir=sortie", `${nom}.tex`], { cwd: ici, stdio: "pipe", env: { ...process.env, SOURCE_DATE_EPOCH: "1800000000", FORCE_SOURCE_DATE: "1" } });
    } catch (e) { throw new Error(`${nom}.tex ne se compose pas :\n${String(e.stdout).split("\n").filter((l, i, t) => l.startsWith("!") || t[i - 1]?.startsWith("!") || /^l\.\d/.test(l)).join("\n")}`); }
    fs.copyFileSync(path.join(sortie, `${nom}.pdf`), path.join(racine, "contenu/documents", `${nom}.pdf`));
    console.log(`contenu/documents/${nom}.pdf`);
  }
}
