// Reçoit les demandes de stand et les donne au comité. Les adresses et les réponses sont décrites dans RESERVATIONS.md.
import { ouvrirBase } from "./base.js";
import { ouvrirSheet } from "./base-sheet.js";
import { ouvrirCourrier } from "./courrier.js";
import { Refus } from "./refus.js";

const PDF_MAX = 3_000_000; // caractères, soit environ 2 Mo
const DELAI_CORRECTION = 24 * 3600 * 1000;

// ---------- Ce que chaque champ accepte ----------
const refuser = (nom) => { throw new Refus(400, `Réponse incorrecte : ${nom}`); };
const texte = (maximum, obligatoire = false) => (v, nom) => {
  const t = String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  return t.length > maximum || (obligatoire && !t) ? refuser(nom) : t;
};
const choix = (...possibles) => (v, nom) => possibles.includes(v) ? v : refuser(nom);
const nombre = (minimum, maximum) => (v, nom) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return n >= minimum && n <= maximum ? n : refuser(nom);
};
const entier = (minimum, maximum) => (v, nom) => {
  const n = nombre(minimum, maximum)(v, nom);
  return Number.isInteger(n) ? n : refuser(nom);
};
const email = (v, nom) => {
  const t = String(v ?? "").trim();
  return t.length <= 200 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(t) ? t : refuser(nom);
};
const date = (v, nom) => {
  if (v === null || v === "") return null;
  const t = String(v);
  return /^20\d\d-\d\d-\d\d$/.test(t) && new Date(`${t}T00:00:00Z`).toJSON()?.startsWith(t) ? t : refuser(nom);
};

const choixNumero = (v) => typeof v === "string" && /^\d{6}-\d{3,}$/.test(v) ? v : refuser("numéro de demande");
const booleen = (v, nom) => typeof v === "boolean" ? v : refuser(nom);
const situation = choix("riverain", "ancien", "ancien_change", "nouveau");
const DEMANDE = {
  edition: entier(2026, 2100), langue: choix("fr", "en", "nl"), situation,
  prenom: texte(80, true), nom: texte(80, true), rue: texte(120, true), numero_maison: texte(20, true),
  code_postal: texte(12, true), localite: texte(80, true), gsm: texte(30, true), telephone: texte(30), email, tva: texte(30),
  genre: choix("brocante", "collections", "les_deux"), jours: choix("deux_jours", "samedi", "dimanche"),
  facade: nombre(1, 200), profondeur: nombre(1, 3), circuits: texte(80), collections: texte(200), emplacements_souhaites: texte(200),
  laissez_passer: entier(0, 50), remarque: texte(500),
};
const SUIVI = {
  situation, statut: choix("recu", "incomplet", "a_payer", "paye", "place", "annule"),
  zone: texte(10), emplacement: texte(60), contiguite_confirmee: booleen, note: texte(2000),
  montant: (v, nom) => v === null || v === "" ? null : nombre(0, 99999)(v, nom),
  paiement_demande_le: date, paye_le: date,
};
const disponible = choix("", "week_end", "vendredi", "samedi", "dimanche");
const BENEVOLE = { prenom: texte(80), nom: texte(80, true), email: (v, nom) => v ? email(v, nom) : "", gsm: texte(30), disponible, souhait: texte(500) };
const BENEVOLE_COMITE = { ...BENEVOLE, statut: choix("nouveau", "confirme", "absent"), note: texte(1000) };
const heure = (v, nom) => !v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v || "" : refuser(nom);
const identifiant = (v) => typeof v === "string" && /^[bt][0-9a-f]{8}$/.test(v) ? v : refuser("identifiant");
const TACHE = {
  titre: texte(100, true), jour: (v, nom) => date(v, nom) ?? "", debut: heure, fin: heure, lieu: texte(100), besoin: entier(1, 200),
  responsable: texte(100), detail: texte(1000), inscrits: (v, nom) => Array.isArray(v) && v.length <= 200 ? v.map(identifiant) : refuser(nom),
};
const lire = (regles, corps) => Object.fromEntries(Object.entries(regles).map(([nom, regle]) => [nom, regle(corps[nom], nom)]));

