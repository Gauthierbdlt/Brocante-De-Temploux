// Page administration.html : le comité change le site sans toucher aux fichiers.
// administration-contenu.js lit et réécrit les fichiers, administration-carte.js dessine le plan,
// cloudflare/_worker.js/site.js enregistre le tout sur GitHub. Mode d'emploi : ADMINISTRATION.md.
import { ouvrirServeur } from "./reservations-serveur.js";
import { estImage, ouvrirContenu, verifier } from "./administration-contenu.js";
import { enTrace, mesurer, ouvrirCarte, versCarte, versTerre } from "./administration-carte.js";
import { creerEditeur, JAMAIS_CACHEES } from "./administration-page.js";

const $ = (s, ou = document) => ou.querySelector(s);
const $$ = (s, ou = document) => [...ou.querySelectorAll(s)];
/** el("p", { className: "aide" }, "texte", autreElement) */
const el = (balise, proprietes, ...contenu) => {
  const e = Object.assign(document.createElement(balise), proprietes);
  e.append(...contenu.flat().filter((c) => c != null && c !== false && c !== ""));
  return e;
};
const { serveur, groupes, pages: toutesPages, newsletters } = JSON.parse($("#reglages").textContent);
for (const p of [...toutesPages, ...newsletters]) p.chemin = p.chemin.replace(/^\.\//, "");
for (const p of toutesPages) p.adresse = p.adresse.slice(1) || "index.html";
const adresses = new Set([...toutesPages.map((p) => p.adresse), "brocante.ics", "newsletters.html"]);
const LANGUES = [["fr", "Français"], ["nl", "Néerlandais"], ["en", "Anglais"]];
const SESSION = "comite-jeton"; // la même connexion que comite.html
const zone = $("[data-contenu]"), erreur = $(".comite-erreur");

let contenu, sources, editeurPage;
let essai = true;
let jeton = "";
let vue = "page";
const R = (nom) => contenu.fichier(`reglages/${nom}.yml`);
const NOMS = {
  actualites: "Actualités", horaires: "Programme des deux jours", textes: "Petits textes du site",
  dates: "Dates et éditions", evenements: "Évènements", annonce: "Annonce", infos: "Contact et prix", pages: "Textes des pages", affiches: "Affiches",
  images: "Images des pages", photos: "Galerie photos", partenaires: "Partenaires", dessinateurs: "Dessinateurs", videos: "Vidéos", lieux: "Points de vente et lieux", zones: "Zones",
};

// ---------- Petits outils ----------
let minuterie;
function dire(texte) {
  const p = $(".comite-message");
  $("span", p).textContent = texte;
  p.hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { p.hidden = true; }, 7000);
}
const jourLong = (v) => new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(v));
const bouton = (texte, action, classe = "bouton clair petit") => el("button", { type: "button", className: classe, textContent: texte, onclick: action });
const aide = (...texte) => el("p", { className: "aide" }, ...texte);
const versVue = (nom, texte) => el("a", { href: `#${nom}`, textContent: texte, onclick: (e) => { e.preventDefault(); ouvrir(nom); } });
const titre = (texte, ...reste) => el("div", { className: "comite-barre" }, el("h2", {}, texte), ...reste);

/** Une question dans une fenêtre. « lire » rend la réponse, ou lance une erreur à montrer. Rend null si la personne ferme. */
function demander({ titre: t, corps, oui, lire = () => true }) {
  const d = $("[data-question]"), f = $("form", d);
  $("h2", d).textContent = t;
  $("[data-question-contenu]", d).replaceChildren(...[corps].flat());
  $("[data-question-oui]", d).textContent = oui;
  $(".erreur", d).textContent = "";
  return new Promise((ok) => {
    let reponse = null;
    f.onsubmit = (e) => {
      e.preventDefault();
      try { reponse = lire(); d.close(); } catch (x) { $(".erreur", d).textContent = x.message; }
    };
    d.addEventListener("close", () => ok(reponse), { once: true });
    d.showModal();
  });
}

// ---------- Champs ----------
let numero = 0;
function champ({ titre: t, valeur, change, type = "text", choix, indication, long, moitie, ...reste }) {
  const id = `c${++numero}`;
  if (type === "checkbox") {
    const c = el("input", { type, id, checked: Boolean(valeur), onchange: (e) => { change(e.target.checked); marquer(); } });
    return el("div", { className: "champ" }, el("label", { className: "comite-radio", htmlFor: id }, c, ` ${t}`), indication && aide(indication));
  }
  const c = choix ? el("select", { id }, choix.map(([v, nom]) => new Option(nom, v, false, String(v) === String(valeur ?? "")))) : el(long ? "textarea" : "input", { id, value: String(valeur ?? "").replace(/\n$/, ""), ...(long ? { rows: Math.min(10, Math.max(3, Math.ceil(String(valeur ?? "").length / 70) + 1)) } : { type }), ...reste });
  c.addEventListener("input", () => {
    const v = c.value;
    change(type === "number" ? (v === "" ? null : Number(v)) : v);
    marquer();
  });
  if (type === "url") c.type = "text", c.inputMode = "url", c.addEventListener("change", () => { if (/^www\./.test(c.value.trim())) { c.value = `https://${c.value.trim()}`; c.dispatchEvent(new Event("input")); } });
  if (indication) c.setAttribute("aria-describedby", `${id}-aide`);
  return el("div", { className: `champ${moitie ? " moitie" : ""}` }, el("label", { htmlFor: id }, t), c, indication && el("p", { className: "aide", id: `${id}-aide` }, indication));
}
/** Un texte en trois langues : le français d'abord, les traductions repliées. */
function langues(f, cle, t, { long = false, indication = "Si une traduction est vide, le site montre le texte français." } = {}) {
  const v = f.lire(...cle), lire = (l) => typeof v === "object" ? v?.[l] : l === "fr" ? v : "";
  const ecrire = (l) => (x) => {
    if (typeof f.lire(...cle) === "string") f.ecrire(cle, { fr: f.lire(...cle) });
    f.ecrire([...cle, l], x, l === "fr");
    resume.textContent = etat();
  };
  const etat = () => {
    const w = f.lire(...cle), manque = LANGUES.slice(1).filter(([l]) => !w?.[l]).map(([, nom]) => nom.toLowerCase());
    return `Traductions${manque.length && w?.fr ? ` (${manque.join(" et ")} à écrire)` : ""}`;
  };
  const resume = el("summary", {}, etat());
  return el("div", { className: "admin-langues" },
    champ({ titre: t, valeur: lire("fr"), change: ecrire("fr"), long }),
    el("details", {}, resume, aide(indication), LANGUES.slice(1).map(([l, nom]) => champ({ titre: `${t}, en ${nom.toLowerCase()}`, valeur: lire(l), change: ecrire(l), long, lang: l }))));
}
/** L'image actuelle et un bouton pour la changer. « dossier » : là où le nom du fichier est écrit sans dossier. */
function champImage({ titre: t = "Image", valeur, change, dossier = "", retirable = false }) {
  const boite = el("div", { className: "champ admin-image" });
  const montrer = (v) => {
    const chemin = v && (dossier ? `${dossier}/${v}` : v);
    boite.replaceChildren(el("span", { className: "admin-etiquette" }, t), v ? el("img", { src: contenu.url(chemin), alt: "" }) : aide("Aucune image."),
      el("p", { className: "boutons" }, bouton(v ? "Changer l'image" : "Choisir une image", async () => {
        const choisie = await choisirImage(dossier);
        if (choisie) { change(choisie); montrer(choisie); marquer(); }
      }), v && retirable && bouton("Retirer l'image", () => { change(""); montrer(""); marquer(); }, "lien-efface")));
  };
  montrer(valeur);
  return boite;
}
const champLien = (o) => {
  const c = champ({ titre: "Lien", type: "url", indication: "Une page du site, par exemple camping.html, ou une adresse complète.", ...o });
  $("input", c).setAttribute("list", "pages-du-site");
  return c;
};

const champPage = (f, cle, valeur) => champ({ titre: "Page à ouvrir, facultative", valeur, choix: [["", "Aucune"], ...toutesPages.filter((p) => p.lang === "fr").map((p) => [p.cle, p.titre])], change: (v) => f.ecrire(cle, v) });
/** Un lien vers une page du site, un document ou un autre site. Rend { texte, adresse }, ou null. */
function demanderLien({ lang, texte = "", adresse = "", seulement = false }) {
  const connue = toutesPages.some((p) => p.adresse === adresse);
  return demander({ titre: adresse ? "Changer le lien" : "Ajouter un lien", oui: adresse ? "Changer" : "Ajouter", corps: [!seulement && el("div", { className: "champ" }, el("label", { htmlFor: "l-texte" }, "Texte du lien"), el("input", { id: "l-texte", value: texte })),
    el("div", { className: "champ" }, el("label", { htmlFor: "l-page" }, "Page du site"), el("select", { id: "l-page" }, new Option("Un autre site", ""), toutesPages.filter((p) => p.lang === lang || p.adresse === adresse).map((p) => new Option(p.titre, p.adresse, false, p.adresse === adresse)))),
    el("div", { className: "champ" }, el("label", { htmlFor: "l-adresse" }, "Ou l'adresse d'un autre site"), el("input", { id: "l-adresse", inputMode: "url", placeholder: "https://", value: connue ? "" : adresse }))].filter(Boolean),
  lire: () => {
    const t = seulement ? "" : $("#l-texte").value.trim().replace(/[[\]]/g, ""), cible = $("#l-page").value || $("#l-adresse").value.trim().replace(/^www\./, "https://www.");
    if (!seulement && !t) throw new Error("Écrivez le texte du lien.");
    if (!$("#l-page").value && cible !== adresse && !/^(https?:\/\/|mailto:|tel:)[^\s()]+$/.test(cible)) throw new Error("Choisissez une page, ou écrivez une adresse qui commence par https://");
    if (!cible) throw new Error("Choisissez une page, ou écrivez une adresse.");
    return { texte: t, adresse: cible };
  } });
}
/** Un PDF pris sur l'appareil. Rend { titre, nom }, ou null. */
function choisirPdf() {
  return new Promise((ok) => {
    const entree = el("input", { type: "file", accept: "application/pdf" });
    entree.addEventListener("cancel", () => ok(null));
    entree.addEventListener("change", () => {
      const [x] = entree.files;
      if (x?.size > 2_900_000) { dire("Ce PDF est trop lourd. Le maximum est de 2,9 Mo."); return ok(null); }
      const t = x?.name.replace(/\.pdf$/i, "");
      ok(x ? { titre: t.replace(/[[\]]/g, ""), nom: contenu.garder("documents", t, "pdf", x) } : null);
    });
    entree.click();
  });
}

