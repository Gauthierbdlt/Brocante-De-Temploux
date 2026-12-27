// Reçoit les demandes de stand et les donne au comité. Les adresses et les réponses sont décrites dans RESERVATIONS.md.
import * as base from "./base.ts";
import { confirmerExposant, courrierPret, demanderPaiement, prevenirComite } from "./courrier.ts";

const PDF_MAX = 3_000_000; // caractères, soit environ 2 Mo
const DELAI_CORRECTION = 24 * 3600 * 1000;

class Refus extends Error {
  constructor(public code: number, message: string) { super(message); }
}

// ---------- Ce que chaque champ accepte ----------
type Regle = (v: unknown, nom: string) => string | number | null;
const refuser = (nom: string): never => { throw new Refus(400, `Réponse incorrecte : ${nom}`); };
const texte = (maximum: number, obligatoire = false): Regle => (v, nom) => {
  // deno-lint-ignore no-control-regex
  const t = String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  return t.length > maximum || (obligatoire && !t) ? refuser(nom) : t;
};
const choix = (...possibles: string[]): Regle => (v, nom) => possibles.includes(v as string) ? v as string : refuser(nom);
const nombre = (minimum: number, maximum: number): Regle => (v, nom) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return n >= minimum && n <= maximum ? n : refuser(nom);
};
const entier = (minimum: number, maximum: number): Regle => (v, nom) => {
  const n = nombre(minimum, maximum)(v, nom) as number;
  return Number.isInteger(n) ? n : refuser(nom);
};
const email: Regle = (v, nom) => {
  const t = String(v ?? "").trim();
  return t.length <= 200 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(t) ? t : refuser(nom);
};
const date: Regle = (v, nom) => {
  if (v === null || v === "") return null;
  const t = String(v);
  return /^20\d\d-\d\d-\d\d$/.test(t) && new Date(`${t}T00:00:00Z`).toJSON()?.startsWith(t) ? t : refuser(nom);
};

const situation = choix("riverain", "ancien", "ancien_change", "nouveau");
const DEMANDE: Record<string, Regle> = {
  edition: entier(2026, 2100), langue: choix("fr", "en", "nl"), situation,
  prenom: texte(80, true), nom: texte(80, true), rue: texte(120, true), numero_maison: texte(20, true),
  code_postal: texte(12, true), localite: texte(80, true), gsm: texte(30, true), telephone: texte(30), email, tva: texte(30),
  genre: choix("brocante", "collections", "les_deux"), jours: choix("deux_jours", "samedi", "dimanche"),
  facade: nombre(1, 200), profondeur: nombre(1, 3), circuits: texte(80), collections: texte(200),
  laissez_passer: entier(0, 50), remarque: texte(500),
};
const SUIVI: Record<string, Regle> = {
  situation, statut: choix("recu", "incomplet", "a_payer", "paye", "place", "annule"),
  zone: texte(10), emplacement: texte(60), note: texte(2000),
  montant: (v, nom) => v === null || v === "" ? null : nombre(0, 99999)(v, nom),
  paiement_demande_le: date, paye_le: date,
};

// ---------- Outils ----------
const PDF = /^JVBER[A-Za-z0-9+/]+=*$/; // « %PDF » en base64
const ENTETES = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE",
  "Cache-Control": "no-store",
};
const repondre = (corps: unknown, status = 200) => Response.json(corps, { status, headers: ENTETES });

async function empreinte(t: string) {
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  return [...octets].map((o) => o.toString(16).padStart(2, "0")).join("");
}
async function lireCorps(req: Request): Promise<Record<string, unknown>> {
  const brut = await req.text();
  if (brut.length > PDF_MAX + 1000) throw new Refus(413, "Envoi trop lourd");
  try {
    const corps = JSON.parse(brut);
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch { /* réponse ci-dessous */ }
  throw new Refus(400, "Envoi illisible");
}
async function limiter(req: Request, quoi: string, maximum: number) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  if (!await base.sousLaLimite(`${quoi}:${await empreinte(ip)}`, maximum)) throw new Refus(429, "Trop d'essais, réessayez dans une heure");
}
// La page de l'exposant garde un secret : lui seul peut corriger ou envoyer sa demande.
async function lireReference(corps: Record<string, unknown>) {
  if (typeof corps.reference !== "string" || !/^[\w-]{32,64}$/.test(corps.reference)) throw new Refus(400, "Référence absente");
  return await empreinte(corps.reference);
}

// ---------- Exposants ----------
async function recevoir(req: Request) {
  await limiter(req, "demande", 20);
  const corps = await lireCorps(req);
  const reference = await lireReference(corps);
  const demande = Object.fromEntries(Object.entries(DEMANDE).map(([nom, regle]) => [nom, regle(corps[nom], nom)]));

  // Même page, réponses corrigées : la demande garde son numéro tant que le comité ne l'a pas traitée.
  const deja = await base.trouverParReference(reference);
  if (!deja) return repondre({ numero: await base.creer(demande, reference) }, 201);
  if (deja.statut !== "recu" || Date.now() - Date.parse(String(deja.recue_le)) > DELAI_CORRECTION) {
    throw new Refus(409, "Cette demande est déjà en traitement");
  }
  await base.modifier(String(deja.numero), demande);
  return repondre({ numero: deja.numero });
}

