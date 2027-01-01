// Les calculs dont se servent les modèles : dates, langues, prix, liens. Le même fichier sert deux fois :
// à la construction du site (eleventy.config.js) et dans administration.html, qui montre les pages avant de les publier.
export const LOCALES = { fr: "fr-BE", en: "en-GB", nl: "nl-BE" };
const jour = (d) => new Date(d);
const format = (d, langue, options) =>
  new Intl.DateTimeFormat(LOCALES[langue] || LOCALES.fr, { timeZone: "UTC", ...options }).format(jour(d));


/** mot : comment écrire la valeur d'un mot entre accolades. L'éditeur s'en sert pour le reconnaître dans la page. */
export function creerFiltres({ mot = (nom, valeur) => valeur } = {}) {
  const filtres = {}, filtre = (nom, faire) => { filtres[nom] = faire; };

  // « 21 & 22 août 2027 »
  const weekend = (edition, langue, avecAnnee = true) => {
    const debut = format(edition.samedi, langue, { day: "numeric" });
    const fin = format(edition.dimanche, langue, {
      day: "numeric", month: "long", ...(avecAnnee ? { year: "numeric" } : {}),
    });
    return `${debut} & ${fin}`;
  };
  filtre("weekend", weekend);
  filtre("annee", (d) => jour(d).getUTCFullYear());
  filtre("jourDuMois", (d) => jour(d).getUTCDate());
  filtre("iso", (d) => jour(d).toISOString().slice(0, 10));
  filtre("mois", (d, langue) => format(d, langue, { month: "long" }));
  filtre("ordinal", (n, langue) => {
    if (langue !== "en") return `${n}e`;
    const fin = n % 100 > 10 && n % 100 < 14 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
    return `${n}${fin}`;
  });
  filtre("nombre", (n, langue) => new Intl.NumberFormat(LOCALES[langue]).format(n));

  // Cases du calendrier du mois : lundi en premier, null pour les cases vides.
  filtre("calendrier", (d) => {
    const date = jour(d);
    const annee = date.getUTCFullYear();
    const mois = date.getUTCMonth();
    const vides = (new Date(Date.UTC(annee, mois, 1)).getUTCDay() + 6) % 7;
    const total = new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();
    return [...Array(vides).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  });
  filtre("initialesJours", (langue) =>
    Array.from({ length: 7 }, (_, i) => format(Date.UTC(2024, 0, 1 + i), langue, { weekday: "narrow" })));

  // Choisit le texte dans la bonne langue, sinon le français.
  filtre("tr", (valeur, langue) =>
    valeur && typeof valeur === "object" ? valeur[langue] ?? valeur.fr : valeur);

  // Agenda : du plus proche au plus lointain, « samedi 1 mai 2027 », et les heures pour le fichier .ics.
  filtre("parDate", (liste) => [...(liste || [])].sort((a, b) => jour(a.date) - jour(b.date) || String(a.debut || "").localeCompare(String(b.debut || ""))));
  filtre("recentes", (liste, combien) => [...(liste || [])].sort((a, b) => jour(b.date) - jour(a.date)).slice(0, combien));
  filtre("jourLong", (d, langue) => format(d, langue, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  filtre("heure", (h, langue) => langue === "fr" ? String(h).replace(/^0?(\d+):00$/, "$1 h").replace(/^0?(\d+):(\d\d)$/, "$1 h $2") : String(h));
  filtre("heureUtc", (d, h) => {
    const vue = new Date(`${jour(d).toISOString().slice(0, 10)}T${h}:00Z`);
    const aBruxelles = new Date(`${vue.toLocaleString("sv-SE", { timeZone: "Europe/Brussels" }).replace(" ", "T")}Z`);
    return new Date(2 * vue - aBruxelles).toISOString().replace(/[-:]|\.\d+/g, "");
  });
  filtre("texteIcs", (t) => String(t).replace(/[\\;,]/g, "\\$&").replace(/\s*\n\s*/g, " "));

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
      return mot(nom, /^\p{Lu}/u.test(nom) ? valeur[0].toUpperCase() + valeur.slice(1) : valeur);
    });
  };
  filtre("completer", completer);

  // Remplace {prix_un_jour}, {prix_deux_jours}, {prix_chapiteau_un_jour} et {prix_chapiteau_deux_jours} par les prix de reglages/site.yml.
  const euros = (n, langue) => new Intl.NumberFormat(LOCALES[langue], { style: "currency", currency: "EUR", minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  const ecrirePrix = (texte = "", prix, langue) => texte.replace(/\{prix_(\w+)\}/g, (_, nom) => {
    if (!prix[nom]) throw new Error(`Prix inconnu entre accolades : {prix_${nom}}. Prix possibles : ${Object.keys(prix).map((n) => `{prix_${n}}`).join(", ")}`);
    return mot(`prix_${nom}`, euros(prix[nom], langue));
  });
  filtre("ecrirePrix", ecrirePrix);
  // Ce qu'il faut à style/site.js pour rédiger l'e-mail d'un formulaire.
  filtre("modeleMail", (f, langue, edition, textes) => {
    const dire = (v) => (v && typeof v === "object" ? v[langue] ?? v.fr : v);
    const champs = f.champs.filter((c) => c.nom && c.type !== "case");
    return {
      etiquette: `${f.etiquette} ${jour(edition.samedi).getUTCFullYear()}`,
      objet: f.objet, langue: langue === "fr" ? "" : ` (${langue.toUpperCase()})`, deuxPoints: langue === "fr" ? " :" : ":",
      bonjour: dire(textes.mail_bonjour), debut: completer(dire(f.debut), edition, langue), fin: dire(textes.mail_fin),
      champs: champs.map((c) => ({ nom: c.nom, titre: completer(dire(c.dans_mail || c.titre), edition, langue), long: c.type === "textarea" })),
    };
  });

  filtre("texteBrut", (html = "") =>
    html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim());
  // Texte simple : une ligne vide sépare deux paragraphes, [texte](page.html) fait un lien.
  filtre("paragraphes", (texte = "") =>
    texte.trim().split(/\n\s*\n/).map((p) => `<p>${p.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')}</p>`).join(""));
  filtre("json", (v) => JSON.stringify(v).replace(/</g, "\\u003c"));

  // Lien vers une page à partir de sa clé : {{ "camping" | lien(lang, collections.pages) }}
  const trouver = (pages, langue, cle) => {
    const page = pages.find((p) => p.data.lang === langue && p.data.cle === cle);
    if (!page) throw new Error(`Page introuvable : clé « ${cle} » en « ${langue} »`);
    return page;
  };
  filtre("trouver", (cle, langue, pages) => trouver(pages, langue, cle));
  filtre("lien", (cle, langue, pages) => trouver(pages, langue, cle).url.slice(1) || "index.html");

  // Place un point [latitude, longitude] sur le plan du village.
  filtre("surPlan", ([latitude, longitude], o) =>
    [Math.round((longitude - o.longitude) * o.mx), Math.round((o.latitude - latitude) * o.my)]);

  // Les pages que les visiteurs voient, dans une liste de clés. « cachee: true » en haut d'une page la cache.
  filtre("visibles", (cles, langue, pages) => cles.filter((cle) => !trouver(pages, langue, cle).data.cachee));
  return filtres;
}

/** Retire les liens vers les pages cachées : une carte ou un bouton disparaît, un lien dans une phrase devient du texte. */
export function retirerLiens(html, adresses) {
  for (const a of adresses) {
    const lien = `<a (?=[^>]*href="${a.replaceAll(".", "\\.")}(?:#[^"]*)?")[^>]*>(?:(?!</a>)[\\s\\S])*</a>`;
    html = html.replace(new RegExp(`<(li|p)(?: [^>]*)?>\\s*${lien}\\s*</\\1>`, "g"), "")
      .replace(new RegExp(lien, "g"), (tout) => /^<a [^>]*class="[^"]*(bouton|rond)|<svg/.test(tout) ? "" : tout.replace(/^<a [^>]*>|<\/a>$/g, ""));
  }
  return html;
}

/** La taille choisie pour une image, en CSS. 50 : la moitié de la place ; "50 centre" : au milieu ; "120x80" : en pixels. */
export function styleTaille(taille) {
  const [, l, h] = /^(\d{1,4})x(\d{1,4})$/.exec(taille) ?? [];
  if (l) return `width:${l}px;height:${h}px;max-width:100%`;
  const [, part, centre] = /^(\d{1,3})( centre)?$/.exec(taille) ?? [];
  return part ? `width:${Math.min(100, part)}%;height:auto;max-width:100%${centre ? ";margin-inline:auto" : ""}` : "";
}
/** Applique les tailles d'une page (« tailles » en haut de son fichier) à ses images, hors en-tête et pied de page. */
export function redimensionner(html, tailles) {
  if (!tailles || !Object.keys(tailles).length) return html;
  return html.replace(/<main[\s\S]*<\/main>/, (main) => main.replace(/<img ([^>]*?src="images\/([^"]+)")/g, (balise, reste, src) => {
    const nom = decodeURI(src.replace(/\uE000\d+\uE002/g, "")), style = Object.hasOwn(tailles, nom) && styleTaille(tailles[nom]); // sans les signes de l'éditeur
    return style ? `<img style="${style}" ${reste}` : balise;
  }));
}
