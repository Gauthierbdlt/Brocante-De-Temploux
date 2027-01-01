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
import { COMPTE_ESSAI, compteValable } from "./cloudflare/_worker.js/paiement.js";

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
  // Les mêmes calculs pour le serveur, la page du comité et sa version d'essai.
  for (const nom of ["regles", "paiement", "tableaux", "refus", "limite", "courrier", "modeles-courrier", "liste-places", "pdf", "confirmation", "application"]) {
    config.addPassthroughCopy({ [`cloudflare/_worker.js/${nom}.js`]: `style/${nom}.js` });
  }
  config.addPassthroughCopy({ "node_modules/pdf-lib/dist/pdf-lib.min.js": "style/pdf-lib.min.js" });
  config.addPassthroughCopy({ "node_modules/write-excel-file/bundle/write-excel-file.min.js": "style/write-excel-file.min.js" });
  // Pour administration.html : lire les réglages sans perdre leurs commentaires, et montrer un aperçu des textes.
  config.addPassthroughCopy({ "node_modules/yaml/browser": "style/yaml" });
  config.addPassthroughCopy({ "node_modules/markdown-it/dist/markdown-it.min.js": "style/markdown-it.min.js" });
  // En .js : beaucoup de serveurs ne reconnaissent pas .mjs.
  config.addPassthroughCopy({ "node_modules/qrcode-generator/dist/qrcode.mjs": "style/qrcode.js" });
  config.addWatchTarget("style");

  // « 21 & 22 août 2027 »
  const weekend = (edition, langue, avecAnnee = true) => {
    const debut = format(edition.samedi, langue, { day: "numeric" });
    const fin = format(edition.dimanche, langue, {
      day: "numeric", month: "long", ...(avecAnnee ? { year: "numeric" } : {}),
    });
    return `${debut} & ${fin}`;
  };
  config.addFilter("weekend", weekend);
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

  // Agenda : du plus proche au plus lointain, « samedi 1 mai 2027 », et les heures pour le fichier .ics.
  config.addFilter("parDate", (liste) => [...(liste || [])].sort((a, b) => jour(a.date) - jour(b.date) || String(a.debut || "").localeCompare(String(b.debut || ""))));
  config.addFilter("recentes", (liste, combien) => [...(liste || [])].sort((a, b) => jour(b.date) - jour(a.date)).slice(0, combien));
  // Le type et le poids d'un fichier à télécharger : « PDF, 260 Ko ». Un fichier absent arrête la construction.
  config.addFilter("poids", (fichier, langue) => {
    const chemin = path.join("contenu", fichier.includes("/") ? fichier : `documents/${fichier}`);
    if (!fs.existsSync(chemin)) throw new Error(`Document introuvable : ${chemin}`);
    const ko = fs.statSync(chemin).size / 1000, octet = langue === "fr" ? "o" : "B";
    const nombre = (n, decimales) => new Intl.NumberFormat(LOCALES[langue], { maximumFractionDigits: decimales }).format(n);
    return `${path.extname(chemin).slice(1).toUpperCase()}, ${ko >= 1000 ? `${nombre(ko / 1000, 1)} M` : `${nombre(ko, 0)} ${langue === "fr" ? "K" : "k"}`}${octet}`;
  });
  config.addFilter("jourLong", (d, langue) => format(d, langue, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  config.addFilter("heure", (h, langue) => langue === "fr" ? String(h).replace(/^0?(\d+):00$/, "$1 h").replace(/^0?(\d+):(\d\d)$/, "$1 h $2") : String(h));
  config.addFilter("heureUtc", (d, h) => {
    const vue = new Date(`${jour(d).toISOString().slice(0, 10)}T${h}:00Z`);
    const aBruxelles = new Date(`${vue.toLocaleString("sv-SE", { timeZone: "Europe/Brussels" }).replace(" ", "T")}Z`);
    return new Date(2 * vue - aBruxelles).toISOString().replace(/[-:]|\.\d+/g, "");
  });
  config.addFilter("texteIcs", (t) => String(t).replace(/[\\;,]/g, "\\$&").replace(/\s*\n\s*/g, " "));

  // Remplace {dates}, {jours}, {annee}, {precedente}, {numero}, {vendredi}, {samedi} et {dimanche} par ceux de reglages/edition.yml.
  // Avec une majuscule, {Vendredi} donne « Vendredi 20 août ».
  const completer = (texte = "", edition, langue) => {
    const debut = jour(edition.samedi);
    const long = (d) => format(d, langue, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
    const valeurs = {
      dates: weekend(edition, langue), jours: weekend(edition, langue, false),
      annee: String(debut.getUTCFullYear()), precedente: String(debut.getUTCFullYear() - 1), numero: String(edition.numero),
      vendredi: long(debut - 864e5), samedi: long(edition.samedi), dimanche: long(edition.dimanche),
    };
    return texte.replace(/\{(\p{L}+)\}/gu, (_, nom) => {
      const valeur = valeurs[nom.toLowerCase()];
      if (!valeur) throw new Error(`Mot inconnu entre accolades : {${nom}}. Mots possibles : ${Object.keys(valeurs).join(", ")}`);
      return /^\p{Lu}/u.test(nom) ? valeur[0].toUpperCase() + valeur.slice(1) : valeur;
    });
  };
  config.addFilter("completer", completer);

  // Remplace {prix_un_jour}, {prix_deux_jours}, {prix_chapiteau_un_jour} et {prix_chapiteau_deux_jours} par les prix de reglages/site.yml.
  const euros = (n, langue) => new Intl.NumberFormat(LOCALES[langue], { style: "currency", currency: "EUR", minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  const ecrirePrix = (texte = "", prix, langue) => texte.replace(/\{prix_(\w+)\}/g, (_, nom) => {
    if (!prix[nom]) throw new Error(`Prix inconnu entre accolades : {prix_${nom}}. Prix possibles : ${Object.keys(prix).map((n) => `{prix_${n}}`).join(", ")}`);
    return euros(prix[nom], langue);
  });
  config.addFilter("ecrirePrix", ecrirePrix);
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

  // Ce qu'il faut à style/site.js pour rédiger l'e-mail d'un formulaire.
  config.addFilter("modeleMail", (f, langue, edition, textes) => {
    const dire = (v) => (v && typeof v === "object" ? v[langue] ?? v.fr : v);
    const champs = f.champs.filter((c) => c.nom && c.type !== "case");
    return {
      etiquette: `${f.etiquette} ${jour(edition.samedi).getUTCFullYear()}`,
      objet: f.objet, langue: langue === "fr" ? "" : ` (${langue.toUpperCase()})`, deuxPoints: langue === "fr" ? " :" : ":",
      bonjour: dire(textes.mail_bonjour), debut: completer(dire(f.debut), edition, langue), fin: dire(textes.mail_fin),
      champs: champs.map((c) => ({ nom: c.nom, titre: completer(dire(c.dans_mail || c.titre), edition, langue), long: c.type === "textarea" })),
    };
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
    for (const nom of fs.readdirSync("contenu/images", { recursive: true })) {
      if (/\.(jpe?g|png|svg|webp)$/i.test(nom)) images.push(nom.replaceAll(path.sep, "/"));
    }
    fs.writeFileSync(path.join(dir.output, "version.json"), JSON.stringify(version));
    fs.writeFileSync(path.join(dir.output, "administration.json"), JSON.stringify({ ...version, fichiers, images: images.sort(), documents: fs.readdirSync("contenu/documents") }));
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