// ---------- Images ----------
/** Réduit la photo et la rend lisible partout : JPEG, ou PNG si elle a un fond transparent. */
async function preparerImage(fichier, maximum = 1600) {
  const image = await createImageBitmap(fichier, { imageOrientation: "from-image" }).catch(() => null);
  if (!image) throw new Error("Cette image ne peut pas être lue. Enregistrez-la en JPEG ou en PNG, puis réessayez.");
  const k = Math.min(1, maximum / Math.max(image.width, image.height));
  const toile = el("canvas", { width: Math.round(image.width * k), height: Math.round(image.height * k) }), c = toile.getContext("2d");
  c.drawImage(image, 0, 0, toile.width, toile.height);
  const transparente = /png|webp|gif|svg/.test(fichier.type) && c.getImageData(0, 0, toile.width, toile.height).data.some((v, i) => i % 4 === 3 && v < 250);
  if (!transparente) { c.globalCompositeOperation = "destination-over"; c.fillStyle = "#fff"; c.fillRect(0, 0, toile.width, toile.height); }
  const blob = await new Promise((ok) => toile.toBlob(ok, transparente ? "image/png" : "image/jpeg", .84));
  if (blob.size > 2_900_000) return preparerImage(fichier, maximum * .7);
  return { blob, extension: transparente ? "png" : "jpg" };
}
/** Rend le nom de l'image : dans « dossier », ou avec son dossier si « dossier » est vide. */
function choisirImage(dossier, nomVoulu = "") {
  const d = $("[data-choix-image]"), entree = $("[data-fichier-image]", d);
  $(".erreur", d).textContent = "";
  entree.value = "";
  const possibles = [...contenu.images].filter((i) => dossier ? i.startsWith(`${dossier}/`) && !i.slice(dossier.length + 1).includes("/") : !/^(logo|partenaires|newsletter)\//.test(i));
  return new Promise((ok) => {
    let choix = null;
    const prendre = (i) => { choix = dossier ? i.slice(dossier.length + 1) : i; d.close(); };
    $("[data-deja]", d).replaceChildren(...possibles.map((i) => el("li", {}, el("button", { type: "button", title: i, ariaLabel: `Choisir ${i}`, onclick: () => prendre(i) }, el("img", { src: contenu.url(i), alt: "", loading: "lazy" })))));
    entree.onchange = async () => {
      if (!entree.files[0]) return;
      try {
        const { blob, extension } = await preparerImage(entree.files[0]);
        const nom = contenu.garder(dossier || "ajouts", nomVoulu || entree.files[0].name.replace(/\.\w+$/, ""), extension, blob);
        choix = dossier ? nom : `ajouts/${nom}`;
        d.close();
      } catch (e) { $(".erreur", d).textContent = e.message; }
    };
    d.addEventListener("close", () => ok(choix), { once: true });
    d.showModal();
    d.scrollTop = 0;
  });
}

// ---------- Listes ----------
/** Une liste de fiches repliées. elements : ce que montre chaque fiche ; formulaire(objet, rang) : ses champs. */
function listeDe(f, cle, { nom, resume, formulaire, ouvert = null, ordre = true, confirmer = false }) {
  const boite = el("ol", { className: "admin-liste" });
  const dessiner = (aOuvrir) => {
    const objets = f.lire(...cle) ?? [];
    boite.replaceChildren(...objets.map((o, i) => {
      const { image, titre: t, detail } = resume(o);
      const tete = el("summary", {}, image && el("img", { src: contenu.url(image), alt: "", loading: "lazy" }), el("span", {}, el("strong", {}, t || "Sans titre"), detail && el("small", {}, detail)));
      const actions = el("p", { className: "boutons admin-actions" },
        ordre && i > 0 && bouton("Monter", () => { f.deplacer(cle, i, -1); marquer(); dessiner(i - 1); }),
        ordre && i < objets.length - 1 && bouton("Descendre", () => { f.deplacer(cle, i, 1); marquer(); dessiner(i + 1); }),
        bouton("Retirer", async () => {
          if (confirmer && !await demander({ titre: `Retirer ${nom} ?`, corps: el("p", {}, `« ${t || "Sans titre"} » disparaîtra du site quand vous publierez.`), oui: "Retirer" })) return;
          f.retirer(cle, i); marquer(); dessiner();
        }, "lien-efface"));
      const d = el("details", { open: i === aOuvrir });
      let rempli = false;
      const remplir = () => { if (!rempli) { rempli = true; d.append(el("div", { className: "formulaire admin-champs" }, formulaire(o, i, [...cle, i]), actions)); } };
      d.append(tete);
      d.addEventListener("toggle", () => {
        if (d.open) return remplir();
        const r = resume(f.lire(...cle, i) ?? {}); // le titre a pu changer
        $("strong", tete).textContent = r.titre || "Sans titre";
        if (r.image && $("img", tete)) $("img", tete).src = contenu.url(r.image);
      });
      if (i === aOuvrir) remplir();
      return el("li", {}, d);
    }));
    if (aOuvrir != null) boite.children[aOuvrir]?.scrollIntoView({ block: "nearest" });
  };
  dessiner(ouvert);
  boite.dessiner = dessiner;
  return boite;
}

// ---------- Les vues ----------
/** Une édition de plus, un an après la dernière : toujours le troisième week-end d'août. */
function ajouterSuivante() {
  const f = R("edition"), an = Number((f.lire("suivantes").at(-1)?.samedi ?? f.lire("samedi")).slice(0, 4)) + 1, samedi = 15 + (6 - new Date(Date.UTC(an, 7, 15)).getUTCDay());
  f.ajouter(["suivantes"], { samedi: `${an}-08-${samedi}`, dimanche: `${an}-08-${samedi + 1}` });
}
const VUES = {
  accueil: () => {
    const choix = [
      ["page", "Une page, en cliquant dessus", "Vous voyez la page comme un visiteur : cliquez sur un texte ou une photo"],
      ["dates", "Les dates de la prochaine brocante", "Elles changent partout sur le site, en trois langues"],
      ["evenements", "Un évènement", "Une date dans l'agenda : bourse, souper, concert, réunion"],
      ["visibles", "Montrer ou cacher une page", "Toutes les pages du site, avec une case à cocher"],
      ["actualites", "Une actualité", "Une nouvelle sur l'accueil et sur la page Actualités"],
      ["horaires", "Le programme des deux jours", "Les activités, heure par heure"],
      ["annonce", "Une annonce importante", "Une ligne en haut de toutes les pages"],
      ["affiches", "Une affiche", "La nouvelle affiche, avec son année et son auteur"],
      ["images", "Une image d'une page", "Une photo à la place d'un dessin, par exemple"],
      ["pages", "Le texte d'une page", "Titre, introduction, texte et listes"],
      ["infos", "Le téléphone, les adresses ou les prix", "Ce qui se répète sur tout le site"],
      ["lieux", "Un point de vente ou un lieu du plan", "Stands de nourriture, toilettes, parkings, entrées"],
      ["zones", "Une zone du plan", "Sa rue, ses limites et son tracé"],
    ];
    return [titre("Que voulez-vous changer ?"), aide("Vos modifications restent sur cette page jusqu'à ce que vous appuyiez sur « Publier »."),
      el("ul", { className: "comite-taches admin-choix" }, choix.map(([v, t, d]) => el("li", {}, el("button", { type: "button", onclick: () => ouvrir(v) }, el("span", {}, el("b", {}, t), el("small", {}, d))))))];
  },

  dates: () => {
    const f = R("edition"), e = f.lire();
    const suivantes = el("ol", { className: "admin-dates" }, e.suivantes.map((s, i) => el("li", {}, el("strong", {}, `${e.numero + i + 1}e édition`),
      champ({ titre: "Samedi", type: "date", valeur: s.samedi, change: (v) => f.ecrire(["suivantes", i, "samedi"], v, true) }), champ({ titre: "Dimanche", type: "date", valeur: s.dimanche, change: (v) => f.ecrire(["suivantes", i, "dimanche"], v, true) }))));
    const passer = async () => {
      const [suivante] = f.lire("suivantes");
      if (!suivante) return dire("Ajoutez d'abord les dates de l'édition suivante.");
      if (!await demander({ titre: "Passer à l'année suivante ?", oui: "Passer à l'année suivante", corps: el("p", {}, `Le site annoncera la ${f.lire("numero") + 1}e édition, le ${jourLong(suivante.samedi)} et le ${jourLong(suivante.dimanche)}. Le programme affiché redevient celui de l'an passé, jusqu'à ce que vous confirmiez le nouveau.`) })) return;
      const annee = Number(f.lire("samedi").slice(0, 4));
      f.ecrire(["numero"], f.lire("numero") + 1);
      f.ecrire(["samedi"], suivante.samedi);
      f.ecrire(["dimanche"], suivante.dimanche);
      f.ecrire(["programme_confirme"], false);
      f.ecrire(["programme_affiche"], annee);
      // D'abord ajouter, puis retirer : le site garde le même nombre d'années à l'avance.
      ajouterSuivante();
      f.retirer(["suivantes"], 0);
      marquer(); afficher();
    };
    return [titre("Dates et éditions"),
      el("div", { className: "formulaire admin-champs" },
        champ({ titre: "Numéro de l'édition", type: "number", valeur: e.numero, change: (v) => f.ecrire(["numero"], v, true) }),
        champ({ titre: "Samedi", type: "date", valeur: e.samedi, moitie: true, change: (v) => f.ecrire(["samedi"], v, true) }),
        champ({ titre: "Dimanche", type: "date", valeur: e.dimanche, moitie: true, change: (v) => f.ecrire(["dimanche"], v, true) }),
        champ({ titre: "Le programme de cette édition est connu", type: "checkbox", valeur: e.programme_confirme, change: (v) => f.ecrire(["programme_confirme"], v), indication: "Tant que la case est vide, le site prévient que le programme affiché est celui d'une année passée." }),
        champ({ titre: "Année du programme affiché", type: "number", valeur: e.programme_affiche, change: (v) => f.ecrire(["programme_affiche"], v, true) })),
      el("p", { className: "boutons admin-suite" }, bouton("Passer à l'année suivante", passer)),
      el("h3", {}, "Les éditions suivantes"), suivantes,
      el("p", { className: "boutons admin-suite" }, bouton("Ajouter une date de brocante", () => { ajouterSuivante(); marquer(); afficher(); }, "bouton petit"), e.suivantes.length > 0 && bouton("Retirer la dernière", () => { f.retirer(["suivantes"], e.suivantes.length - 1); marquer(); afficher(); }, "lien-efface")),
      aide("Le site propose le troisième week-end d'août. Changez la date si besoin."),
      aide("Certains textes parlent aussi d'une année précise, comme les prix et les accès. Relisez-les dans ", versVue("pages", "Textes des pages"), "."),
      (rang) => suivantes.children[rang]?.scrollIntoView({ block: "center" })];
  },

  evenements: () => {
    const f = R("evenements"), aujourdhui = new Date().toISOString().slice(0, 10);
    const liste = listeDe(f, [], {
      nom: "cet évènement", ordre: false,
      resume: (o) => ({ image: o.image, titre: o.titre?.fr, detail: o.date ? `${jourLong(o.date)}${o.debut ? `, ${o.debut}` : ""}${o.date < aujourdhui ? " (passé, plus affiché)" : ""}` : "Date à choisir" }),
      formulaire: (o, i) => [
        langues(f, [i, "titre"], "Titre"),
        champ({ titre: "Date", type: "date", valeur: o.date, change: (v) => f.ecrire([i, "date"], v) }),
        champ({ titre: "Début", type: "time", valeur: o.debut, moitie: true, change: (v) => f.ecrire([i, "debut"], v) }), champ({ titre: "Fin", type: "time", valeur: o.fin, moitie: true, change: (v) => f.ecrire([i, "fin"], v) }),
        champ({ titre: "Lieu", valeur: o.lieu, change: (v) => f.ecrire([i, "lieu"], v) }),
        langues(f, [i, "texte"], "Description", { long: true }),
        champLien({ valeur: o.lien, change: (v) => f.ecrire([i, "lien"], v.trim()) }),
        champImage({ valeur: o.image, retirable: true, change: (v) => f.ecrire([i, "image"], v) })],
    });
    return [titre("Évènements", bouton("Ajouter un évènement", () => { f.ajouter([], { titre: { fr: "" } }, true); marquer(); afficher(0); }, "bouton petit")),
      aide("Ils s'affichent sur la page Programme et sur l'accueil, du plus proche au plus lointain, et dans le calendrier à télécharger. Un évènement passé disparaît tout seul."),
      f.lire()?.length ? liste : el("p", { className: "vide" }, "Aucun évènement pour l'instant. L'agenda n'apparaît pas sur le site tant qu'il est vide."), (n) => liste.dessiner(n)];
  },

  actualites: () => {
    const f = R("actualites");
    const liste = listeDe(f, [], {
      nom: "cette actualité", ordre: false, confirmer: true,
      resume: (o) => ({ image: o.image, titre: o.titre?.fr ?? o.titre, detail: o.date && jourLong(o.date) }),
      formulaire: (o, i) => [
        langues(f, [i, "titre"], "Titre"), champ({ titre: "Date", type: "date", valeur: o.date, change: (v) => f.ecrire([i, "date"], v) }),
        langues(f, [i, "texte"], "Texte", { long: true }), champPage(f, [i, "page"], o.page),
        champImage({ valeur: o.image, retirable: true, change: (v) => f.ecrire([i, "image"], v) })],
    });
    return [titre("Actualités", bouton("Ajouter une actualité", () => { f.ajouter([], { date: new Date().toLocaleDateString("sv-SE"), titre: { fr: "" }, texte: { fr: "" } }, true); marquer(); afficher(0); }, "bouton petit")),
      aide("L'accueil montre les trois plus récentes, la page Actualités les montre toutes."), liste, (n) => liste.dessiner(n)];
  },

  horaires: () => {
    const f = R("horaires"), listes = {};
    const jour = (j, nom) => {
      listes[j] = listeDe(f, [j], {
        nom: "cette activité", confirmer: true,
        resume: (o) => ({ titre: o.titre?.fr ?? o.titre, detail: o.debut ? `${o.debut}${o.fin ? ` à ${o.fin}` : ""}` : o.quand?.fr }),
        formulaire: (o, i) => [
          langues(f, [j, i, "titre"], "Titre"),
          champ({ titre: "Début", type: "time", valeur: o.debut, moitie: true, change: (v) => f.ecrire([j, i, "debut"], v) }), champ({ titre: "Fin", type: "time", valeur: o.fin, moitie: true, change: (v) => f.ecrire([j, i, "fin"], v) }),
          langues(f, [j, i, "quand"], "Ou un moment sans heure, comme « En soirée »"),
          champ({ titre: "Sorte d'activité", valeur: o.genre, choix: [["brocante", "Brocante"], ["expo", "Exposition"], ["musique", "Musique"], ["famille", "Famille"], ["saveurs", "Manger et boire"]], change: (v) => f.ecrire([j, i, "genre"], v) }),
          langues(f, [j, i, "lieu"], "Lieu"), langues(f, [j, i, "texte"], "Explication", { long: true }), champPage(f, [j, i, "page"], o.page)],
      });
      return [el("div", { className: "comite-barre" }, el("h3", {}, nom), bouton("Ajouter une activité", () => { f.ajouter([j], { debut: "", genre: "famille", titre: { fr: "" }, texte: { fr: "" } }); marquer(); afficher({ jour: j, rang: f.lire(j).length - 1 }); }, "bouton petit")), listes[j]];
    };
    return [titre("Programme des deux jours"), aide("Le programme heure par heure de la page Programme, dans l'ordre d'affichage."), ...jour("samedi", "Samedi"), ...jour("dimanche", "Dimanche"), ({ jour: j, rang }) => listes[j].dessiner(rang)];
  },

  annonce: () => {
    const f = R("annonce"), a = f.lire();
    return [titre("Annonce"), aide("Une ligne colorée en haut de toutes les pages, par exemple pour un parking fermé ou un feu d'artifice annulé."),
      el("div", { className: "formulaire admin-champs" },
        champ({ titre: "Montrer l'annonce sur le site", type: "checkbox", valeur: a.active, change: (v) => f.ecrire(["active"], v) }),
        langues(f, ["texte"], "Texte", { long: true }),
        champLien({ valeur: a.lien, titre: "Lien « En savoir plus », facultatif", change: (v) => f.ecrire(["lien"], v.trim()) }),
        champ({ titre: "Dernier jour, facultatif", type: "date", valeur: a.jusqu_au, change: (v) => f.ecrire(["jusqu_au"], v), indication: "Après ce jour, l'annonce disparaît toute seule." }))];
  },

  infos: () => {
    const f = R("site"), s = f.lire();
    const t = (cle, nom, o = {}) => champ({ titre: nom, valeur: s[cle], change: (v) => f.ecrire([cle], v, true), ...o });
    const n = (groupe, cle, nom) => champ({ titre: nom, type: "number", min: 0, step: groupe === "prix" ? .01 : 1, valeur: s[groupe][cle], moitie: true, change: (v) => f.ecrire([groupe, cle], v, true) });
    return [titre("Contact et prix"),
      el("h3", {}, "Contact"), el("div", { className: "formulaire admin-champs" },
        champ({ titre: "Téléphone", valeur: s.telephone, change: (v) => { f.ecrire(["telephone"], v, true); f.ecrire(["telephone_lien"], v.replace(/\(0\)/g, "").replace(/(?!^\+)\D/g, ""), true); } }),
        t("adresse_general", "E-mail général", { type: "email" }), t("adresse_reservation", "E-mail des réservations", { type: "email", indication: "Elle reçoit aussi les nouvelles demandes de stand." }),
        t("association", "Association"), t("rue", "Rue"), t("code_postal", "Code postal", { moitie: true }), t("localite", "Localité", { moitie: true }), t("facebook", "Page Facebook", { type: "url" })),
      el("h3", {}, "Prix des stands, en euros"), aide("Un seul tarif pour tout. Quand vous publiez, le prix change dans le formulaire, dans les pages en trois langues, et pour toutes les places du tableau Baserow. Votre mot de passe Baserow sera demandé. Les réservations déjà faites gardent leur prix."),
      el("div", { className: "formulaire admin-champs" }, n("prix", "un_jour", "Rue, un jour, par m²"), n("prix", "deux_jours", "Rue, deux jours, par m²"), n("prix", "chapiteau_un_jour", "Chapiteau, un jour, par mètre"), n("prix", "chapiteau_deux_jours", "Chapiteau, deux jours, par mètre")),
      el("h3", {}, "La brocante en chiffres"), el("div", { className: "formulaire admin-champs" }, n("chiffres", "kilometres", "Kilomètres de circuit"), n("chiffres", "exposants", "Exposants"), n("chiffres", "benevoles", "Bénévoles"), n("chiffres", "visiteurs_min", "Visiteurs, au moins"), n("chiffres", "visiteurs_max", "Visiteurs, au plus"))];
  },

  affiches: () => {
    const f = R("affiches");
    const liste = listeDe(f, [], { nom: "cette affiche", confirmer: true,
      resume: (o) => ({ image: o.image && `affiches/${o.image}`, titre: String(o.annee ?? ""), detail: o.auteur && `par ${o.auteur}` }),
      formulaire: (o, i) => [champImage({ titre: "Affiche", dossier: "affiches", valeur: o.image, change: (v) => f.ecrire([i, "image"], v) }),
        champ({ titre: "Année", type: "number", valeur: o.annee, moitie: true, change: (v) => f.ecrire([i, "annee"], v) }), champ({ titre: "Auteur, facultatif", valeur: o.auteur, moitie: true, change: (v) => f.ecrire([i, "auteur"], v) })] });
    const ajouter = async () => {
      const annee = Math.max(...f.lire().map((a) => a.annee)) + 1, image = await choisirImage("affiches", String(annee));
      if (!image) return;
      f.ajouter([], { annee, image }, true);
      marquer(); afficher(0);
    };
    return [titre("Affiches", bouton("Ajouter une affiche", ajouter, "bouton petit")), aide("La plus récente en premier. L'affiche de la page Programme et des autres pages se change dans ", versVue("images", "Images des pages"), "."), liste, (n) => liste.dessiner(n)];
  },

  images: () => {
    // Une même image sert souvent dans les trois langues : elle se change en une fois.
    const usages = new Map();
    const lus = () => contenu.tous().filter((f) => f.chemin.startsWith("contenu/") || f.chemin === "reglages/site.yml");
    for (const f of lus()) {
      const page = toutesPages.find((p) => p.chemin === f.chemin), news = newsletters.find((p) => p.chemin === f.chemin);
      const nom = page ? toutesPages.find((p) => p.cle === page.cle && p.lang === "fr").titre : news ? `Newsletter des ${news.public}` : "Bas de toutes les pages";
      for (const { image, texte } of f.images()) {
        if (/^logo\//.test(image)) continue;
        const u = usages.get(image) ?? { pages: new Set(), textes: {} };
        u.pages.add(nom);
        const l = page?.lang ?? news?.lang;
        if (texte !== undefined) u.textes[l] ??= texte;
        usages.set(image, u);
      }
    }
    const remplacer = async (image, u) => {
      const nouvelle = await choisirImage("");
      if (!nouvelle || nouvelle === image) return;
      let textes = {};
      const connues = LANGUES.filter(([l]) => l in u.textes);
      if (connues.length) {
        textes = await demander({ titre: "Que voit-on sur la photo ?", oui: "Remplacer l'image",
          corps: [el("img", { className: "admin-apercu", src: contenu.url(nouvelle), alt: "" }), aide("Cette phrase est lue aux personnes aveugles, et par Google."),
            ...connues.map(([l, nom]) => el("div", { className: "champ" }, el("label", { htmlFor: `d-${l}` }, nom), el("input", { id: `d-${l}`, lang: l })))],
          lire: () => {
            const v = Object.fromEntries(connues.map(([l]) => [l, $(`#d-${l}`).value.trim()]));
            if (Object.values(v).some((x) => !x)) throw new Error("Écrivez une courte phrase dans chaque langue.");
            return v;
          } });
        if (!textes) return;
      }
      for (const f of lus()) {
        const l = (toutesPages.find((p) => p.chemin === f.chemin) ?? newsletters.find((p) => p.chemin === f.chemin))?.lang;
        f.remplacerImage(image, nouvelle, textes[l]);
      }
      marquer(); afficher();
      dire("Image remplacée. Publiez pour la mettre en ligne.");
    };
    const grille = (choisies) => el("ul", { className: "admin-images" }, choisies.map(([image, u]) => el("li", {},
      el("img", { src: contenu.url(image), alt: Object.values(u.textes)[0] ?? "", loading: "lazy" }), el("p", {}, [...u.pages].join(", ")), bouton("Remplacer", () => remplacer(image, u)))));
    const toutes = [...usages], dessins = toutes.filter(([i]) => i.endsWith(".svg")), photos = toutes.filter(([i]) => !i.endsWith(".svg"));
    return [titre("Images des pages"), aide("Remplacez une image : elle change partout où le site s'en sert, dans les trois langues."),
      dessins.length > 0 && el("h3", {}, `Dessins (${dessins.length})`), dessins.length > 0 && grille(dessins), el("h3", {}, `Photos (${photos.length})`), grille(photos)];
  },

  photos: () => simple("photos", "Galerie photos", "Ajouter une photo", "photos", "image", "cette photo",
    (o) => ({ titre: o.texte }), (f, o, i) => [champ({ titre: "Ce qu'on voit sur la photo", valeur: o.texte, change: (v) => f.ecrire([i, "texte"], v, true) }),
      champ({ titre: "Sujet", valeur: o.categorie, choix: [["ambiance", "Ambiance"], ["stands", "Stands"], ["objets", "Objets"], ["ciel", "Vue du ciel"], ["archives", "Archives"]], change: (v) => f.ecrire([i, "categorie"], v) })],
    "Les photos de la page Photos, dans l'ordre d'affichage.", (image) => ({ image, texte: "", categorie: "ambiance" })),
  partenaires: () => simple("partenaires", "Partenaires", "Ajouter un partenaire", "partenaires", "logo", "ce partenaire",
    (o) => ({ titre: o.nom }), (f, o, i) => [champ({ titre: "Nom", valeur: o.nom, change: (v) => f.ecrire([i, "nom"], v, true) }), champLien({ titre: "Site, facultatif", valeur: o.lien, indication: "L'adresse complète, qui commence par https://", change: (v) => f.ecrire([i, "lien"], v.trim(), true) })],
    "Leurs logos sont sur la page d'accueil et sur la page Partenaires.", (logo) => ({ nom: "", logo, lien: "" })),
  dessinateurs: () => simple("dessinateurs", "Dessinateurs", "Ajouter un dessinateur", "dessinateurs", "photo", "ce dessinateur",
    (o) => ({ titre: o.nom }), (f, o, i) => [champ({ titre: "Nom", valeur: o.nom, change: (v) => f.ecrire([i, "nom"], v, true) }),
      champ({ titre: "Présence", valeur: o.jours, choix: [["samedi", "Samedi"], ["dimanche", "Dimanche"], ["les-deux", "Samedi et dimanche"], ["les-deux-apres-midi", "Samedi et dimanche, l'après-midi"]], change: (v) => f.ecrire([i, "jours"], v) }),
      champLien({ titre: "Son site", valeur: o.lien, indication: "L'adresse complète, qui commence par https://", change: (v) => f.ecrire([i, "lien"], v.trim(), true) }), champ({ titre: "Biographie", long: true, valeur: o.texte, indication: "Une ligne vide sépare deux paragraphes.", change: (v) => f.ecrire([i, "texte"], v, true) })],
    "Les invités du Festival BD.", (photo) => ({ nom: "", jours: "les-deux", photo, lien: "", texte: "" })),
  videos: () => simple("videos", "Vidéos", "Ajouter une vidéo", "videos", "image", "cette vidéo",
    (o) => ({ titre: o.titre?.fr }), (f, o, i) => [langues(f, [i, "titre"], "Titre"), champ({ titre: "Source", valeur: o.source, change: (v) => f.ecrire([i, "source"], v, true) }), champLien({ titre: "Adresse de la vidéo", valeur: o.lien, indication: "L'adresse complète, qui commence par https://", change: (v) => f.ecrire([i, "lien"], v.trim(), true) })],
    "Une image cliquable qui ouvre la vidéo.", (image) => ({ titre: { fr: "" }, source: "", image, lien: "" })),

  page: () => editeurPage.montrer(), visibles: vueVisibles, lieux: vueLieux, zones: vueZones, pages: vuePages, historique: vueHistorique,
};
/** Une liste où chaque élément est une image avec quelques champs. */
function simple(nom, t, ajouter, dossier, cleImage, ce, resume, champs, explication, nouveau) {
  const f = R(nom);
  const liste = listeDe(f, [], { nom: ce, confirmer: true, resume: (o) => ({ image: o[cleImage] && `${dossier}/${o[cleImage]}`, ...resume(o) }),
    formulaire: (o, i) => [champImage({ dossier, valeur: o[cleImage], change: (v) => f.ecrire([i, cleImage], v) }), ...champs(f, o, i)] });
  return [titre(t, bouton(ajouter, async () => { const image = await choisirImage(dossier); if (image) { f.ajouter([], nouveau(image), true); marquer(); afficher(0); } }, "bouton petit")), aide(explication), liste, (n) => liste.dessiner(n)];
}

// ---------- Plan : points de vente et lieux ----------
const fond = () => contenu.fichier("reglages/plan_fond.json").donnees;
let pointChoisi = "", zoneChoisie = "", genreMontre = "manger", poserDabord = false, venuDeLaPage = false;
const retourPage = () => venuDeLaPage && bouton("Revenir sur la page", () => ouvrir("page"), "comite-retour admin-retour");
const traces = () => Object.entries(fond().circuits).map(([z, c]) => ({ id: `zone-${z}`, d: c.trace, couleur: R("plan").lire("zones", z)?.couleur ?? 0 }));

function vueLieux() {
  const f = R("plan"), o = fond().origine, panneau = el("div", { className: "admin-panneau" });
  let pose = poserDabord;
  poserDabord = false;
  const groupesLieux = () => f.lire("lieux");
  const carte = ouvrirCarte({ fond: fond(), surChoix: (id) => { if (/^\d/.test(id)) { pointChoisi = id; tout(); } },
    surDepot: (id, xy) => { const [g, p] = id.split("-").map(Number); versTerre(xy, o).forEach((v, k) => f.ecrire(["lieux", g, "points", p, "ou", k], v)); pointChoisi = id; marquer(); tout(); },
    surClic: (xy) => {
      const g = groupesLieux().findIndex((l) => l.genre === genreMontre);
      f.ajouter(["lieux", g, "points"], { ou: versTerre(xy, o), titre: { fr: "" } });
      pointChoisi = `${g}-${groupesLieux()[g].points.length - 1}`;
      pose = false;
      marquer(); tout();
      $("input", panneau)?.focus();
    } });
  const dessiner = () => carte.dessiner({ traces: [], pose, choisi: pointChoisi, reperes: groupesLieux().flatMap((l, g) => l.genre !== genreMontre ? [] : l.points.map((p, i) => {
    const [x, y] = versCarte(p.ou, o);
    return { id: `${g}-${i}`, x, y, genre: l.genre, signe: p.signe ?? l.signe, nom: p.titre.fr || "Sans nom" };
  })) });
  function tout() {
    dessiner();
    const g = groupesLieux().findIndex((l) => l.genre === genreMontre), groupe = groupesLieux()[g], i = pointChoisi.startsWith(`${g}-`) ? Number(pointChoisi.split("-")[1]) : -1, p = groupe.points[i];
    const cle = ["lieux", g, "points", i];
    panneau.replaceChildren(
      champSansMarque({ titre: "Montrer", valeur: genreMontre, choix: groupesLieux().map((l) => [l.genre, l.titre.fr]), change: (v) => { genreMontre = v; pointChoisi = ""; pose = false; tout(); } }),
      el("p", { className: "boutons" }, pose ? bouton("Ne rien ajouter", () => { pose = false; tout(); }) : bouton("Ajouter un point", () => { pose = true; pointChoisi = ""; tout(); }, "bouton petit")),
      pose ? el("p", { className: "admin-consigne", role: "status" }, "Cliquez sur le plan, à l'endroit du nouveau point.")
        : p ? el("div", { className: "formulaire admin-champs" }, el("h3", {}, p.titre.fr || "Nouveau point"), langues(f, [...cle, "titre"], "Nom"), langues(f, [...cle, "texte"], "Explication, facultative", { long: true }),
          el("p", { className: "boutons" }, bouton("Retirer ce point", async () => {
            if (!await demander({ titre: "Retirer ce point ?", corps: el("p", {}, `« ${p.titre.fr || "Sans nom"} » disparaîtra du plan quand vous publierez.`), oui: "Retirer" })) return;
            f.retirer(["lieux", g, "points"], i); pointChoisi = ""; marquer(); tout();
          }, "lien-efface"), bouton("Voir tous les points", () => { pointChoisi = ""; tout(); }, "lien-efface")))
          : el("div", {}, aide("Choisissez un point ici ou sur le plan. Pour le déplacer, faites-le glisser."), el("ul", { className: "admin-points" }, groupe.points.map((q, j) => el("li", {}, bouton(q.titre.fr || "Sans nom", () => { pointChoisi = `${g}-${j}`; tout(); }, ""))))));
    if (genreMontre === "manger" && !pose) panneau.append(aide("La page « Manger et boire » présente aussi les stands, avec un texte : ", el("a", { href: "#pages", onclick: (e) => { e.preventDefault(); ouvrirPage("manger"); } }, "changer ces textes"), "."));
  }
  tout();
  return [retourPage(), titre("Points de vente et lieux"), el("div", { className: "admin-plan" }, panneau, carte.element)];
}
/** Un choix d'affichage : il ne compte pas comme une modification du site. */
function champSansMarque(o) {
  const c = champ({ ...o, change: () => {} }), s = $("select, input", c), neuf = s.cloneNode(true);
  if (s.tagName === "SELECT") neuf.value = s.value;
  neuf.addEventListener("change", () => o.change(neuf.value));
  s.replaceWith(neuf);
  return c;
}

// ---------- Plan : zones ----------
const COULEURS = [["0", "Rouge"], ["1", "Bleu"], ["2", "Jaune"], ["3", "Vert"], ["4", "Mauve"]];
function vueZones() {
  const f = R("plan"), o = fond().origine, { circuits } = fond(), panneau = el("div", { className: "admin-panneau" });
  let ligne = null, nouvelle = null;
  const poserLettre = (z, xy) => { [circuits[z].latitude, circuits[z].longitude] = versTerre(xy, o, 6); };
  const carte = ouvrirCarte({ fond: fond(), surChoix: (id) => { zoneChoisie = id.replace("zone-", ""); tout(); },
    surDepot: (id, xy) => { zoneChoisie = id.replace("zone-", ""); poserLettre(zoneChoisie, xy); marquer(); tout(); },
    surClic: (xy) => { ligne.push(xy); tout(); } });
  const finir = () => {
    const { longueur, milieu } = mesurer(ligne), z = nouvelle?.lettre ?? zoneChoisie;
    if (nouvelle) f.ecrire(["zones", z], { couleur: Object.keys(circuits).length % 5, rue: nouvelle.rue, limites: { fr: "" } });
    circuits[z] = { trace: enTrace(ligne), longueur, latitude: 0, longitude: 0 };
    poserLettre(z, milieu);
    if (nouvelle) dire(`Zone ${z} ajoutée. Écrivez ses limites, puis ajoutez ses places dans la page du comité.`);
    zoneChoisie = z; ligne = nouvelle = null;
    marquer(); tout();
  };
  const ajouter = async () => {
    const libre = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((l) => !circuits[l]);
    nouvelle = await demander({ titre: "Ajouter une zone", oui: "Dessiner la zone",
      corps: [el("div", { className: "champ" }, el("label", { htmlFor: "z-lettre" }, "Lettre"), el("input", { id: "z-lettre", value: libre ?? "", maxLength: 2 })), el("div", { className: "champ" }, el("label", { htmlFor: "z-rue" }, "Rue"), el("input", { id: "z-rue" }))],
      lire: () => {
        const lettre = $("#z-lettre").value.trim().toUpperCase(), rue = $("#z-rue").value.trim();
        if (!/^[A-Z]{1,2}$/.test(lettre)) throw new Error("La zone porte une ou deux lettres.");
        if (circuits[lettre]) throw new Error(`La zone ${lettre} existe déjà.`);
        if (!rue) throw new Error("Écrivez le nom de la rue.");
        return { lettre, rue };
      } });
    if (nouvelle) { ligne = []; zoneChoisie = ""; tout(); }
  };
  function tout() {
    carte.dessiner({ ligne, choisi: zoneChoisie && `zone-${zoneChoisie}`,
      traces: traces().filter((t) => !ligne || nouvelle || t.id !== `zone-${zoneChoisie}`),
      reperes: ligne ? [] : Object.entries(circuits).map(([z, c]) => { const [x, y] = versCarte([c.latitude, c.longitude], o); return { id: `zone-${z}`, x, y, lettre: z, couleur: f.lire("zones", z)?.couleur ?? 0, nom: `Zone ${z}` }; }) });
    const z = zoneChoisie, i = z && circuits[z] ? f.lire("zones", z) : null;
    if (ligne) {
      panneau.replaceChildren(el("h3", {}, `Dessiner la zone ${nouvelle?.lettre ?? z}`), el("p", { className: "admin-consigne", role: "status" }, ligne.length < 2 ? "Cliquez au début de la zone, puis à chaque tournant de la rue, jusqu'au bout." : `${mesurer(ligne).longueur} m. Continuez, ou terminez.`),
        el("p", { className: "boutons" }, ligne.length > 1 && bouton("Terminer", finir, "bouton petit"), ligne.length > 0 && bouton("Retirer le dernier point", () => { ligne.pop(); tout(); }), bouton("Arrêter", () => { ligne = nouvelle = null; tout(); }, "lien-efface")));
      return;
    }
    panneau.replaceChildren(...(i ? [
      el("div", { className: "formulaire admin-champs" }, el("h3", {}, `Zone ${z}${circuits[z].longueur ? `, environ ${circuits[z].longueur} m` : ""}`),
        el("p", { className: "boutons" }, bouton("Redessiner la zone", () => { ligne = []; tout(); })), aide("Pour déplacer la lettre, faites-la glisser sur le plan."),
        champ({ titre: "Rue", valeur: i.rue, change: (v) => f.ecrire(["zones", z, "rue"], v, true) }), langues(f, ["zones", z, "limites"], "D'où à où"), langues(f, ["zones", z, "note"], "Remarque, facultative"),
        champ({ titre: "Couleur", valeur: i.couleur, choix: COULEURS, change: (v) => { f.ecrire(["zones", z, "couleur"], Number(v)); carte.dessiner({ traces: traces() }); } }),
        champ({ titre: "Limite à confirmer par le comité", type: "checkbox", valeur: i.a_confirmer, change: (v) => f.ecrire(["zones", z, "a_confirmer"], v || null) }),
        aide("Les places se règlent dans la page du comité, sous Emplacements."),
        el("p", { className: "boutons" }, bouton("Voir toutes les zones", () => { zoneChoisie = ""; tout(); }, "lien-efface"), bouton("Retirer cette zone", async () => {
          if (!await demander({ titre: `Retirer la zone ${z} ?`, oui: "Retirer la zone", corps: el("p", {}, "Elle disparaîtra du plan quand vous publierez. Les exposants déjà placés dans cette zone la gardent dans la page du comité : déplacez-les d'abord.") })) return;
          delete circuits[z]; f.ecrire(["zones", z], null); zoneChoisie = ""; marquer(); tout();
        }, "lien-efface")))]
      : [el("p", { className: "boutons" }, bouton("Ajouter une zone", ajouter, "bouton petit")), aide("Choisissez une zone ici ou sur le plan."),
        el("ul", { className: "admin-points" }, Object.keys(circuits).map((l) => el("li", {}, bouton(`${l}, ${f.lire("zones", l)?.rue ?? ""}`, () => { zoneChoisie = l; tout(); }, ""))))]));
  }
  tout();
  return [retourPage(), titre("Zones"), el("div", { className: "admin-plan" }, panneau, carte.element)];
}

// ---------- Textes des pages ----------
let pageOuverte = null; // { cle, lang } ou { news: chemin }
const ouvrirPage = (cle, lang = "fr") => { pageOuverte = { cle, lang }; ouvrir("pages"); };
const CACHES = /^(cle|layout|lang|public|blocs|blocs_avant|programme|journee_courte|hors_recherche|imprimer|guide_pdf|formulaire|image_entiere|galerie_entiere|galerie_legendes|plan_genres|plan_sans_zones|cachee|tailles)$/;
const ETIQUETTES = {
  titre: "Titre", menu: "Nom dans le menu", intro: "Introduction", description: "Résumé pour Google", titre_onglet: "Titre pour Google et l'onglet", accroche: "Grand titre", image: "Image", image_texte: "Ce qu'on voit sur l'image",
  photo: "Photo", guide_photo: "Photo de couverture du guide PDF", photo_texte: "Ce qu'on voit sur la photo", texte: "Texte", note: "Sous-titre", lien: "Lien", quand: "Moment", theme: "Sujet", question: "Question", reponse: "Réponse", liste: "Questions", bouton: "Bouton",
  essentiel: "L'essentiel", etapes: "Étapes", cocher: "Liste à cocher", fiches: "Fiches", cartes: "Cartes du programme", galerie: "Galerie", questions: "Questions et réponses", choix: "Vous venez pour…", deroule: "Déroulé du week-end", chine: "Ce qu'on déniche", hublots: "Photos", photos: "Photos", envol: "Banderole", banderole: "Phrase",
  objet: "Objet de l'e-mail", apercu: "Aperçu dans la boîte de réception", raison: "Pourquoi la personne reçoit ce message", a_verifier: "À vérifier avant l'envoi", venir_bus: "En bus", venir_voiture: "En voiture", humains_photo: "Photo des bénévoles", image_accueil: "Grande image de l'accueil",
};
const PREFIXES = { essentiel: "l'essentiel", etapes: "étapes", cocher: "liste à cocher", fiches: "fiches", galerie: "galerie", plan: "plan", choix: "vous venez pour", deroule: "déroulé", chine: "ce qu'on déniche", programme: "programme", humains: "bénévoles", venir: "comment venir" };
function etiquette(cle) {
  if (ETIQUETTES[cle]) return ETIQUETTES[cle];
  const [, debut, fin] = /^([a-z]+)_(\w+)$/.exec(cle) ?? [];
  const nom = { titre: "Titre", texte: "Texte", lien: "Texte du lien", histoire: "Texte du second lien", visite: "visiter" }[fin];
  if (cle === "bouton_visite") return "Bouton de la visite";
  return nom && PREFIXES[debut] ? `${nom}, partie « ${PREFIXES[debut]} »` : (cle[0].toUpperCase() + cle.slice(1)).replaceAll("_", " ");
}
/** Les champs d'un élément d'une liste : les siens, et ceux que ses voisins ont. */
function champsElement(f, cle, rang) {
  const tous = f.lire(...cle), o = tous[rang];
  return [...new Set(tous.flatMap((x) => Object.keys(x)))].map((k) => {
    const modele = tous.find((x) => x[k] !== undefined)[k];
    return champsDe(f, [...cle, rang, k], k, o[k] ?? (Array.isArray(modele) ? [] : typeof modele === "object" ? {} : ""));
  });
}
/** Les champs d'une valeur du haut de page, quelle que soit sa forme. */
function champsDe(f, cle, nom, v) {
  const t = etiquette(nom);
  if (Array.isArray(v)) {
    if (v.length && typeof v[0] !== "object") return champ({ titre: `${t}, un par ligne`, long: true, valeur: v.join("\n"), change: (x) => f.ecrire(cle, x.split("\n").map((l) => l.trim()).filter(Boolean), true) });
    const cles = [...new Set(v.flatMap((o) => Object.keys(o)))];
    const resume = (o) => ({ image: o.image, titre: o.titre ?? o.question ?? o.theme ?? o.texte });
    const liste = listeDe(f, cle, { nom: "cet élément", resume, confirmer: true, formulaire: (o, i) => champsElement(f, cle, i) });
    const ajouter = bouton("Ajouter", () => {
      const premier = cles.find((k) => !estImage(k)) ?? cles[0];
      f.ajouter(cle, Object.fromEntries(cles.filter((k) => k === premier || Array.isArray(v[0]?.[k])).map((k) => [k, Array.isArray(v[0]?.[k]) ? [Object.fromEntries(Object.keys(v[0][k][0]).map((s) => [s, ""]))] : ""])));
      marquer(); liste.dessiner(f.lire(...cle).length - 1);
    });
    return el("fieldset", { className: "admin-groupe" }, el("legend", {}, t), liste, el("p", { className: "boutons" }, ajouter));
  }
  if (v && typeof v === "object") return el("fieldset", { className: "admin-groupe" }, el("legend", {}, t), Object.entries(v).map(([k, x]) => champsDe(f, [...cle, k], k, x)));
  if (estImage(nom)) return champImage({ titre: t, valeur: v, retirable: cle.length > 1, change: (x) => f.ecrire(cle, x) });
  if (nom === "lien") return champLien({ titre: t, valeur: v, change: (x) => f.ecrire(cle, x.trim(), true) });
  if (typeof v === "boolean") return champ({ titre: t, type: "checkbox", valeur: v, change: (x) => f.ecrire(cle, x) });
  if (typeof v === "number") return champ({ titre: t, type: "number", valeur: v, change: (x) => f.ecrire(cle, x) });
  const long = ["texte", "reponse", "intro", "description", "raison"].includes(nom) || String(v).length > 70;
  return champ({ titre: t, long, valeur: v, change: (x) => f.ecrire(cle, x, true), indication: nom === "titre_onglet" ? "{dates} est remplacé par les dates de la prochaine édition." : "" });
}

/** Une case par page : cochée, les visiteurs la voient. */
function vueVisibles() {
  const nom = (cle) => { const f = contenu.fichier(toutesPages.find((p) => p.cle === cle && p.lang === "fr").chemin); return f.lire("menu") ?? f.lire("titre"); };
  const ligne = (cle) => {
    const fichiers = toutesPages.filter((p) => p.cle === cle).map((p) => contenu.fichier(p.chemin)), toujours = JAMAIS_CACHEES.includes(cle), etat = el("small", {});
    const montrer = () => { etat.textContent = toujours ? "Toujours visible" : c.checked ? "" : "Cachée"; };
    const c = el("input", { type: "checkbox", id: `v-${cle}`, checked: !fichiers[0].lire("cachee"), disabled: toujours, onchange: () => { for (const f of fichiers) f.ecrire(["cachee"], c.checked ? null : true); montrer(); marquer(); } });
    montrer();
    return el("li", {}, el("label", { htmlFor: c.id }, c, el("span", {}, nom(cle), etat)));
  };
  const rangees = new Set(["index", ...groupes.flatMap((g) => g.pages)]), autres = toutesPages.filter((p) => p.lang === "fr" && !rangees.has(p.cle)).map((p) => p.cle);
  const bloc = (t, cles) => el("section", {}, el("h3", {}, t), el("ul", { className: "admin-visibles" }, cles.map(ligne)));
  return [titre("Pages visibles"), aide("Cochez une page pour la montrer aux visiteurs, décochez-la pour la cacher. Le choix vaut pour les trois langues, et rien n'est perdu. Appuyez ensuite sur « Publier »."),
    el("div", { className: "admin-colonnes" }, bloc("Accueil", ["index"]), groupes.map((g) => bloc(g.titre.fr, g.pages)), bloc("Autres pages", autres))];
}

function vuePages() {
  if (!pageOuverte) {
    const fr = (cle) => toutesPages.find((p) => p.cle === cle && p.lang === "fr");
    const ligne = (cle) => el("li", {}, bouton(contenu.fichier(fr(cle).chemin).lire("menu") ?? contenu.fichier(fr(cle).chemin).lire("titre"), () => ouvrirPage(cle), ""));
    const rangees = new Set(["index", ...groupes.flatMap((g) => g.pages)]);
    const autres = toutesPages.filter((p) => p.lang === "fr" && !rangees.has(p.cle)).map((p) => p.cle);
    const bloc = (t, lignes) => el("section", {}, el("h3", {}, t), el("ul", { className: "admin-points" }, lignes));
    return [titre("Textes des pages"), aide("Choisissez la page à changer."), el("div", { className: "admin-colonnes" }, bloc("Accueil", [ligne("index")]), groupes.map((g) => bloc(g.titre.fr, g.pages.map(ligne))), bloc("Autres pages", autres.map(ligne)),
      bloc("Newsletters", newsletters.map((n) => el("li", {}, bouton(`${n.public === "exposants" ? "Exposants" : "Visiteurs"}, en ${LANGUES.find(([l]) => l === n.lang)[1].toLowerCase()}`, () => { pageOuverte = { news: n.chemin }; ouvrir("pages"); }, "")))))];
  }
  const page = pageOuverte.news ? newsletters.find((n) => n.chemin === pageOuverte.news) : toutesPages.find((p) => p.cle === pageOuverte.cle && p.lang === pageOuverte.lang);
  const f = contenu.fichier(page.chemin), tete = f.lire();
  const retour = bouton("Toutes les pages", () => { pageOuverte = null; afficher(); }, "comite-retour admin-retour");
  const onglets = pageOuverte.cle && el("div", { className: "admin-onglets", role: "group", ariaLabel: "Langue" }, LANGUES.map(([l, nom]) => { const b = bouton(nom, () => ouvrirPage(pageOuverte.cle, l), ""); if (l === pageOuverte.lang) b.setAttribute("aria-current", "true"); return b; }));
  const cles = Object.entries(tete).filter(([k]) => !CACHES.test(k));
  // D'abord ce qu'on change le plus souvent, puis le grand texte, puis le reste replié.
  const premiers = ["titre", "accroche", "intro", "objet", "apercu", "image", "image_texte", "photo", "photo_texte"], listes = cles.filter(([, v]) => v && typeof v === "object"), petits = cles.filter(([k, v]) => !premiers.includes(k) && !(v && typeof v === "object"));
  return [retour, titre(f.lire("menu") ?? f.lire("titre"), page.adresse && el("a", { className: "bouton clair petit", href: page.adresse, target: "_blank", rel: "noopener" }, "Voir la page en ligne")), onglets,
    pageOuverte.cle && aide("Chaque langue a son propre texte. Si vous changez une information en français, changez-la aussi dans les deux autres."),
    el("div", { className: "formulaire admin-champs", lang: page.lang }, cles.filter(([k]) => premiers.includes(k)).map(([k, v]) => champsDe(f, [k], k, v))),
    (f.corps.trim() || !listes.length) && editeur(f, page), el("div", { className: "formulaire admin-champs", lang: page.lang }, listes.map(([k, v]) => champsDe(f, [k], k, v))),
    petits.length > 0 && el("details", { className: "admin-reste" }, el("summary", {}, "Autres petits textes de cette page"), el("div", { className: "formulaire admin-champs", lang: page.lang }, petits.map(([k, v]) => champsDe(f, [k], k, v))))];
}
/** Le grand texte d'une page, avec des boutons pour la mise en forme et un aperçu. */
function editeur(f, page) {
  const zoneTexte = el("textarea", { id: "corps", value: f.corps.trim(), rows: 18, lang: page.lang, spellcheck: true });
  const noter = () => { f.corps = `${zoneTexte.value.replace(/\s+$/, "")}\n`; marquer(); };
  zoneTexte.addEventListener("input", noter);
  const inserer = (avant, apres = "", defaut = "") => {
    const { selectionStart: a, selectionEnd: b, value: v } = zoneTexte;
    zoneTexte.setRangeText(`${avant}${v.slice(a, b) || defaut}${apres}`, a, b, "end");
    zoneTexte.focus(); noter();
  };
  const enLigne = (signe, defaut) => { const { selectionStart: a, value: v } = zoneTexte; inserer(`${!a || v.slice(0, a).endsWith("\n\n") ? "" : v[a - 1] === "\n" ? "\n" : "\n\n"}${signe}`, "\n", defaut); };
  const lien = async () => {
    const r = await demanderLien({ lang: page.lang, texte: zoneTexte.value.slice(zoneTexte.selectionStart, zoneTexte.selectionEnd) });
    if (r) { zoneTexte.setRangeText(`[${r.texte}](${r.adresse})`, zoneTexte.selectionStart, zoneTexte.selectionEnd, "end"); zoneTexte.focus(); noter(); }
  };
  const photo = async () => {
    const image = await choisirImage("");
    if (!image) return;
    const texte = await demander({ titre: "Que voit-on sur la photo ?", oui: "Ajouter la photo", corps: [el("img", { className: "admin-apercu", src: contenu.url(image), alt: "" }), el("div", { className: "champ" }, el("label", { htmlFor: "p-texte" }, "Une courte phrase"), el("input", { id: "p-texte" }))],
      lire: () => { const v = $("#p-texte").value.trim(); if (!v) throw new Error("Écrivez une courte phrase, lue aux personnes aveugles."); return v; } });
    if (texte) enLigne("", `![${texte}](images/${image})`);
  };
  const pdf = async () => { const r = await choisirPdf(); if (r) inserer("[", `](documents/${r.nom})`, r.titre); };
  const apercu = el("iframe", { className: "admin-page", title: "Aperçu du texte", sandbox: "allow-same-origin", hidden: true });
  const outils = el("div", { className: "admin-outils", role: "group", ariaLabel: "Mise en forme" }, bouton("Titre", () => enLigne("## ", "Un sous-titre")), bouton("Gras", () => inserer("**", "**", "texte en gras")), bouton("Liste", () => enLigne("- ", "un élément")), bouton("Lien", lien), bouton("Photo", photo), bouton("PDF", pdf));
  const voir = bouton("Aperçu", () => {
    apercu.hidden = !apercu.hidden;
    zoneTexte.hidden = outils.hidden = !apercu.hidden;
    voir.textContent = apercu.hidden ? "Aperçu" : "Continuer à écrire";
    if (apercu.hidden) return;
    const site = R("site").lire();
    const html = window.markdownit({ html: true }).render(zoneTexte.value.replace(/\{(adresse_\w+)\}/g, (t, n) => site[n] ?? t)).replace(/src="images\/([^"]+)"/g, (_, i) => `src="${contenu.url(decodeURI(i))}"`);
    apercu.srcdoc = `<!doctype html><base href="${location.href.replace(/[^/]*$/, "")}"><meta charset="utf-8"><link rel="stylesheet" href="style/site.css"><body style="padding:24px"><div class="texte">${html}</div>`;
  });
  return el("section", { className: "admin-editeur" }, el("div", { className: "comite-barre" }, el("label", { className: "admin-etiquette", htmlFor: "corps" }, "Texte de la page"), voir), outils, zoneTexte, apercu,
    aide("Une ligne vide sépare deux paragraphes. Une ligne qui commence par ## est un sous-titre, **deux étoiles** mettent en gras. Appuyez sur « Aperçu » pour voir le résultat."));
}

// ---------- Modifications publiées ----------
function vueHistorique() {
  const liste = el("div", {}, el("p", { className: "en-cours", role: "status" }, "Un instant…"));
  if (essai) liste.replaceChildren(el("p", { className: "vide" }, "En essai, rien n'est publié. Ici, vous verrez chaque publication, avec un bouton pour revenir en arrière."));
  else appeler("GET", "/historique").then((faits) => liste.replaceChildren(faits.length ? el("table", { className: "comite-table" }, el("tbody", {}, faits.map((h) => el("tr", {},
    el("td", {}, new Intl.DateTimeFormat("fr-BE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" }).format(new Date(h.date))), el("td", {}, h.resume),
    el("td", {}, bouton("Annuler", async (e) => {
      if (contenu.changes().length) return dire("Publiez ou abandonnez d'abord vos modifications en cours.");
      if (!await demander({ titre: "Annuler cette modification ?", oui: "Revenir en arrière", corps: el("p", {}, `« ${h.resume} » : cette partie du site redevient comme avant. Vous pourrez annuler l'annulation.`) })) return;
      e.target.disabled = true;
      try { const { commit } = await appeler("POST", "/annuler", { commit: h.commit }); await rattraper(); editeurPage.oublier(); attendre(commit); afficher(); } catch (x) { echec(x); e.target.disabled = false; }
    }, "lien-efface")))))) : el("p", { className: "vide" }, "Rien n'a encore été publié depuis cette page.")), echec);
  return [titre("Modifications publiées"), aide("Une erreur ? Annulez la modification : le site redevient comme avant en une ou deux minutes."), liste];
}

