// Relie l'application du comité (application.js) à Baserow (base.js) et aux réglages du site.
import { lireCorps, ouvrirApplication, repondre, repondreAvec } from "./application.js";
import { ouvrirBase } from "./base.js";
import { installer } from "./installation.js";
import reglages from "./reglages.js"; // fabriqué à la publication, voir contenu/reglages-serveur.njk
import { Refus } from "./refus.js";
import { publierPrix } from "./site.js";

/** Pour site.js : administration.html a la même connexion que la page du comité. */
export function ouvrirBaseDuSite(env) {
  const base = ouvrirBase(env, reglages);
  return { jetonValable: base.jetonValable, lister: () => base.prete() };
}

/** « chemin » est ce qui suit /api/reservations, par exemple /demandes. */
export const repondreReservations = (req, env, chemin) => repondreAvec(req, async () => {
  const base = ouvrirBase(env, reglages);
  if (chemin === "/installation" && req.method === "POST") {
    if (!await base.sousLaLimite("installation", 20)) throw new Refus(429, "Trop d'essais, réessayez dans une heure");
    const corps = await lireCorps(req);
    const bilan = await installer(env, { email: String(corps.email ?? ""), motDePasse: String(corps.mot_de_passe ?? ""), envois: corps.envois ?? undefined, arreter: Array.isArray(corps.arreter) ? corps.arreter : [], annuler: Array.isArray(corps.annuler) ? corps.annuler : [], expediteur: corps.expediteur ?? undefined, apercu: corps.apercu === true });
    base.oublier();
    return repondre(bilan);
  }
  return await ouvrirApplication({ base, reglages, publierPrix: (tarifs) => publierPrix(req, env, tarifs) })(req, chemin);
});
