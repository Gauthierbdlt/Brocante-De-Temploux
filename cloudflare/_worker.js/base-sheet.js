// Range les demandes dans un Google Sheet, à la place de Baserow. Sert seulement si BASE_DONNEES vaut « sheet » dans Cloudflare.
// L'autre moitié est dans le classeur : google-sheet/tresorerie-brocante.gs, fonction doPost.
// L'adresse et la clé sont dans Cloudflare : SHEET_ADRESSE et SHEET_CLE. La clé ne doit jamais être écrite ici.
import { Refus } from "./refus.js";
import { sousLaLimite } from "./limite.js";

const ADRESSE = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;
const DELAI = 25_000; // Google répond d'habitude en 1 à 4 secondes
const ERREURS = {
  trop: [429, "Trop de demandes aujourd'hui, réessayez demain"],
  traitee: [409, "Cette demande est déjà en traitement"],
  absente: [404, "Demande introuvable"],
  membre: [401, "Cette adresse n'a pas accès à la page du comité"],
  action: [503, "Le script du Google Sheet est trop ancien : collez la nouvelle version, puis publiez-la (Déployer > Gérer les déploiements)"],
};
const DUREE_SESSION = 12 * 3600 * 1000;
const octets = (t) => new TextEncoder().encode(t);
const enHexa = (tampon) => [...new Uint8Array(tampon)].map((o) => o.toString(16).padStart(2, "0")).join("");

export function ouvrirSheet(env) {
  // Une espace ou un retour à la ligne se glisse facilement dans un copier-coller.
  const adresse = (env.SHEET_ADRESSE ?? "").trim(), cle = (env.SHEET_CLE ?? "").trim();
  if (!adresse) throw new Refus(503, "Google Sheet : il manque le réglage SHEET_ADRESSE");
  if (!ADRESSE.test(adresse)) throw new Refus(503, "Google Sheet : SHEET_ADRESSE doit être l'adresse du déploiement, qui finit par /exec");
  if (!cle) throw new Refus(503, "Google Sheet : il manque le réglage SHEET_CLE");

  async function appeler(action, donnees) {
    // Google redirige vers une autre adresse pour donner sa réponse : fetch suit tout seul.
    const reponse = await fetch(adresse, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...donnees, action, cle }), signal: AbortSignal.timeout(DELAI),
    });
    // Un déploiement mal réglé répond par une page web, pas par du JSON.
    const contenu = await reponse.json().catch(() => null);
    if (!reponse.ok || !contenu) throw new Error(`Google Sheet : réponse illisible (${reponse.status}). Vérifiez le déploiement du script`);
    if (ERREURS[contenu.erreur]) throw new Refus(...ERREURS[contenu.erreur]);
    if (contenu.refus) throw new Refus(409, contenu.refus);
    if (contenu.erreur) throw new Error(`Google Sheet : ${contenu.erreur}`);
    return contenu;
  }

  // ---------- Comité ----------
  // Un membre reçoit un code par e-mail, puis un jeton signé avec la clé. Le script revérifie son adresse à chaque action :
  // la retirer du réglage « Adresses du comité » coupe l'accès tout de suite.
  let membre = "", memoire = null;
  const cleSession = (usage) => crypto.subtle.importKey("raw", octets(`comite:${cle}`), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
  const agir = (action, donnees) => appeler(action, { ...donnees, membre });
  // Tout arrive en une fois, et sert à toutes les vérifications d'une même requête.
  const tout = () => (memoire ??= agir("tout"));
  const changer = async (action, donnees) => { const rep = await agir(action, donnees); memoire = null; return rep; };

  const base = {
    sousLaLimite,
    trouverParReference: async (reference) => (await appeler("chercher", { reference })).demande,
    creer: async (demande, reference) => (await appeler("creer", { demande, reference })).numero,
    async modifier(numero, changements) {
      if ("nom" in changements) await appeler("corriger", { numero, demande: changements }); // correction par l'exposant
      else if (!("envois" in changements)) return await changer("modifier", { numero, changements }); // le classeur compte lui-même les envois
      return true;
    },

    acces: "code",
    envoyerCode: (email) => appeler("code", { email }),
    async connecter(email, _motDePasse, code) {
      const { membre: adresse } = await appeler("entrer", { email, code });
      if (!adresse) throw new Refus(401, "Ce code n'est pas bon, ou il a expiré. Demandez-en un nouveau.");
      const debut = `${Date.now() + DUREE_SESSION}.${enHexa(octets(adresse))}`;
      return `${debut}.${enHexa(await crypto.subtle.sign("HMAC", await cleSession("sign"), octets(debut)))}`;
    },
    async jetonValable(jeton) {
      const [, debut, fin, adresse, signature] = /^((\d{13})\.((?:[0-9a-f]{2})+))\.([0-9a-f]{64})$/.exec(jeton) ?? [];
      if (!debut || Number(fin) < Date.now()) return false;
      const deHexa = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
      if (!await crypto.subtle.verify("HMAC", await cleSession("verify"), deHexa(signature), octets(debut))) return false;
      membre = new TextDecoder().decode(deHexa(adresse));
      return true;
    },
    lister: async () => ({ ...await tout(), suite: null }),
    listerEmplacements: async () => (await tout()).emplacements,
    trouver: async (numero) => (await tout()).demandes.find((d) => d.numero === numero) ?? null,
    supprimer: (numero) => changer("supprimer", { numero }),
    // Seulement avec le Google Sheet : e-mails, argent reçu et relevé de la banque.
    courrier: (numero, type, apercu) => changer("courrier", { numero, type, apercu }),
    recu: (numero, { montant, moyen, date }) => changer("recu", { numero, montant, moyen, date }),
    annulerRecu: (numero) => changer("annuler_recu", { numero }),
    releve: (texte, fichier) => changer("releve", { texte, fichier }),
    importerPlaces: (places) => changer("places", { places }),
    classer: (id, numero) => changer("classer", { id, numero }),
    inscrireBenevole: (benevole, reference) => appeler("benevole", { benevole, reference }),
    benevole: (benevole) => changer("benevole_noter", { benevole }),
    effacerBenevole: (id) => changer("benevole_effacer", { id }),
    tache: (tache) => changer("tache_noter", { tache }),
    effacerTache: (id) => changer("tache_effacer", { id }),
    ranger: (numero, pdf) => changer("dossier", { numero, pdf }), // son dossier dans Google Drive
  };
  // Les e-mails partent du compte Google du classeur : le comité avec le PDF, puis l'exposant.
  const courrier = {
    pret: true,
    async prevenirComite(d, pdf) {
      if (!(await appeler("envoi", { numero: d.numero, pdf })).envoye) throw new Error("Google Sheet : e-mail non envoyé");
    },
    confirmerExposant: async () => {}, // déjà fait par le classeur
    demanderPaiement: async () => { throw new Refus(404, "Adresse inconnue"); }, // remplacé par « courrier »
  };
  return { base, courrier };
}