// ---------- Afficher ----------
const fenetreListe = $("[data-fenetre]"), dansFenetre = $("[data-fenetre-contenu]");
let vueFenetre = ""; // la rubrique ouverte au-dessus de la page
function remplir(ou, nom, aOuvrir) {
  const parties = VUES[nom]().flat().filter(Boolean), suite = parties.filter((p) => typeof p === "function");
  ou.replaceChildren(...parties.filter((p) => typeof p !== "function"));
  if (aOuvrir != null) for (const s of suite) s(aOuvrir);
}
function afficher(aOuvrir) {
  if (vueFenetre) return remplir(dansFenetre, vueFenetre, aOuvrir);
  remplir(zone, vue, aOuvrir);
  zone.classList.toggle("large", ["lieux", "zones"].includes(vue));
  zone.classList.toggle("visuel", vue === "page");
  for (const a of $$("[data-vue]")) if (a.dataset.vue === vue) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
}
/** Ouvre la fenêtre du dessus. La suite attend qu'on la ferme. */
function ouvrirFenetre() {
  return new Promise((ok) => {
    fenetreListe.addEventListener("close", () => { vueFenetre = ""; dansFenetre.replaceChildren(); ok(); }, { once: true });
    if (!fenetreListe.open) fenetreListe.showModal();
    if (!$("details[open]", dansFenetre)) fenetreListe.scrollTop = 0;
  });
}
const vueDansFenetre = (nom, aOuvrir) => { vueFenetre = nom; fenetreListe.showModal(); afficher(aOuvrir); return ouvrirFenetre(); };
const fenetre = (t, champs) => { dansFenetre.replaceChildren(titre(t), el("div", { className: "formulaire admin-champs" }, champs)); return ouvrirFenetre(); };
/** Depuis la page : ouvre le plan sur un point, une zone, ou prêt à recevoir un nouveau point. */
function ouvrirVue(nom, { genre, point = "", zone: z = "", poser = false }) {
  if (genre) genreMontre = genre;
  pointChoisi = point; zoneChoisie = z; poserDabord = poser;
  ouvrir(nom, true);
}
function ouvrir(nom, depuisPage = false) {
  if (fenetreListe.open) fenetreListe.close();
  venuDeLaPage = depuisPage;
  vue = Object.hasOwn(VUES, nom) ? nom : "page";
  history.replaceState(null, "", `#${vue}`);
  erreur.textContent = "";
  afficher();
  zone.scrollTop = 0;
  scrollTo(0, 0);
  zone.focus({ preventScroll: true });
}
/** Ce qui a changé, en mots : « Affiches, Dates et éditions ». */
function resumer() {
  const noms = new Set();
  for (const f of contenu.changes()) {
    const cle = f.chemin.startsWith("reglages/") ? f.chemin.slice(9).replace(/\.\w+$/, "") : "";
    if (cle === "plan_fond") noms.add("Zones");
    else if (cle === "plan") { if (JSON.stringify(f.lire("lieux")) !== JSON.stringify(jsDe(f, "lieux"))) noms.add("Points de vente et lieux"); if (JSON.stringify(f.lire("zones")) !== JSON.stringify(jsDe(f, "zones"))) noms.add("Zones"); }
    else if (cle) noms.add(NOMS[{ edition: "dates", site: "infos" }[cle] ?? cle]);
    else { const p = toutesPages.find((x) => x.chemin === f.chemin); const cachee = Boolean(f.lire("cachee"));
      noms.add(p ? `page ${toutesPages.find((x) => x.cle === p.cle && x.lang === "fr").titre}${cachee === Boolean(f.lireDepart("cachee")) ? "" : cachee ? " cachée" : " remise"}` : "Newsletters"); }
  }
  return [...noms];
}
const jsDe = (f, cle) => { f.avant ??= new f.constructor(f.chemin, { texte: f.origine, sha: f.sha }); if (f.avant.origine !== f.origine) f.avant = new f.constructor(f.chemin, { texte: f.origine, sha: f.sha }); return f.avant.lire(cle); };
let enCours = false;
function marquer() {
  const noms = resumer(), barre = $("[data-barre]");
  if (noms.length && !enCours) attente = "";
  barre.hidden = !noms.length && !attente;
  $("[data-barre-texte]").textContent = noms.length ? `${noms.length > 3 ? `${noms.slice(0, 3).join(", ")} et ${noms.length - 3} autre${noms.length > 4 ? "s" : ""}` : noms.join(", ")} : pas encore en ligne.` : attente;
  $(".boutons", barre).hidden = !noms.length;
}

