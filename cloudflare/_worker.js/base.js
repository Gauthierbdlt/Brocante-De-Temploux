// Le seul fichier qui connaît Baserow. Pour une autre base de données, réécrivez ces fonctions.
// La clé est dans Cloudflare, sous le nom BASEROW_JETON. Elle ne doit jamais être écrite ici.
import { Refus } from "./refus.js";

const NOMBRES = ["edition", "facade", "profondeur", "laissez_passer", "montant", "envois"];
const DATES = ["recue_le", "modifiee_le", "paiement_demande_le", "paye_le"];
const COLONNES = [
  "numero", "recue_le", "modifiee_le", "edition", "langue", "situation", "prenom", "nom", "rue", "numero_maison",
  "code_postal", "localite", "gsm", "telephone", "email", "tva", "genre", "jours", "facade", "profondeur", "circuits",
  "collections", "emplacements_souhaites", "laissez_passer", "remarque", "statut", "zone", "emplacement", "contiguite_confirmee", "montant", "paiement_demande_le",
  "paye_le", "note", "reference", "envois",
];
const CACHEES = ["reference", "envois"]; // jamais montrées au comité
const UNIQUES = { demandes: ["numero", "reference"], numeros: ["numero"] };
const PAR_PAGE = 200; // le maximum de Baserow
const DEMANDES_PAR_JOUR = 400; // au-delà, c'est sans doute un robot
const DUREE_SESSION = 4 * 3600 * 1000;

// Gardés en mémoire tant que Cloudflare laisse tourner le programme.
let tables = null;
let tablesDe = "";
let verifiees = false;
const essais = new Map();

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const octets = (t) => new TextEncoder().encode(t);

