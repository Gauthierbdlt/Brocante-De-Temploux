// Page comite.html : le statut d'une personne, en un mot et une couleur. Il se déduit des quatre étapes (comite-etapes.js), rien de plus n'est écrit dans Baserow.
import { el } from "./comite-outils.js";

/** L'étape d'une personne (0 à 4) → son statut. Les couleurs sont dans comite.css, « statut-… ». */
const PAR_ETAPE = ["annule", "valider", "attente", "attente", "paye"];
export const STATUTS = { valider: "À valider", attente: "Attente paiement", paye: "Payé", annule: "Annulé" };
export const statutDe = (p) => PAR_ETAPE[p.etape];
export const badge = (p) => el("span", { className: `statut statut-${statutDe(p)}` }, STATUTS[statutDe(p)]);