// ---------- Publier ----------
async function appeler(methode, chemin, corps) {
  const reponse = await fetch(`/api/site${chemin}`, { method: methode, body: corps && JSON.stringify(corps), headers: { ...(corps && { "Content-Type": "application/json" }), ...(jeton && { Authorization: `Bearer ${jeton}` }) } });
  const rep = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw Object.assign(new Error(rep.erreur || `Erreur ${reponse.status}`), { code: reponse.status });
  return rep;
}
function echec(e) {
  if (e.code === 401) { quitter("Votre session est terminée. Reconnectez-vous : vos modifications non publiées sont encore là."); return; }
  erreur.textContent = `Cela n'a pas marché. ${e.message}`;
}
const enBase64 = (blob) => new Promise((ok, non) => { const l = new FileReader(); l.onload = () => ok(l.result.split(",")[1]); l.onerror = () => non(l.error); l.readAsDataURL(blob); });

/** Les prix à écrire aussi dans Baserow, s'ils ont changé depuis la dernière publication. */
function prixChanges() {
  const f = R("site"), prix = f.lire("prix");
  return JSON.stringify(prix) === JSON.stringify(f.lireDepart("prix")) ? null : prix;
}
const demanderSecret = () => {
  const c = el("input", { type: "password", id: "secret-prix", required: true, autocomplete: "current-password" });
  return demander({ titre: "Changer aussi les prix dans Baserow", oui: "Changer et publier", lire: () => c.value,
    corps: [el("p", {}, "Le nouveau prix s'écrit pour toutes les places du tableau Emplacements. Les réservations déjà faites gardent leur prix."),
      el("div", { className: "champ" }, el("label", { htmlFor: c.id }, "Votre mot de passe Baserow"), c, aide("Demandé pour ce changement seulement. Il n'est pas gardé."))] });
};