export function ouvrirBase(env) {
  const cle = env.BASEROW_JETON;
  const adresse = (env.BASEROW_ADRESSE || "https://api.baserow.io").replace(/\/$/, "");
  if (!cle) throw new Refus(503, "Les réservations ne sont pas encore reliées à Baserow");

  async function appeler(methode, chemin, corps, autorisation = `Token ${cle}`) {
    for (let essai = 0; ; essai++) {
      const reponse = await fetch(`${adresse}/api${chemin}`, {
        method: methode,
        headers: { ...(autorisation && { Authorization: autorisation }), ...(corps && { "Content-Type": "application/json" }) },
        body: corps && JSON.stringify(corps),
      });
      // Baserow n'accepte que quelques appels à la fois : on réessaie un peu plus tard.
      if (reponse.status === 429 && essai < 3) { await pause(300 * 2 ** essai); continue; }
      const contenu = await reponse.json().catch(() => null);
      return { ok: reponse.ok, code: reponse.status, contenu };
    }
  }
  const exiger = (reponse) => {
    if (reponse.ok) return reponse.contenu;
    if (reponse.code === 404) tables = null;
    // Le détail d'une erreur peut reprendre ce que l'exposant a écrit : on ne garde que son nom.
    throw new Error(`Baserow : ${reponse.code} ${reponse.contenu?.error ?? ""}`);
  };

  // ---------- Les tableaux, retrouvés par leur nom ----------
  async function table(nom) {
    if (!tables || tablesDe !== cle) {
      const toutes = exiger(await appeler("GET", "/database/tables/all-tables/"));
      const trouvees = {};
      for (const voulue of [...Object.keys(UNIQUES), "Emplacements"]) {
        const memes = toutes.filter((t) => t.name === voulue);
        if (memes.length !== 1) throw new Error(`Baserow : ${memes.length} tableau(x) « ${voulue} » au lieu d'un seul`);
        trouvees[voulue] = memes[0].id;
      }
      [tables, tablesDe, verifiees] = [trouvees, cle, false];
    }
    return tables[nom];
  }

  // Baserow ignore sans rien dire une colonne inconnue, et sans contrainte il accepte deux fois le même numéro.
  async function verifierTableaux() {
    if (tables && verifiees) return;
    const manques = [];
    for (const [nom, uniques] of Object.entries(UNIQUES)) {
      const champs = exiger(await appeler("GET", `/database/fields/table/${await table(nom)}/`));
      for (const colonne of nom === "demandes" ? COLONNES : uniques) {
        const champ = champs.find((c) => c.name === colonne);
        if (!champ) manques.push(`colonne ${nom}.${colonne}`);
        else if (uniques.includes(colonne) && !champ.field_constraints?.length) manques.push(`contrainte d'unicité ${nom}.${colonne}`);
      }
    }
    if (manques.length) throw new Error(`Baserow, il manque : ${manques.join(", ")}`);
    verifiees = true;
  }

  // ---------- Les lignes ----------
  const lignes = async (nom, options = "") => `/database/rows/table/${await table(nom)}/${options}`;
  const chercher = async (nom, reglages) =>
    exiger(await appeler("GET", await lignes(nom, `?${new URLSearchParams({ user_field_names: "true", ...reglages })}`)));

  /** Renvoie « faux » si une valeur qui doit rester unique existe déjà. */
  async function ajouter(nom, valeurs) {
    const reponse = await appeler("POST", await lignes(nom, "?user_field_names=true"), valeurs);
    if (reponse.contenu?.error === "ERROR_FIELD_DATA_CONSTRAINT") return false;
    exiger(reponse);
    return true;
  }

  const ranger = (valeurs) => Object.fromEntries(Object.entries(valeurs).map(([nom, v]) =>
    [nom, NOMBRES.includes(nom) && v !== null ? Math.round(v * 100) / 100 : v]));

  // Baserow donne les nombres en texte et les choix avec leur couleur.
  function lire(ligne) {
    return Object.fromEntries(COLONNES.map((nom) => {
      const v = ligne[nom]?.value ?? ligne[nom] ?? "";
      if (NOMBRES.includes(nom)) return [nom, v === "" ? null : Number(v)];
      return [nom, DATES.includes(nom) ? v || null : v];
    }));
  }
  const montrer = (ligne) => {
    const demande = lire(ligne);
    for (const nom of CACHEES) delete demande[nom];
    return demande;
  };

  const ligneDe = async (colonne, valeur) =>
    (await chercher("demandes", { [`filter__${colonne}__equal`]: valeur, size: 1 })).results[0] ?? null;

  async function trouverParReference(reference) {
    const ligne = await ligneDe("reference", reference);
    return ligne && lire(ligne);
  }

  // ---------- Le numéro : 261227-001, la date de la demande puis l'ordre du jour ----------
  // Le tableau « numeros » retient les numéros donnés aujourd'hui : un numéro effacé n'est jamais redonné.
  async function numeroter() {
    const jour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date()).slice(2).replaceAll("-", "");
    const { results } = await chercher("numeros", { filter__numero__contains: `${jour}-`, order_by: "-numero", size: 1 });
    let ordre = Number(results[0]?.numero.split("-")[1] ?? 0);
    if (!ordre) await oublierLesJoursPasses(jour).catch(console.error);
    for (let essai = 0; essai < 10; essai++) {
      if (++ordre > DEMANDES_PAR_JOUR) throw new Refus(429, "Trop de demandes aujourd'hui, réessayez demain");
      const numero = `${jour}-${String(ordre).padStart(3, "0")}`;
      if (await ajouter("numeros", { numero })) return numero; // sinon, une autre demande vient de le prendre
    }
    throw new Error("Aucun numéro libre");
  }

  async function oublierLesJoursPasses(jour) {
    const { results } = await chercher("numeros", { filter__numero__contains_not: `${jour}-`, size: PAR_PAGE });
    if (results.length) exiger(await appeler("POST", await lignes("numeros", "batch-delete/"), { items: results.map((l) => l.id) }));
  }

  // ---------- Le jeton du comité, signé avec la clé de Baserow : changer la clé déconnecte tout le monde ----------
  const cleSession = () => crypto.subtle.importKey("raw", octets(`comite:${cle}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const enHexa = (tampon) => [...new Uint8Array(tampon)].map((o) => o.toString(16).padStart(2, "0")).join("");

  return {
    /** Freine les envois en rafale. Compte à part dans chaque centre de Cloudflare : c'est un frein, pas un mur. */
    async sousLaLimite(quoi, maximum) {
      const heure = Math.floor(Date.now() / 3_600_000);
      for (const [nom, e] of essais) if (e.heure !== heure) essais.delete(nom);
      const nombre = (essais.get(quoi)?.nombre ?? 0) + 1;
      essais.set(quoi, { heure, nombre });
      return nombre <= maximum;
    },

    trouverParReference,

    async trouver(numero) {
      const ligne = await ligneDe("numero", numero);
      return ligne && lire(ligne);
    },

    async creer(demande, reference) {
      await verifierTableaux();
      const maintenant = new Date().toISOString();
      const numero = await numeroter();
      const nouvelle = await ajouter("demandes", {
        ...ranger(demande), numero, reference, statut: "recu", envois: 0, recue_le: maintenant, modifiee_le: maintenant,
      });
      // La même page a envoyé deux fois : la première demande compte.
      return nouvelle ? numero : (await trouverParReference(reference)).numero;
    },

    /** Renvoie « faux » si la demande n'existe pas. */
    async modifier(numero, changements) {
      const ligne = await ligneDe("numero", numero);
      if (!ligne) return false;
      exiger(await appeler("PATCH", await lignes("demandes", `${ligne.id}/?user_field_names=true`),
        { ...ranger(changements), modifiee_le: new Date().toISOString() }));
      return true;
    },

    async supprimer(numero) {
      const ligne = await ligneDe("numero", numero);
      if (!ligne) return false;
      exiger(await appeler("DELETE", await lignes("demandes", `${ligne.id}/`)));
      return true;
    },

    /** Une page de demandes, et le numéro de la page suivante s'il y en a une. */
    async lister(page) {
      const { results, next } = await chercher("demandes", { order_by: "numero", size: PAR_PAGE, page });
      return { demandes: results.filter((l) => l.numero).map(montrer), suite: next ? page + 1 : null };
    },

    /** Le comité se connecte avec son compte Baserow, s'il est membre de l'espace. Donne un jeton, ou « null ». */
    async listerEmplacements() { const { results } = await chercher("Emplacements", { size: PAR_PAGE, page: 1 }); return results.filter((l) => l["Active"] && l["Latitude"] && l["Longitude"]).map((l) => ({ code: String(l.Name || ""), zone: String(l.Zone || ""), rue: String(l.Rue || ""), adresse: String(l.Adresse || ""), description: String(l.Notes || ""), latitude: Number(l.Latitude), longitude: Number(l.Longitude), largeur: Number(l["Largeur (m)"] || 0), profondeur: Number(l["Profondeur (m)"] || 0), type: String(l["Type d’emplacement"]?.value ?? l["Type d’emplacement"] ?? "Circuit"), actif: Boolean(l["Active"]), demo: Boolean(l["Démo"]) })); },
    async connecter(email, motDePasse) {
      const compte = await appeler("POST", "/user/token-auth/", { email, password: motDePasse }, "");
      if (compte.code >= 500 || compte.code === 429) throw new Error(`Connexion à Baserow : ${compte.code}`);
      if (!compte.ok) {
        if ([400, 401].includes(compte.code)) {
          throw new Refus(401, "Baserow n’a pas reconnu cette adresse et ce mot de passe. Utilisez le compte Baserow du comité, pas seulement l’adresse publique de réservation. Si ce compte passe par Google ou Microsoft, essayez de définir un mot de passe Baserow depuis « Mot de passe oublié ».");
        }
        throw new Refus(403, "Baserow a refusé la connexion. Vérifiez le mode de connexion de ce compte directement sur baserow.io.");
      }
      if (compte.contenu.two_factor_auth) {
        throw new Refus(403, "Ce compte Baserow demande un second code, que cette page ne sait pas lire. Ouvrez les demandes directement dans Baserow.");
      }
      const membre = await appeler("GET", `/database/fields/table/${await table("demandes")}/`, undefined, `JWT ${compte.contenu.access_token}`);
      if (membre.code >= 500 || membre.code === 429) throw new Error(`Connexion à Baserow : ${membre.code}`);
      if (!membre.ok) {
        if ([401, 403, 404].includes(membre.code)) {
          throw new Refus(403, "Le compte est connecté à Baserow, mais n’a pas accès à la table des demandes. Demandez à l’administrateur d’ajouter ce compte à l’espace Brocante de Temploux et à la base Réservations.");
        }
        throw new Error(`Connexion à Baserow : ${membre.code}`);
      }
      const fin = String(Date.now() + DUREE_SESSION);
      return `${fin}.${enHexa(await crypto.subtle.sign("HMAC", await cleSession(), octets(fin)))}`;
    },

    async jetonValable(jeton) {
      const [, fin, signature] = jeton.match(/^(\d{13})\.([0-9a-f]{64})$/) ?? [];
      if (!fin || Number(fin) < Date.now()) return false;
      const recue = Uint8Array.from(signature.match(/../g), (o) => parseInt(o, 16));
      return crypto.subtle.verify("HMAC", await cleSession(), recue, octets(fin));
    },
  };
}