async function envoyer(req: Request, numero: string) {
  await limiter(req, "envoi", 20);
  const corps = await lireCorps(req);
  const demande = await base.trouverParReference(await lireReference(corps));
  if (!demande || demande.numero !== numero) throw new Refus(404, "Demande introuvable");
  const pdf = String(corps.pdf ?? "");
  if (!PDF.test(pdf)) throw new Refus(400, "PDF illisible");
  if (!courrierPret || Number(demande.envois) >= 3) return repondre({ envoye: false });

  await base.modifier(numero, { envois: Number(demande.envois) + 1 });
  try {
    await prevenirComite(demande, pdf);
  } catch (erreur) {
    console.error(erreur);
    return repondre({ envoye: false });
  }
  await confirmerExposant(demande).catch(console.error);
  return repondre({ envoye: true });
}

// ---------- Comité ----------
async function connecter(req: Request) {
  await limiter(req, "connexion", 20);
  const corps = await lireCorps(req);
  const jeton = await base.connecter(String(corps.email ?? ""), String(corps.mot_de_passe ?? ""));
  if (!jeton) throw new Refus(401, "Adresse ou mot de passe incorrect");
  return repondre({ jeton });
}

async function choisirMotDePasse(req: Request, jeton: string) {
  const { mot_de_passe: motDePasse } = await lireCorps(req);
  if (typeof motDePasse !== "string" || motDePasse.length < 10 || new TextEncoder().encode(motDePasse).length > 72) {
    throw new Refus(400, "Choisissez un mot de passe d'au moins 10 caractères, 72 au plus");
  }
  if (!await base.choisirMotDePasse(jeton, motDePasse)) throw new Refus(400, "Ce mot de passe est refusé. Choisissez-en un autre");
  return repondre({ enregistre: true });
}

// Le message et le PDF sont prêts dans comite.html : le serveur les envoie à l'exposant et note la date.
async function reclamerPaiement(req: Request, numero: string) {
  const corps = await lireCorps(req);
  const objet = String(texte(200, true)(corps.objet, "objet")).replace(/\n/g, " ");
  const { html, pdf } = corps;
  if (typeof html !== "string" || !html || html.length > 100_000) throw new Refus(400, "Message illisible");
  if (typeof pdf !== "string" || !PDF.test(pdf)) throw new Refus(400, "PDF illisible");
  const demande = await base.trouver(numero);
  if (!demande) throw new Refus(404, "Demande introuvable");
  if (demande.statut !== "a_payer") throw new Refus(409, "Cette demande n'est pas « À payer »");
  if (!courrierPret) return repondre({ envoye: false });
  await demanderPaiement(demande, objet, html, pdf);
  await base.modifier(numero, { paiement_demande_le: new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date()) });
  return repondre({ envoye: true });
}

async function suivre(req: Request, numero: string) {
  const corps = await lireCorps(req);
  const changements = Object.fromEntries(Object.entries(corps).map(([nom, v]) =>
    [nom, Object.hasOwn(SUIVI, nom) ? SUIVI[nom](v, nom) : refuser(nom)]));
  if (!Object.keys(changements).length) throw new Refus(400, "Rien à modifier");
  if (!await base.modifier(numero, changements)) throw new Refus(404, "Demande introuvable");
  return repondre({ numero });
}

async function router(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: ENTETES });
  const [, chemin = ""] = new URL(req.url).pathname.split(/\/reservations(?=\/|$)/);
  const [, quoi, numero, action] = chemin.split("/");
  const appel = `${req.method} ${quoi}${numero ? "/n" : ""}${action ? `/${action}` : ""}`;

  if (appel === "POST demandes") return await recevoir(req);
  if (appel === "POST demandes/n/envoi") return await envoyer(req, numero);
  if (appel === "POST connexion") return await connecter(req);

  // À partir d'ici, réservé au comité.
  if (!["POST mot-de-passe", "POST demandes/n/paiement", "GET demandes", "PATCH demandes/n", "DELETE demandes/n"].includes(appel)) throw new Refus(404, "Adresse inconnue");
  const jeton = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!await base.jetonValable(jeton)) throw new Refus(401, "Connectez-vous");
  if (quoi === "mot-de-passe") return await choisirMotDePasse(req, jeton);
  if (req.method === "POST") return await reclamerPaiement(req, numero);
  if (req.method === "GET") return repondre(await base.lister());
  if (req.method === "PATCH") return await suivre(req, numero);
  if (!await base.supprimer(numero)) throw new Refus(404, "Demande introuvable");
  return repondre({ numero });
}

Deno.serve(async (req) => {
  try {
    return await router(req);
  } catch (erreur) {
    if (erreur instanceof Refus) return repondre({ erreur: erreur.message }, erreur.code);
    console.error(erreur);
    return repondre({ erreur: "Le serveur a rencontré un problème" }, 500);
  }
});
