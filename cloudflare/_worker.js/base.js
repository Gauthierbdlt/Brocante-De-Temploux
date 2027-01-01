// Le seul fichier qui parle à Baserow. Pour une autre base de données, réécrivez les fonctions renvoyées par ouvrirBase
// (style/exemples.js en donne une version en mémoire). Les noms des tableaux et des colonnes sont dans tableaux.js.
// La clé est chez l'hébergeur, sous le nom BASEROW_JETON. Elle ne doit jamais être écrite ici.
import { Refus } from "./refus.js";
import { sousLaLimite } from "./limite.js";
import { TABLEAUX } from "./tableaux.js";

export const ADRESSE = "https://baserow-brocante.srv2194779.hstgr.cloud"; // le Baserow du comité, sauf si BASEROW_ADRESSE en donne un autre
const PAR_PAGE = 200; // le maximum de Baserow
const PAGES_MAX = 40; // 8 000 lignes : un hébergeur limite le nombre d'appels par demande
const DUREE_SESSION = 4 * 3600 * 1000;

let connus = null; // les numéros des tableaux et leurs colonnes, gardés en mémoire
let connusDe = "";

const PAS_PRETE = "Les tableaux de la brocante ne sont pas encore prêts dans Baserow";

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const octets = (t) => new TextEncoder().encode(t);

export function ouvrirAppels(env) {
  const adresse = (env.BASEROW_ADRESSE || ADRESSE).trim().replace(/\/$/, "");
  return async function appeler(methode, chemin, corps, autorisation) {
    for (let essai = 0; ; essai++) {
      const reponse = await fetch(`${adresse}/api${chemin}`, {
        method: methode,
        headers: { ...(autorisation && { Authorization: autorisation }), ...(corps && !(corps instanceof FormData) && { "Content-Type": "application/json" }) },
        body: corps instanceof FormData ? corps : corps && JSON.stringify(corps),
      });
      // Baserow n'accepte que quelques appels à la fois : on réessaie un peu plus tard.
      if (reponse.status === 429 && essai < 3) { await pause(300 * 2 ** essai); continue; }
      return { ok: reponse.ok, code: reponse.status, contenu: await reponse.json().catch(() => null) };
    }
  };
}
/** Connecte un compte Baserow. Donne son autorisation, valable quelques minutes. */
export async function connecterCompte(appeler, email, motDePasse) {
  const compte = await appeler("POST", "/user/token-auth/", { email, password: motDePasse });
  if (compte.code >= 500 || compte.code === 429) throw new Error(`Connexion à Baserow : ${compte.code}`);
  if (!compte.ok) throw new Refus(401, "Baserow n'a pas reconnu cette adresse et ce mot de passe. Ce sont ceux de votre compte Baserow.");
  if (compte.contenu.two_factor_auth) throw new Refus(403, "Ce compte Baserow demande un second code, que cette page ne sait pas lire. Utilisez un compte sans second code.");
  return `JWT ${compte.contenu.access_token}`;
}

