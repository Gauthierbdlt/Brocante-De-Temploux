// Réglages techniques du site. Pour changer un texte, une date ou une photo,
// il n'y a rien à faire ici : voir le README.
import fs from "node:fs";
import path from "node:path";
import { load as lireYaml } from "js-yaml";
import { imageSizeFromFile } from "image-size/fromFile";

const LOCALES = { fr: "fr-BE", en: "en-GB", nl: "nl-BE" };
const jour = (d) => new Date(d);
const format = (d, langue, options) =>
  new Intl.DateTimeFormat(LOCALES[langue] || LOCALES.fr, { timeZone: "UTC", ...options }).format(jour(d));

export default function (config) {
  config.addDataExtension("yml", (contenu) => lireYaml(contenu));

  for (const dossier of ["images", "documents", "polices"]) {
    config.addPassthroughCopy({ [`contenu/${dossier}`]: dossier });
  }
  config.addPassthroughCopy({ style: "style" });
  config.addPassthroughCopy({ cloudflare: "/" });
  config.addPassthroughCopy({ "node_modules/pdf-lib/dist/pdf-lib.min.js": "style/pdf-lib.min.js" });
  config.addWatchTarget("style");

  // « 21 & 22 août 2027 »
  config.addFilter("weekend", (edition, langue, avecAnnee = true) => {
    const debut = format(edition.samedi, langue, { day: "numeric" });
    const fin = format(edition.dimanche, langue, {
      day: "numeric", month: "long", ...(avecAnnee ? { year: "numeric" } : {}),
    });
    return `${debut} & ${fin}`;
  });
  config.addFilter("annee", (d) => jour(d).getUTCFullYear());
  config.addFilter("jourDuMois", (d) => jour(d).getUTCDate());
  config.addFilter("iso", (d) => jour(d).toISOString().slice(0, 10));
  config.addFilter("mois", (d, langue) => format(d, langue, { month: "long" }));
  config.addFilter("ordinal", (n, langue) => {
    if (langue !== "en") return `${n}e`;
    const fin = n % 100 > 10 && n % 100 < 14 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
    return `${n}${fin}`;
  });
  config.addFilter("nombre", (n, langue) => new Intl.NumberFormat(LOCALES[langue]).format(n));

  // Cases du calendrier du mois : lundi en premier, null pour les cases vides.
  config.addFilter("calendrier", (d) => {
    const date = jour(d);
    const annee = date.getUTCFullYear();
    const mois = date.getUTCMonth();
    const vides = (new Date(Date.UTC(annee, mois, 1)).getUTCDay() + 6) % 7;
    const total = new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();
    return [...Array(vides).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  });
  config.addFilter("initialesJours", (langue) =>
    Array.from({ length: 7 }, (_, i) => format(Date.UTC(2024, 0, 1 + i), langue, { weekday: "narrow" })));

  // Choisit le texte dans la bonne langue, sinon le français.
  config.addFilter("tr", (valeur, langue) =>
    valeur && typeof valeur === "object" ? valeur[langue] ?? valeur.fr : valeur);

  config.addFilter("texteBrut", (html = "") =>
    html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim());
  // Texte simple : une ligne vide sépare deux paragraphes, [texte](page.html) fait un lien.
  config.addFilter("paragraphes", (texte = "") =>
    texte.trim().split(/\n\s*\n/).map((p) => `<p>${p.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')}</p>`).join(""));
  config.addFilter("json", (v) => JSON.stringify(v).replace(/</g, "\\u003c"));

  // Lien vers une page à partir de sa clé : {{ "camping" | lien(lang, collections.pages) }}
  const trouver = (pages, langue, cle) => {
    const page = pages.find((p) => p.data.lang === langue && p.data.cle === cle);
    if (!page) throw new Error(`Page introuvable : clé « ${cle} » en « ${langue} »`);
    return page;
  };
  config.addFilter("trouver", (cle, langue, pages) => trouver(pages, langue, cle));
  config.addFilter("lien", (cle, langue, pages) => trouver(pages, langue, cle).url.slice(1) || "index.html");

  // Place un point [latitude, longitude] sur le plan du village.
  config.addFilter("surPlan", ([latitude, longitude], o) =>
    [Math.round((longitude - o.longitude) * o.mx), Math.round((o.latitude - latitude) * o.my)]);

  // Le nom du fichier donne l'adresse : contenu/fr/camping.md devient camping.html.
  config.addGlobalData("eleventyComputed", {
    permalink: (data) =>
      data.lang ? `${path.basename(data.page.inputPath, path.extname(data.page.inputPath))}.html` : data.permalink,
  });

  config.addCollection("pages", (api) => api.getAll().filter((p) => p.data.lang && p.data.cle));

  // Images : largeur, hauteur et chargement différé ajoutés tout seuls. Une image absente arrête la construction.
  config.addTransform("images", async function (html) {
    if (!this.page.outputPath?.endsWith(".html")) return html;
    const balises = [...new Set(html.match(/<img [^>]*src="(?:images\/)[^>]*>/g) || [])];
    for (const balise of balises) {
      const nom = decodeURI(balise.match(/src="([^"]+)"/)[1]);
      const fichier = path.join("contenu", nom);
      if (!fs.existsSync(fichier)) throw new Error(`Image introuvable : ${fichier} (page ${this.page.inputPath})`);
      const { width, height } = await imageSizeFromFile(fichier);
      const extra = balise.includes("fetchpriority") || balise.includes("loading=") ? "" : ' loading="lazy"';
      html = html.replaceAll(balise, balise.replace("<img ", `<img width="${width}" height="${height}"${extra} decoding="async" `));
    }
    return html;
  });

  // Typographie : apostrophes courbes et espaces insécables, dans le texte seulement.
  config.addTransform("typographie", function (html) {
    if (!this.page.outputPath?.endsWith(".html")) return html;
    const francais = /<html lang="fr"/.test(html);
    return html.replace(/(<(script|style|textarea)[\s\S]*?<\/\2>)|>([^<]+)</g, (tout, bloc, _nom, texte) => {
      if (bloc || !texte) return tout;
      let t = texte.replace(/(\p{L})'(?=[\p{L}«“])/gu, "$1’").replace(/(\d) (€|m²|km|h\b)/g, "$1\u00a0$2");
      if (francais) t = t.replace(/ ([:;!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
      return `>${t}<`;
    });
  });

  // Après la construction : un lien vers une page ou un document absent arrête tout, avec un message clair.
  config.on("eleventy.after", ({ dir, results }) => {
    const casses = [];
    for (const { outputPath, inputPath, content } of results) {
      if (!outputPath?.endsWith(".html")) continue;
      for (const [, cible] of content.matchAll(/(?:href|src)="([^"#:?]+)(?:#[^"]*)?"/g)) {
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
