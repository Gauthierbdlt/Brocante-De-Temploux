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
};
const DANS_LE_CLASSEUR = "Le comité travaille directement dans le Google Sheet : ouvrez-le avec votre compte Google.";

export function ouvrirSheet(env) {
  const { SHEET_ADRESSE: adresse = "", SHEET_CLE: cle } = env;
  if (!cle || !ADRESSE.test(adresse)) throw new Refus(503, "Les réservations ne sont pas encore reliées au Google Sheet");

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
    if (contenu.erreur) throw new Error(`Google Sheet : ${contenu.erreur}`);
    return contenu;
  }
  const auComite = async () => { throw new Refus(403, DANS_LE_CLASSEUR); };

  const base = {
    sousLaLimite,
    trouverParReference: async (reference) => (await appeler("chercher", { reference })).demande,
    creer: async (demande, reference) => (await appeler("creer", { demande, reference })).numero,
    /** Correction par l'exposant. Le classeur compte lui-même les envois. */
    async modifier(numero, changements) {
      if ("nom" in changements) await appeler("corriger", { numero, demande: changements });
      return true;
    },
    connecter: auComite, trouver: auComite, supprimer: auComite, lister: auComite, listerEmplacements: auComite,
    jetonValable: async () => false,
  };
  // Les e-mails partent du compte Google du classeur : le comité avec le PDF, puis l'exposant.
  const courrier = {
    pret: true,
    async prevenirComite(d, pdf) {
      if (!(await appeler("envoi", { numero: d.numero, pdf })).envoye) throw new Error("Google Sheet : e-mail non envoyé");
    },
    confirmerExposant: async () => {}, // déjà fait par le classeur
    demanderPaiement: auComite,
  };
  return { base, courrier };
}