// Dans la formule des prix, le premier nombre est celui du chapiteau, le second celui de la rue.
const PRIX_FORMULE = /(field\(\s*(["'])SUPERFICIE\2\s*\)\s*\*\s*)(\d+(?:\.\d+)?)/g;
const FORMULES_PRIX = [["prix_1_jour", "chapiteau_un_jour", "un_jour"], ["prix_2_jours", "chapiteau_deux_jours", "deux_jours"]];
const prixDans = (formule) => { const n = /chapiteau/i.test(formule ?? "") ? [...formule.matchAll(PRIX_FORMULE)].map((m) => Number(m[3])) : []; return n.length === 2 ? n : null; };

/** « edition » est l'année en préparation : celle d'une réservation écrite à la main dans Baserow. */
export function ouvrirBase(env, { edition } = {}) {
  const cle = env.BASEROW_JETON?.trim();
  if (!cle) throw new Refus(503, "Le site n'est pas encore relié à Baserow : la clé manque chez l'hébergeur");
  const appels = ouvrirAppels(env);
  const appeler = (methode, chemin, corps) => appels(methode, chemin, corps, `Token ${cle}`);
  const exiger = (reponse) => {
    if (reponse.ok) return reponse.contenu;
    if (reponse.code === 404) connus = null;
    if (/NO_PERMISSION/.test(reponse.contenu?.error ?? "")) throw new Refus(503, "La clé du site n'a pas tous les droits dans Baserow. Dans « Jetons de base de données », cochez créer, lire, modifier et supprimer");
    if (reponse.code === 401) throw new Refus(503, "Baserow refuse la clé du site");
    // Le détail d'une erreur peut reprendre ce qu'une personne a écrit : on ne garde que son nom.
    throw new Error(`Baserow : ${reponse.code} ${reponse.contenu?.error ?? ""}`);
  };

  // ---------- Les tableaux, retrouvés par leur nom ----------
  async function tableau(nom) {
    // Un tableau ajouté depuis la dernière lecture : on regarde de nouveau.
    if (!connus || connusDe !== cle || !connus[nom]) {
      const toutes = exiger(await appeler("GET", "/database/tables/all-tables/"));
      // D'autres bases de l'espace peuvent avoir un tableau du même nom : on prend celle qui les contient tous.
      const bases = {};
      for (const t of toutes) (bases[t.database_id] ??= {})[t.name] ??= t.id;
      const titres = Object.values(TABLEAUX).filter((t) => !t.facultatif).map((t) => t.nom);
      const completes = Object.values(bases).filter((b) => titres.every((titre) => b[titre]));
      if (!completes.length) throw new Refus(503, PAS_PRETE);
      if (completes.length > 1) throw new Refus(503, "Baserow contient deux bases avec les mêmes tableaux. Videz la corbeille de Baserow, ou limitez la clé du site à une seule");
      const trouves = Object.fromEntries(Object.entries(TABLEAUX).map(([code, { nom: titre }]) => [code, completes[0][titre]]));
      [connus, connusDe] = [trouves, cle];
    }
    if (!connus[nom]) throw new Refus(409, `Il manque le tableau « ${TABLEAUX[nom].nom} » dans Baserow. Cliquez sur « Préparer Baserow » dans le menu`);
    return connus[nom];
  }
  const chemin = async (nom, suite = "") => `/database/rows/table/${await tableau(nom)}/${suite}`;
  const colonne = (nom, champ) => TABLEAUX[nom].champs[champ][0];

  // ---------- Traduire une ligne ----------
  // Baserow donne les nombres en texte, les choix avec leur couleur et les liens avec leur titre.
  function lire(nom, ligne) {
    const { champs, apres } = TABLEAUX[nom], sortie = { id: ligne.id };
    for (const [champ, [titre, { type, choix, lire: traduire, calculer }]] of Object.entries(champs)) {
      const v = ligne[titre];
      if (calculer) sortie[champ] = calculer(sortie);
      else if (traduire) sortie[champ] = traduire(v);
      else if (type === "number") sortie[champ] = v === null || v === "" || v === undefined ? null : Number(v);
      else if (type === "boolean") sortie[champ] = Boolean(v);
      else if (type === "date") sortie[champ] = v || null;
      else if (type === "single_select") sortie[champ] = v ? Object.keys(choix).find((c) => choix[c] === v.value) ?? v.value : "";
      else if (type === "link_row") sortie[champ] = (v ?? []).map((l) => l.id);
      else sortie[champ] = v ?? "";
    }
    return apres ? apres(sortie, edition) : sortie;
  }
  function ecrire(nom, valeurs) {
    const { champs, avant } = TABLEAUX[nom], sortie = {};
    for (const [champ, v] of Object.entries(avant ? avant(valeurs) : valeurs)) {
      const [titre, { type, choix, ecrire: traduire, seul, number_decimal_places: decimales }] = champs[champ];
      if (!titre || seul) continue; // calculé par le site ou par Baserow
      if (traduire) sortie[titre] = traduire(v);
      else if (type === "single_select") sortie[titre] = v ? choix[v] ?? v : null;
      else if (type === "number") sortie[titre] = v == null || v === "" ? null : Math.round(v * 10 ** decimales) / 10 ** decimales;
      else if (type === "date") sortie[titre] = v || null;
      else sortie[titre] = v;
    }
    return sortie;
  }
  const refuserDouble = (reponse) => {
    if (reponse.contenu?.error === "ERROR_FIELD_DATA_CONSTRAINT") throw new Refus(409, "Ce numéro existe déjà");
    return exiger(reponse);
  };
  const page = async (nom, reglages) => exiger(await appeler("GET", await chemin(nom, `?${new URLSearchParams({ user_field_names: "true", size: PAR_PAGE, ...reglages })}`)));

  // ---------- Le jeton du comité, signé avec la clé de Baserow : changer la clé déconnecte tout le monde ----------
  const cleSession = () => crypto.subtle.importKey("raw", octets(`comite:${cle}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const enHexa = (tampon) => [...new Uint8Array(tampon)].map((o) => o.toString(16).padStart(2, "0")).join("");
  const depuisHexa = (t) => Uint8Array.from(t.match(/../g), (o) => parseInt(o, 16));

  return {
    sousLaLimite,
    /** Une signature que seul le site peut faire, pour un lien envoyé par e-mail. Changer la clé de Baserow la change. */
    async signer(texte) {
      const c = await crypto.subtle.importKey("raw", octets(`lien:${cle}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      return enHexa(await crypto.subtle.sign("HMAC", c, octets(texte))).slice(0, 32);
    },

    /** Toutes les lignes d'un tableau, dans l'ordre de leur création. « recentes » : d'un tableau trop long, seulement les dernières lignes. */
    async lister(nom, { sauf, recentes } = {}) {
      const reglages = sauf ? { exclude: colonne(nom, sauf) } : {}; // une colonne lourde qui ne sert pas ici
      const premiere = await page(nom, { page: 1, ...reglages });
      const pages = Math.ceil(premiere.count / PAR_PAGE);
      if (pages > PAGES_MAX && !recentes) throw new Refus(507, `Le tableau « ${TABLEAUX[nom].nom} » est trop long. Archivez les anciennes années dans Baserow`);
      const debut = Math.max(2, pages - PAGES_MAX + 2);
      const suite = await Promise.all(Array.from({ length: Math.max(0, pages - debut + 1) }, (_, i) => page(nom, { page: debut + i, ...reglages })));
      return [...(debut === 2 ? [premiere] : []), ...suite].flatMap((p) => p.results).map((l) => lire(nom, l));
    },
    async trouver(nom, champ, valeur) {
      const { results } = await page(nom, { [`filter__${colonne(nom, champ)}__equal`]: valeur, size: 1 });
      return results[0] ? lire(nom, results[0]) : null;
    },
    async lire(nom, id) {
      const reponse = await appeler("GET", await chemin(nom, `${id}/?user_field_names=true`));
      return reponse.code === 404 ? null : lire(nom, exiger(reponse));
    },
    /** Refuse (409) si une valeur qui doit rester unique existe déjà. */
    async creer(nom, valeurs) {
      return lire(nom, refuserDouble(await appeler("POST", await chemin(nom, "?user_field_names=true"), ecrire(nom, valeurs))));
    },
    async modifier(nom, id, valeurs) {
      const reponse = await appeler("PATCH", await chemin(nom, `${id}/?user_field_names=true`), ecrire(nom, valeurs));
      return reponse.code === 404 ? null : lire(nom, refuserDouble(reponse));
    },
    /** Ajoute plusieurs lignes à la fois. */
    async creerPlusieurs(nom, lignes) {
      const faites = [];
      for (let i = 0; i < lignes.length; i += PAR_PAGE) faites.push(...refuserDouble(await appeler("POST", await chemin(nom, "batch/?user_field_names=true"), { items: lignes.slice(i, i + PAR_PAGE).map((l) => ecrire(nom, l)) })).items);
      return faites.map((l) => lire(nom, l));
    },
    /** Change plusieurs lignes à la fois, chacune avec son « id ». */
    async enregistrer(nom, lignes) {
      const faites = [];
      for (let i = 0; i < lignes.length; i += PAR_PAGE) {
        const items = lignes.slice(i, i + PAR_PAGE).map(({ id, ...valeurs }) => ({ id, ...ecrire(nom, valeurs) }));
        faites.push(...refuserDouble(await appeler("PATCH", await chemin(nom, "batch/?user_field_names=true"), { items })).items);
      }
      return faites.map((l) => lire(nom, l));
    },
    async supprimer(nom, id) {
      const reponse = await appeler("DELETE", await chemin(nom, `${id}/`));
      if (reponse.code !== 404) exiger(reponse);
      return reponse.code !== 404;
    },

    /** Dépose une photo dans Baserow et donne son adresse publique. */
    async deposer(photo, nom) {
      const formulaire = new FormData();
      formulaire.append("file", new Blob([photo], { type: "image/jpeg" }), nom);
      const reponse = await appels("POST", "/user-files/upload-file/", formulaire, `Token ${cle}`);
      const { url } = exiger(reponse);
      return /^https:/.test(url) ? url : (env.BASEROW_ADRESSE || ADRESSE).trim().replace(/\/$/, "") + new URL(url).pathname;
    },

    /** Les prix au m² et au mètre de table, lus dans les formules du tableau Emplacements. Null si le comité a écrit une autre formule. */
    async tarifs() {
      const champs = exiger(await appeler("GET", `/database/fields/table/${await tableau("emplacements")}/`)), tarifs = {};
      for (const [champ, chapiteau, rue] of FORMULES_PRIX) {
        const lus = prixDans(champs.find((c) => c.name === colonne("emplacements", champ))?.formula);
        if (!lus) return null;
        [tarifs[chapiteau], tarifs[rue]] = lus;
      }
      return tarifs;
    },
    /** Remplace les prix dans les deux formules, sans toucher au reste. La clé du site n'en a pas le droit : il faut le mot de passe de la personne. */
    async changerTarifs(email, motDePasse, tarifs) {
      const autorisation = await connecterCompte(appels, email, motDePasse), champs = exiger(await appeler("GET", `/database/fields/table/${await tableau("emplacements")}/`));
      const aChanger = FORMULES_PRIX.map(([champ, ...cles]) => {
        const c = champs.find((x) => x.name === colonne("emplacements", champ));
        if (!prixDans(c?.formula)) throw new Refus(409, `La formule de ${colonne("emplacements", champ)} a été changée dans Baserow. Changez les prix là-bas, dans le tableau Emplacements`);
        let rang = 0;
        return { id: c.id, avant: c.formula, formule: c.formula.replace(PRIX_FORMULE, (tout, debut) => debut + tarifs[cles[rang++]]) };
      }).filter((c) => c.avant !== c.formule);
      for (const { id, formule } of aChanger) {
        const reponse = await appels("PATCH", `/database/fields/${id}/`, { formula: formule }, autorisation);
        if (reponse.code === 401 || reponse.code === 403 || /PERMISSION|USER_NOT/.test(reponse.contenu?.error ?? "")) throw new Refus(403, "Votre compte Baserow n'a pas le droit de changer les prix. Demandez à un administrateur de l'espace");
        exiger(reponse);
      }
    },

    /** Vrai quand rien ne manque dans Baserow. */
    async prete() {
      try { await tableau("demandes"); return true; } catch (e) { if (e instanceof Refus && e.message === PAS_PRETE) return false; throw e; }
    },
    /** Le comité se connecte avec son compte Baserow, s'il est membre de l'espace. */
    async connecter(email, motDePasse) {
      const autorisation = await connecterCompte(appels, email, motDePasse);
      const membre = await appels("GET", `/database/fields/table/${await tableau("demandes")}/`, undefined, autorisation);
      if (membre.code >= 500 || membre.code === 429) throw new Error(`Connexion à Baserow : ${membre.code}`);
      // N'importe qui peut avoir un compte sur ce serveur : seul l'accès au tableau des demandes ouvre la page.
      if (!membre.ok) throw new Refus(403, "Ce compte Baserow n'a pas accès à la base de la brocante. Demandez une invitation à l'administrateur.");
      const contenu = `${Date.now() + DUREE_SESSION}.${enHexa(octets(email.trim().toLowerCase()))}`;
      return `${contenu}.${enHexa(await crypto.subtle.sign("HMAC", await cleSession(), octets(contenu)))}`;
    },
    /** L'adresse de la personne connectée, ou « faux ». */
    async jetonValable(jeton) {
      const [, contenu, fin, qui, signature] = /^((\d{13})\.((?:[0-9a-f]{2}){3,200}))\.([0-9a-f]{64})$/.exec(jeton) ?? [];
      if (!contenu || Number(fin) < Date.now()) return false;
      return await crypto.subtle.verify("HMAC", await cleSession(), depuisHexa(signature), octets(contenu)) && new TextDecoder().decode(depuisHexa(qui));
    },
    /** Après une installation, les tableaux sont à chercher de nouveau. */
    oublier() { connus = null; },
  };
}
