// Réglages techniques du site. Pour changer un texte, une date ou une photo,
// il n'y a rien à faire ici : voir le README.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { load as lireYaml } from "js-yaml";
import { imageSizeFromFile } from "image-size/fromFile";
import { estTexte } from "./cloudflare/_worker.js/fichiers.js";
import sharp from "sharp";
import { creerFiltres, LOCALES, redimensionner, retirerLiens } from "./style/filtres.js";
import { COMPTE_ESSAI, compteValable } from "./cloudflare/_worker.js/paiement.js";

export default function (config) {
  config.addDataExtension("yml", (contenu) => lireYaml(contenu));

  for (const dossier of ["images", "documents", "polices"]) {
    config.addPassthroughCopy({ [`contenu/${dossier}`]: dossier });
  }
  config.addPassthroughCopy({ style: "style" });
  config.addPassthroughCopy({ cloudflare: "/" });
  // Les mêmes calculs pour le serveur, la page du comité et sa version d'essai.
  for (const nom of ["regles", "paiement", "tableaux", "refus", "limite", "courrier", "modeles-courrier", "liste-places", "pdf", "confirmation", "agenda", "application"]) {
    config.addPassthroughCopy({ [`cloudflare/_worker.js/${nom}.js`]: `style/${nom}.js` });
  }
  config.addPassthroughCopy({ "node_modules/pdf-lib/dist/pdf-lib.min.js": "style/pdf-lib.min.js" });
  config.addPassthroughCopy({ "node_modules/write-excel-file/bundle/write-excel-file.min.js": "style/write-excel-file.min.js" });
  // Pour administration.html : lire les réglages sans perdre leurs commentaires, et montrer un aperçu des textes.
  config.addPassthroughCopy({ "node_modules/yaml/browser": "style/yaml" });
  config.addPassthroughCopy({ "node_modules/markdown-it/dist/markdown-it.min.js": "style/markdown-it.min.js" });
  config.addPassthroughCopy({ "node_modules/nunjucks/browser/nunjucks.min.js": "style/nunjucks.min.js" });
  // En .js : beaucoup de serveurs ne reconnaissent pas .mjs.
  config.addPassthroughCopy({ "node_modules/qrcode-generator/dist/qrcode.mjs": "style/qrcode.js" });
  // Le plan et les numéros de maison, pour donner une adresse aux places.
  for (const nom of ["plan_fond", "maisons"]) config.addPassthroughCopy({ [`reglages/${nom}.json`]: `style/${nom}.json` });
  config.addWatchTarget("style");

  // Les dates, les langues et les prix : style/filtres.js, partagé avec administration.html.
  const filtres = creerFiltres(), { ecrirePrix } = filtres;
  for (const [nom, faire] of Object.entries(filtres)) config.addFilter(nom, faire);
  // Le type et le poids d'un fichier à télécharger : « PDF, 260 Ko ». Un fichier absent arrête la construction.
  config.addFilter("poids", (fichier, langue) => {
    const chemin = path.join("contenu", fichier.includes("/") ? fichier : `documents/${fichier}`);
    if (!fs.existsSync(chemin)) throw new Error(`Document introuvable : ${chemin}`);
    const ko = fs.statSync(chemin).size / 1000, octet = langue === "fr" ? "o" : "B";
    const nombre = (n, decimales) => new Intl.NumberFormat(LOCALES[langue], { maximumFractionDigits: decimales }).format(n);
    return `${path.extname(chemin).slice(1).toUpperCase()}, ${ko >= 1000 ? `${nombre(ko / 1000, 1)} M` : `${nombre(ko, 0)} ${langue === "fr" ? "K" : "k"}`}${octet}`;
  });
  config.addPreprocessor("prix", "md", ({ site, lang }, texte) => ecrirePrix(texte, site.prix, lang));

  // Remplace {adresse_general} et {adresse_reservation} par celles de reglages/site.yml, avant la mise en page du texte.
  config.addPreprocessor("adresses", "md", ({ site }, texte) =>
    texte.replace(/\{(adresse_\w+)\}/g, (_, nom) => {
      if (!site[nom]) throw new Error(`Adresse inconnue entre accolades : {${nom}}. Adresses possibles : {adresse_general}, {adresse_reservation}`);
      return site[nom];
    }));

  // Le logo du PDF de confirmation, sur le fond clair de son en-tête.
  config.addAsyncShortcode("logoPdf", async () => {
    const { data, info } = await sharp("contenu/images/logo/logo-horizontal.png").flatten({ background: "#e3f3f4" }).resize(480).jpeg({ quality: 82 }).toBuffer({ resolveWithObject: true });
    return JSON.stringify({ jpeg: data.toString("base64"), largeur: info.width, hauteur: info.height });
  });

  // Vrai pour le compte inventé. Un autre compte doit avoir des chiffres de contrôle justes.
  config.addFilter("compteEssai", (compte) => {
    if (compte === COMPTE_ESSAI) return true;
    if (!compteValable(String(compte))) throw new Error(`Le compte « ${compte} » de reglages/paiement.yml n'est pas un IBAN correct. Recopiez-le depuis un relevé bancaire.`);
    return false;
  });

  // Newsletters : les messageries ne lisent que les styles écrits dans chaque balise et les adresses complètes.
  config.addFilter("miseEnPageMail", (html, base) => {
    const titres = "font-family:Titres,'Trebuchet MS',Arial,sans-serif;color:#2b1b33;";
    const styles = {
      h2: `margin:36px 0 12px;${titres}font-size:24px;line-height:1.2;font-weight:700;`,
      p: "margin:0 0 16px;", ul: "margin:0 0 16px;padding:0 0 0 22px;", ol: "margin:0 0 16px;padding:0 0 0 22px;",
      li: "margin:0 0 8px;", strong: "color:#2b1b33;", a: "color:#a51f15;word-break:break-word;overflow-wrap:anywhere;",
    };
    return html
      .replace(/<thead>[\s\S]*?<\/thead>\s*/g, "")
      // Un lien en gras, seul sur sa ligne, devient un bouton.
      .replace(/<p><strong><a href="([^"]+)">([^<]+)<\/a><\/strong><\/p>/g, (_, lien, texte) =>
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td bgcolor="#cf2a1e" style="border-radius:99px;background:#cf2a1e;"><a href="${lien}" style="display:inline-block;padding:15px 28px;border-radius:99px;color:#ffffff;font-weight:700;line-height:1.2;text-decoration:none;">${texte}</a></td></tr></table>`)
      .replace(/<p>(<img [^>]+>)<\/p>/g, (_, image) =>
        image.replace("<img ", '<img width="536" style="display:block;width:100%;max-width:536px;height:auto;margin:0 0 20px;border:0;border-radius:20px;" '))
      .replace(/<table>/g, '<table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f1f8" style="margin:0 0 20px;border-radius:20px;background:#f4f1f8;">')
      .replace(/<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>/g, '<tr><td class="quand" width="150" valign="top" style="padding:12px 8px 12px 20px;color:#2b1b33;font-weight:700;">$1</td><td class="quoi" valign="top" style="padding:12px 20px 12px 8px;">')
      .replace(/<(h2|p|ul|ol|li|strong|a)(?=[ >])(?![^>]*style=)/g, (_, balise) => `<${balise} style="${styles[balise]}"`)
      .replace(/(href|src)="(?!https?:|mailto:|tel:|#)([^"]+)"/g, `$1="${base}$2"`);
  });

  // Le nom du fichier donne l'adresse : contenu/fr/camping.md devient camping.html.
  config.addGlobalData("eleventyComputed", {
    permalink: (data) =>
      data.lang ? `${path.basename(data.page.inputPath, path.extname(data.page.inputPath))}.html` : data.permalink,
  });

  // Sur un aperçu Cloudflare, les newsletters montrent les photos de cet aperçu, pas celles du site en ligne.
  const { CF_PAGES_URL, CF_PAGES_BRANCH } = process.env;
  config.addGlobalData("adresse_apercu", CF_PAGES_URL && CF_PAGES_BRANCH !== "main" ? `${CF_PAGES_URL}/` : "");

  config.addCollection("pages", (api) => api.getAll().filter((p) => p.data.lang && p.data.cle));

  // Les newsletters, celles des exposants d'abord, en français, néerlandais puis anglais.
  config.addCollection("newsletters", (api) => {
    const rang = ({ data }) => (data.public === "exposants" ? 0 : 3) + ["fr", "nl", "en"].indexOf(data.lang);
    return api.getFilteredByGlob("contenu/newsletters/*.md").sort((a, b) => rang(a) - rang(b));
  });

  // Images : largeur, hauteur et chargement différé ajoutés tout seuls. Une image absente arrête la construction.
  // Chaque photo est aussi copiée en WebP, en deux tailles : le navigateur prend la plus légère qui suffit.
  // Les newsletters gardent les fichiers d'origine, que toutes les messageries savent lire.
  const legeres = new Map();
  const alleger = (fichier, largeur) => {
    const cle = `${fichier} ${fs.statSync(fichier).mtimeMs}`;
    if (!legeres.has(cle)) {
      legeres.set(cle, (async () => {
        const versions = [];
        for (const l of largeur > 480 ? [480, Math.min(largeur, 1600)] : [largeur]) {
          const nom = `legeres/${path.relative("contenu/images", fichier).replaceAll(path.sep, "/").replace(/\.(\w+)$/, "-$1")}-${l}.webp`;
          fs.mkdirSync(path.dirname(path.join("dist", nom)), { recursive: true });
          await sharp(fichier).rotate().resize(l).webp({ quality: 76 }).toFile(path.join("dist", nom));
          versions.push(`${encodeURI(nom)} ${l}w`);
        }
        return versions.join(", ");
      })());
    }
    return legeres.get(cle);
  };
  config.addTransform("images", async function (html) {
    if (!this.page.outputPath?.endsWith(".html")) return html;
    const newsletter = html.includes('name="base-newsletter"');
    const balises = [...new Set(html.match(/<img [^>]*src="(?:images\/)[^>]*>/g) || [])];
    for (const balise of balises) {
      const nom = decodeURI(balise.match(/src="([^"]+)"/)[1]);
      const fichier = path.join("contenu", nom);
      if (!fs.existsSync(fichier)) throw new Error(`Image introuvable : ${fichier} (page ${this.page.inputPath})`);
      const { width, height } = await imageSizeFromFile(fichier);
      const immediate = balise.includes("fetchpriority") || balise.includes("loading=");
      const extra = immediate ? "" : ' loading="lazy"';
      // sizes : la place que prend l'image. « auto » la mesure tout seul pour les images différées.
      const tailles = immediate ? "(max-width: 760px) 100vw, 1100px" : "auto, (max-width: 760px) 100vw, 480px";
      const webp = !newsletter && /\.(jpe?g|png)$/i.test(nom) ? ` srcset="${await alleger(fichier, width)}" sizes="${tailles}"` : "";
      html = html.replaceAll(balise, balise.replace("<img ", `<img width="${width}" height="${height}"${webp}${extra} decoding="async" `));
    }
    return html;
  });

  // Les pages cachées (« cachee: true ») : plus aucun lien n'y mène.
  let cachees = [];
  config.addCollection("cachees", (api) => {
    const liste = api.getAll().filter((p) => p.data.lang && p.data.cachee);
    cachees = liste.map((p) => `${path.basename(p.inputPath, path.extname(p.inputPath))}.html`);
    return liste;
  });
  config.addTransform("cachees", function (html) {
    return this.page.outputPath?.endsWith(".html") ? retirerLiens(html, cachees) : html;
  });

  // Les images agrandies ou réduites depuis administration.html (« tailles » en haut d'une page).
  let tailles = new Map();
  config.addCollection("tailles", (api) => {
    const liste = api.getAll().filter((p) => p.data.lang && p.data.tailles);
    tailles = new Map(liste.map((p) => [p.inputPath, p.data.tailles]));
    return liste;
  });
  config.addTransform("tailles", function (html) {
    return this.page.outputPath?.endsWith(".html") ? redimensionner(html, tailles.get(this.page.inputPath)) : html;
  });

  // Typographie : apostrophes courbes et espaces insécables, dans le texte seulement.
  config.addTransform("typographie", function (html) {
    if (!this.page.outputPath?.endsWith(".html")) return html;
    const francais = /<html lang="fr"/.test(html);
    return html.replace(/(<(script|style|textarea)[\s\S]*?<\/\2>)|>([^<]+)(?=<)/g, (tout, bloc, _nom, texte) => {
      if (bloc || !texte) return tout;
      let t = texte.replace(/(\p{L})'(?=[\p{L}«“])/gu, "$1’").replace(/(\d) (€|m²|km|h\b)/g, "$1\u00a0$2");
      if (francais) t = t.replace(/ ([:;!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
      return `>${t}`;
    });
  });

  // administration.html part de ces deux fichiers : la version en ligne, et les textes tels qu'ils sont publiés.
  config.on("eleventy.after", ({ dir }) => {
    const git = (...mots) => { try { return execFileSync("git", mots, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
    const version = {
      commit: process.env.CF_PAGES_COMMIT_SHA || git("rev-parse", "HEAD"),
      branche: process.env.CF_PAGES_BRANCH || git("rev-parse", "--abbrev-ref", "HEAD"),
      depot: lireYaml(fs.readFileSync("reglages/site.yml", "utf8")).depot,
    };
    const fichiers = {}, images = [];
    for (const dossier of ["reglages", ...["fr", "en", "nl", "newsletters"].map((d) => `contenu/${d}`)]) {
      for (const nom of fs.readdirSync(dossier)) {
        const chemin = `${dossier}/${nom}`;
        if (!estTexte(chemin)) continue;
        const octets = fs.readFileSync(chemin);
        fichiers[chemin] = { sha: createHash("sha1").update(`blob ${octets.length}\0`).update(octets).digest("hex"), texte: octets.toString("utf8") };
      }
    }
    // Pour montrer les pages avant de les publier, l'éditeur a besoin des modèles et des réglages qu'il ne change pas.
    const modeles = {}, donnees = {};
    for (const nom of fs.readdirSync("modeles", { recursive: true })) {
      if (nom.endsWith(".njk") && nom !== "newsletter.njk") modeles[nom.replaceAll(path.sep, "/")] = fs.readFileSync(path.join("modeles", nom), "utf8");
    }
    for (const nom of fs.readdirSync("reglages")) {
      if (nom.endsWith(".yml") && !estTexte(`reglages/${nom}`)) donnees[nom.slice(0, -4)] = lireYaml(fs.readFileSync(`reglages/${nom}`, "utf8"));
    }
    for (const nom of fs.readdirSync("contenu/images", { recursive: true })) {
      if (/\.(jpe?g|png|svg|webp)$/i.test(nom)) images.push(nom.replaceAll(path.sep, "/"));
    }
    fs.writeFileSync(path.join(dir.output, "version.json"), JSON.stringify(version));
    fs.writeFileSync(path.join(dir.output, "administration.json"), JSON.stringify({ ...version, fichiers, modeles, donnees, images: images.sort(), documents: fs.readdirSync("contenu/documents") }));
  });

  // Après la construction : un lien vers une page ou un document absent arrête tout, avec un message clair.
  config.on("eleventy.after", ({ dir, results }) => {
    const casses = [];
    for (const { outputPath, inputPath, content } of results) {
      if (!outputPath?.endsWith(".html")) continue;
      // Dans une newsletter, les adresses sont complètes : on retire le début pour vérifier la page.
      const base = content.match(/<meta name="base-newsletter" content="([^"]+)">/)?.[1];
      for (const [, cible] of (base ? content.replaceAll(`="${base}`, '="') : content).matchAll(/(?:href|src)="([^"#:?]+)(?:#[^"]*)?"/g)) {
        if (!fs.existsSync(path.join(dir.output, decodeURI(cible)))) casses.push(`${cible} (dans ${inputPath})`);
      }
    }
    if (casses.length) throw new Error(`Liens cassés :\n${[...new Set(casses)].join("\n")}`);
  });

  return {
    dir: { input: "contenu", includes: "../modeles", data: "../reglages", output: "dist" },
    markdownTemplateEngine: false,
    htmlTemplateEngine: "njk",
  };
}