/** Les pages changées dans une langue et pas dans les autres : un rappel, pas une erreur. */
function traductionsOubliees() {
  const change = new Set(contenu.changes().map((f) => f.chemin)), cles = new Set(toutesPages.filter((p) => change.has(p.chemin)).map((p) => p.cle));
  return [...cles].flatMap((cle) => {
    const soeurs = toutesPages.filter((p) => p.cle === cle), reste = soeurs.filter((p) => !change.has(p.chemin));
    return reste.length ? [`${soeurs.find((p) => p.lang === "fr").titre} : pas en ${reste.map((p) => LANGUES.find(([l]) => l === p.lang)[1].toLowerCase()).join(" ni en ")}`] : [];
  });
}

$("[data-publier]").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  editeurPage.lacher();
  erreur.textContent = "";
  if (!contenu.changes().length) return;
  const soucis = verifier(contenu, adresses);
  if (soucis.length) {
    await demander({ titre: "À corriger avant de publier", oui: "Corriger", corps: el("ul", { className: "admin-soucis" }, soucis.map((s) => el("li", {}, s.texte))), lire: () => {
      const [s] = soucis, p = toutesPages.find((x) => x.chemin === s.chemin);
      if (p) editeurPage.ouvrirPage(p);
      ouvrir(p ? "page" : s.vue);
      return true;
    } });
    return;
  }
  const noms = resumer(), oubliees = traductionsOubliees();
  if (!await demander({ titre: essai ? "Publier (essai)" : "Publier sur le site ?", oui: essai ? "D'accord" : "Publier", corps: [el("p", {}, essai ? "En essai, rien n'est publié. En vrai, ces parties du site changeraient en une ou deux minutes :" : "Ces parties du site changent en une ou deux minutes :"), el("ul", { className: "admin-soucis" }, noms.map((n) => el("li", {}, n))),
    oubliees.length > 0 && el("p", {}, "À traduire aussi, si c'est une information :"), oubliees.length > 0 && el("ul", { className: "admin-soucis" }, oubliees.map((n) => el("li", {}, n)))].filter(Boolean) }) || essai) return;
  const tarifs = prixChanges(), secret = tarifs && await demanderSecret();
  if (tarifs && !secret) return;
  b.disabled = enCours = true;
  zone.inert = true;
  try {
    const fichiers = [];
    // Baserow d'abord : si le mot de passe est refusé, rien n'est publié. Recommencer est sans danger.
    if (tarifs) { b.textContent = "Prix dans Baserow…"; comite.reprendre(jeton); await comite.changerReglages("tarifs", { ...tarifs, mot_de_passe: secret, site: false }); }
    for (const { chemin, fichier, noter } of contenu.ajouts()) {
      b.textContent = "Envoi des images…";
      noter.sha ??= (await appeler("POST", "/fichier", { contenu: await enBase64(fichier) })).sha;
      fichiers.push({ chemin, sha: noter.sha });
    }
    b.textContent = "Publication…";
    const changes = contenu.changes(), envois = changes.map((f) => ({ chemin: f.chemin, texte: f.texte, avant: f.sha }));
    const rep = await appeler("POST", "/publier", { resume: noms.join(", "), fichiers: [...envois, ...fichiers] });
    for (const x of envois) contenu.recevoir(x.chemin, { texte: x.texte, sha: rep.sha[x.chemin] });
    for (const { chemin } of fichiers) contenu.nouveaux.get(chemin).enLigne = true;
    sources.commit = rep.commit;
    attendre(rep.commit);
    editeurPage.oublier();
    afficher();
  } catch (x) { echec(x); }
  b.disabled = enCours = zone.inert = false;
  b.textContent = "Publier";
  marquer();
});
$("[data-abandonner]").addEventListener("click", async () => {
  if (!await demander({ titre: "Abandonner vos modifications ?", oui: "Abandonner", corps: el("p", {}, "Tout ce que vous avez changé depuis la dernière publication sera perdu.") })) return;
  contenu.abandonner(); editeurPage.oublier(); marquer(); afficher();
});
addEventListener("beforeunload", (e) => { if (contenu?.changes().length && !essai) e.preventDefault(); });