// ---------- Outils ----------
const PDF = /^JVBER[A-Za-z0-9+/]+=*$/; // « %PDF » en base64
const DANS_LE_SHEET = ["POST demandes/n/courrier", "POST demandes/n/recu", "POST demandes/n/annuler-recu", "POST demandes/n/dossier", "POST releve", "POST classer",
  "POST benevole", "POST benevole-effacer", "POST tache", "POST tache-effacer"];
const ENTETES = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE",
  "Cache-Control": "no-store",
};
const repondre = (corps, status = 200) => Response.json(corps, { status, headers: ENTETES });

async function empreinte(t) {
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  return [...octets].map((o) => o.toString(16).padStart(2, "0")).join("");
}
async function lireCorps(req) {
  const brut = await req.text();
  if (brut.length > PDF_MAX + 1000) throw new Refus(413, "Envoi trop lourd");
  try {
    const corps = JSON.parse(brut);
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch { /* réponse ci-dessous */ }
  throw new Refus(400, "Envoi illisible");
}
// La page de l'exposant garde un secret : lui seul peut corriger ou envoyer sa demande.
async function lireReference(corps) {
  if (typeof corps.reference !== "string" || !/^[\w-]{32,64}$/.test(corps.reference)) throw new Refus(400, "Référence absente");
  return await empreinte(corps.reference);
}

function ouvrir(env) {
  // Baserow, sauf si Cloudflare dit BASE_DONNEES = sheet.
  const { base, courrier } = /^\s*sheet\s*$/i.test(env.BASE_DONNEES ?? "") ? ouvrirSheet(env) : { base: ouvrirBase(env), courrier: ouvrirCourrier(env) };

  // Vérifie les codes, la zone, la capacité réelle de l’inventaire et les conflits avant attribution/paiement.
  async function verifierAttribution(demande) {
    const codes = String(demande.emplacement ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);
    if (!codes.length || new Set(codes).size !== codes.length) throw new Refus(409, "Choisissez un ou plusieurs codes d’emplacement distincts");
    const emplacements = await base.listerEmplacements();
    const places = codes.map((code) => emplacements.find((p) => p.code.toUpperCase() === code));
    if (places.some((place) => !place || place.actif === false)) throw new Refus(409, "Un code attribué ne correspond pas à un emplacement actif de l’inventaire");
    const types = [...new Set(places.map((place) => String(place.type || "Circuit").toLowerCase() === "chapiteau" ? "Chapiteau" : "Circuit"))];
    if (types.length !== 1) throw new Refus(409, "Une attribution ne peut pas mélanger circuit et chapiteau");
    const type = types[0];
    const zonesPlaces = [...new Set(places.map((place) => place.zone.toUpperCase()))].sort();
    const zonesDemandees = [...new Set(String(demande.zone ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean))].sort();
    if (zonesPlaces.length !== zonesDemandees.length || zonesPlaces.some((zone, i) => zone !== zonesDemandees[i])) {
      throw new Refus(409, "La zone enregistrée ne correspond pas aux codes attribués");
    }
    const largeur = places.reduce((somme, place) => somme + Number(place.largeur || 0), 0);
    const profondeurInsuffisante = type === "Circuit" && places.some((place) => Number(place.profondeur) < Number(demande.profondeur));
    if (largeur < Number(demande.facade) || profondeurInsuffisante) {
      throw new Refus(409, type === "Chapiteau" ? "Les mètres de table attribués ne couvrent pas la longueur demandée" : "Les emplacements attribués ne couvrent pas les dimensions demandées");
    }
    if (type === "Chapiteau") {
      if (!["collections", "les_deux"].includes(demande.genre)) throw new Refus(409, "Le chapiteau est réservé aux collectionneurs");
      if (demande.jours !== "deux_jours" && demande.jours !== "samedi") {
        throw new Refus(409, "Le tarif chapiteau d’un jour est publié pour le samedi seulement");
      }
    } else if (demande.jours !== "deux_jours" && places.some((place) => place.zone.toUpperCase() !== "J")) {
      throw new Refus(409, "Une réservation d’un jour en circuit doit être placée uniquement dans J");
    }
    if (codes.length > 1 && demande.contiguite_confirmee !== true) {
      throw new Refus(409, "Confirmez que les emplacements attribués sont côte à côte");
    }
    for (let page = 1; page;) {
      const resultat = await base.lister(page);
      if (resultat.demandes.some((autre) => autre.numero !== demande.numero && autre.statut !== "annule"
        && String(autre.emplacement ?? "").split(/[,;|]+/).some((code) => codes.includes(code.trim().toUpperCase())))) {
        throw new Refus(409, "Un emplacement est déjà attribué à une autre demande");
      }
      page = resultat.suite;
    }
  }

  async function limiter(req, quoi, maximum) {
    const ip = req.headers.get("CF-Connecting-IP") ?? "";
    if (!await base.sousLaLimite(`${quoi}:${await empreinte(ip)}`, maximum)) throw new Refus(429, "Trop d'essais, réessayez dans une heure");
  }

  // ---------- Exposants ----------
  async function recevoir(req) {
    await limiter(req, "demande", 20);
    const corps = await lireCorps(req);
    const reference = await lireReference(corps);
    const demande = lire(DEMANDE, corps);

    // Même page, réponses corrigées : la demande garde son numéro tant que le comité ne l'a pas traitée.
    const deja = await base.trouverParReference(reference);
    if (!deja) return repondre({ numero: await base.creer(demande, reference) }, 201);
    if (deja.statut !== "recu" || Date.now() - Date.parse(String(deja.recue_le)) > DELAI_CORRECTION) {
      throw new Refus(409, "Cette demande est déjà en traitement");
    }
    await base.modifier(String(deja.numero), demande);
    return repondre({ numero: deja.numero });
  }

  async function envoyer(req, numero) {
    await limiter(req, "envoi", 20);
    const corps = await lireCorps(req);
    const demande = await base.trouverParReference(await lireReference(corps));
    if (!demande || demande.numero !== numero) throw new Refus(404, "Demande introuvable");
    const pdf = String(corps.pdf ?? "");
    if (!PDF.test(pdf)) throw new Refus(400, "PDF illisible");
    if (!courrier.pret || Number(demande.envois) >= 3) return repondre({ envoye: false });

    await base.modifier(numero, { envois: Number(demande.envois) + 1 });
    try {
      await courrier.prevenirComite(demande, pdf);
    } catch (erreur) {
      console.error(erreur);
      return repondre({ envoye: false });
    }
    await courrier.confirmerExposant(demande).catch(console.error);
    return repondre({ envoye: true });
  }

  // Google Sheet seulement. Sans lui, la page prépare un e-mail comme avant.
  async function inscrireBenevole(req) {
    await limiter(req, "benevole", 10);
    if (!base.inscrireBenevole) throw new Refus(404, "Adresse inconnue");
    const corps = await lireCorps(req);
    const reference = await lireReference(corps), benevole = lire(BENEVOLE, corps);
    if (!benevole.email) refuser("email");
    await base.inscrireBenevole(benevole, reference);
    return repondre({ recu: true }, 201);
  }

  // ---------- Comité ----------
  async function connecter(req) {
    await limiter(req, "connexion", 20);
    const corps = await lireCorps(req);
    const jeton = await base.connecter(String(corps.email ?? ""), String(corps.mot_de_passe ?? ""), String(corps.code ?? ""));
    if (!jeton) throw new Refus(401, "Adresse ou mot de passe incorrect");
    return repondre({ jeton });
  }

  // Google Sheet seulement : un code par e-mail remplace le mot de passe. La réponse ne dit pas si l'adresse est connue.
  async function envoyerCode(req) {
    await limiter(req, "code", 10);
    if (!base.envoyerCode) throw new Refus(404, "Adresse inconnue");
    await base.envoyerCode(email((await lireCorps(req)).email, "adresse e-mail"));
    return repondre({ envoye: true });
  }

  // Google Sheet seulement : les actions que Baserow laisse à la messagerie et au comité.
  async function agirDansLeSheet(req, action, numero) {
    if (!base.courrier) throw new Refus(404, "Adresse inconnue");
    const corps = await lireCorps(req);
    if (action === "courrier") {
      const type = choix("demande", "rappel", "confirmation")(corps.type, "type");
      const apercu = corps.apercu === true;
      if (type === "demande" && !apercu) {
        const demande = await base.trouver(numero);
        if (!demande) throw new Refus(404, "Demande introuvable");
        await verifierAttribution(demande);
      }
      return repondre(await base.courrier(numero, type, apercu));
    }
    if (action === "recu") {
      return repondre(await base.recu(numero, {
        montant: nombre(0.01, 99999.99)(corps.montant, "montant"), moyen: choix("virement", "especes")(corps.moyen, "moyen"),
        date: date(corps.date, "date") ?? refuser("date"),
      }));
    }
    if (action === "annuler-recu") return repondre(await base.annulerRecu(numero));
    if (action === "dossier") return repondre(await base.ranger(numero, corps.pdf === undefined ? undefined : PDF.test(corps.pdf) ? corps.pdf : refuser("PDF")));
    const id = /^(benevole|tache)$/.test(action) && corps.id ? { id: identifiant(corps.id) } : {};
    if (action === "benevole") return repondre(await base.benevole({ ...id, ...lire(BENEVOLE_COMITE, corps) }));
    if (action === "benevole-effacer") return repondre(await base.effacerBenevole(identifiant(corps.id)));
    if (action === "tache") return repondre(await base.tache({ ...id, ...lire(TACHE, corps) }));
    if (action === "tache-effacer") return repondre(await base.effacerTache(identifiant(corps.id)));
    if (action === "classer") return repondre(await base.classer(texte(300, true)(corps.id, "opération"), choixNumero(corps.numero)));
    if (typeof corps.texte !== "string" || !corps.texte.trim()) throw new Refus(400, "Relevé vide");
    return repondre(await base.releve(corps.texte, texte(120)(corps.fichier, "fichier")));
  }

  // Le message et le PDF sont prêts dans comite.html : le serveur les envoie à l'exposant et note la date.
  async function reclamerPaiement(req, numero) {
    const corps = await lireCorps(req);
    const objet = String(texte(200, true)(corps.objet, "objet")).replace(/\n/g, " ");
    const { html, pdf } = corps;
    if (typeof html !== "string" || !html || html.length > 100_000) throw new Refus(400, "Message illisible");
    if (typeof pdf !== "string" || !PDF.test(pdf)) throw new Refus(400, "PDF illisible");
    const demande = await base.trouver(numero);
    if (!demande) throw new Refus(404, "Demande introuvable");
    if (demande.statut !== "a_payer") throw new Refus(409, "Cette demande n'est pas « À payer »");
    if (!String(demande.zone ?? "").trim() || !String(demande.emplacement ?? "").trim()) {
      throw new Refus(409, "Attribuez une zone et un code emplacement avant de demander le paiement");
    }
    if (!Number.isFinite(demande.montant) || demande.montant < 0.01 || demande.montant > 99999.99) {
      throw new Refus(409, "Indiquez un montant valide avant de demander le paiement");
    }
    await verifierAttribution(demande);
    if (!courrier.pret) return repondre({ envoye: false });
    await courrier.demanderPaiement(demande, objet, html, pdf);
    await base.modifier(numero, { paiement_demande_le: new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date()) });
    return repondre({ envoye: true });
  }

  async function suivre(req, numero) {
    const corps = await lireCorps(req);
    const changements = Object.fromEntries(Object.entries(corps).map(([nom, v]) =>
      [nom, Object.hasOwn(SUIVI, nom) ? SUIVI[nom](v, nom) : refuser(nom)]));
    if (!Object.keys(changements).length) throw new Refus(400, "Rien à modifier");
    const demande = await base.trouver(numero);
    if (!demande) throw new Refus(404, "Demande introuvable");
    const finale = { ...demande, ...changements };
    if (finale.statut === "a_payer") {
      if (!String(finale.zone ?? "").trim() || !String(finale.emplacement ?? "").trim()) {
        throw new Refus(409, "Attribuez une zone et un code emplacement avant le statut « À payer »");
      }
      if (!Number.isFinite(finale.montant) || finale.montant < 0.01 || finale.montant > 99999.99) {
        throw new Refus(409, "Indiquez un montant valide avant le statut « À payer »");
      }
    }
    const liberee = !String(finale.zone ?? "").trim() && !String(finale.emplacement ?? "").trim(); // le comité retire la place
    if (finale.statut !== "annule" && !liberee && (finale.statut === "a_payer" || Object.hasOwn(changements, "zone") || Object.hasOwn(changements, "emplacement") || (Object.hasOwn(changements, "jours") && finale.emplacement))) {
      await verifierAttribution(finale);
    }
    const fait = await base.modifier(numero, changements);
    if (!fait) throw new Refus(404, "Demande introuvable");
    return repondre({ numero, etat: fait.etat });
  }

  async function router(req, chemin) {
    const [, quoi, numero, action] = chemin.split("/");
    const appel = `${req.method} ${quoi}${numero ? "/n" : ""}${action ? `/${action}` : ""}`;

    if (numero && !/^\d{6}-\d{3,}$/.test(numero)) throw new Refus(404, "Demande introuvable");

    if (appel === "POST demandes") return await recevoir(req);
    if (appel === "POST demandes/n/envoi") return await envoyer(req, numero);
    if (appel === "POST benevoles") return await inscrireBenevole(req);
    if (appel === "GET acces") return repondre({ connexion: base.acces ?? "mot_de_passe" });
    if (appel === "POST code") return await envoyerCode(req);
    if (appel === "POST connexion") return await connecter(req);

    // À partir d'ici, réservé au comité.
    if (!["POST demandes/n/paiement", "GET demandes", "GET emplacements", "PATCH demandes/n", "DELETE demandes/n", ...DANS_LE_SHEET].includes(appel)) throw new Refus(404, "Adresse inconnue");
    const jeton = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!await base.jetonValable(jeton)) throw new Refus(401, "Connectez-vous");
    if (DANS_LE_SHEET.includes(appel)) return await agirDansLeSheet(req, action ?? quoi, numero);
    if (req.method === "POST") return await reclamerPaiement(req, numero);
    if (req.method === "GET" && quoi === "emplacements") return repondre(await base.listerEmplacements());
    if (req.method === "GET") return repondre(await base.lister(Math.max(1, parseInt(new URL(req.url).searchParams.get("page")) || 1)));
    if (req.method === "PATCH") return await suivre(req, numero);
    const fait = await base.supprimer(numero);
    if (!fait) throw new Refus(404, "Demande introuvable");
    return repondre({ numero, etat: fait.etat });
  }

  return router;
}

/** « chemin » est ce qui suit /api/reservations, par exemple /demandes/261227-001. */
export async function repondreReservations(req, env, chemin) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: ENTETES });
  try {
    return await ouvrir(env)(req, chemin);
  } catch (erreur) {
    if (erreur instanceof Refus) return repondre({ erreur: erreur.message }, erreur.code);
    console.error(erreur);
    return repondre({ erreur: "Le serveur a rencontré un problème" }, 500);
  }
}