// version.json dit quelle version est en ligne : on le relit jusqu'à voir la nôtre.
let attente = "", suivi = 0;
const passees = new Set();
async function attendre(commit) {
  const moi = ++suivi, debut = Date.now();
  attente = "Mise en ligne en cours. Le site change dans une ou deux minutes.";
  marquer();
  while (moi === suivi) {
    await new Promise((ok) => setTimeout(ok, 6000));
    const enLigne = await fetch(`version.json?${Date.now()}`, { cache: "no-store" }).then((r) => r.json()).then((v) => v.commit, () => "");
    if (moi !== suivi) return;
    // Une autre publication, plus récente, contient aussi la nôtre.
    if (enLigne && (enLigne === commit || !passees.has(enLigne))) { passees.add(enLigne); attente = "C'est en ligne."; marquer(); setTimeout(() => { if (moi === suivi) { attente = ""; marquer(); } }, 15000); return; }
    if (Date.now() - debut > 8 * 60_000) { attente = "La mise en ligne prend plus de temps que d'habitude. Le site n'a pas encore changé. Vous pouvez annuler dans « Modifications publiées »."; marquer(); return; }
  }
}
/** Prend ce qui a été publié depuis la construction de cette page. */
async function rattraper() {
  const rep = await appeler("GET", `/etat?depuis=${sources.commit}`);
  for (const [chemin, f] of Object.entries(rep.fichiers)) contenu.recevoir(chemin, f);
  for (const chemin of rep.images) if (chemin.startsWith("contenu/images/")) contenu.images.add(chemin.slice(15)); else contenu.documents.add(chemin.slice(18));
  sources.commit = rep.commit;
}

// ---------- Connexion ----------
const comite = serveur && ouvrirServeur(serveur);
const formulaire = $("[data-connexion]");
function quitter(message = "") {
  sessionStorage.removeItem(SESSION);
  jeton = "";
  $(".comite").classList.remove("ouvert");
  $(".comite-contenu").hidden = true;
  formulaire.hidden = false;
  erreur.textContent = message;
}
async function entrer() {
  $("[data-chargement]").hidden = false;
  try {
    if (!essai && !contenu.changes().length) { await rattraper(); editeurPage.oublier(); }
    formulaire.hidden = true;
    $(".comite-contenu").hidden = false;
    $(".comite").classList.add("ouvert");
    ouvrir(location.hash.slice(1));
    marquer();
  } catch (e) { if (e.code === 401) quitter("Connectez-vous pour modifier le site."); else erreur.textContent = `La page ne s'est pas ouverte. ${e.message}`; }
  $("[data-chargement]").hidden = true;
}
formulaire.addEventListener("submit", async (e) => {
  e.preventDefault();
  const b = $("[type=submit]", formulaire), texte = b.textContent, { email, mot_de_passe: secret } = formulaire.elements;
  b.disabled = true; b.textContent = "Un instant…"; erreur.textContent = "";
  try {
    jeton = await comite.connecter(email.value, secret.value);
    sessionStorage.setItem(SESSION, jeton);
    secret.value = "";
    await entrer();
  } catch (x) { erreur.textContent = x.message; }
  b.disabled = false; b.textContent = texte;
});
$("[data-quitter]").addEventListener("click", async () => {
  if (contenu.changes().length && !await demander({ titre: "Se déconnecter ?", oui: "Se déconnecter", corps: el("p", {}, "Vos modifications ne sont pas publiées. Elles seront perdues si vous fermez la page.") })) return;
  quitter();
});

// ---------- Ouverture ----------
for (const a of $$("[data-vue]")) a.addEventListener("click", (e) => { e.preventDefault(); if (a.dataset.vue === "pages") pageOuverte = null; ouvrir(a.dataset.vue); });
for (const b of $$("[data-ferme]")) b.addEventListener("click", () => b.closest("dialog").close());
document.body.append(el("datalist", { id: "pages-du-site" }, toutesPages.map((p) => el("option", { value: p.adresse }, `${p.titre} (${p.lang})`))));
try {
  sources = await fetch("administration.json", { cache: "no-store" }).then((r) => r.json());
  contenu = ouvrirContenu(sources);
  passees.add(sources.commit);
  editeurPage = creerEditeur({ sources, contenu, pages: toutesPages, groupes, outils: { el, bouton, demander, choisirImage, choisirPdf, demanderLien, marquer, dire, fenetre, vueDansFenetre, champsElement, ouvrirVue, ajouterSuivante } });
  essai = !await fetch("/api/site/pret").then((r) => r.json()).then((r) => r.pret === true, () => false);
  $("[data-essai]").hidden = !essai;
  $("[data-quitter]").hidden = essai;
  if (essai) await entrer();
  else {
    jeton = sessionStorage.getItem(SESSION) ?? "";
    if (jeton) await entrer(); else formulaire.hidden = false;
  }
} catch (e) { erreur.textContent = `La page ne s'est pas ouverte. ${e.message}`; }
$("[data-chargement]").hidden = true;
