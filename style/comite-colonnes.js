// Page comite.html : le suivi en colonnes, une par étape. Glisser une personne vers la colonne suivante ouvre la fenêtre qui fait avancer son dossier.
import { bouton, el, euros, metres, pluriel } from "./comite-outils.js";
import { enRetard } from "./comite-etapes.js";
import { depot, glissable } from "./comite-glisser.js";
import { noterPaiement } from "./comite-reservations.js";

const PAR_COLONNE = 30;
/** Une colonne par étape : [titre, couleur du statut, ce qui se passe quand on y dépose quelqu'un]. */
const COLONNES = {
  1: ["À valider", "valider"],
  2: ["Placés, pas prévenus", "attente", "Déposez ici pour choisir sa place"],
  3: ["Paiement demandé", "attente", "Déposez ici pour envoyer la place et le paiement"],
  4: ["Payés", "paye", "Déposez ici pour noter son paiement"],
};

/** « demanderPaiement » montre l'e-mail avec la place et le paiement avant l'envoi. */
export function ouvrirColonnes(c, { demanderPaiement }) {
  const visibles = { 1: PAR_COLONNE, 2: PAR_COLONNE, 3: PAR_COLONNE, 4: PAR_COLONNE };
  const boite = el("div", { className: "comite-colonnes" });
  /** D'une étape à l'autre, seuls ces passages existent : on ne revient pas en arrière en glissant. */
  const passe = (p, vers) => vers === 2 ? p.etape === 1 : vers === 3 ? p.etape === 2 : vers === 4 && (p.etape === 2 || p.etape === 3);
  function avancer(p, vers) {
    if (vers === 2) return c.aller(p.fiche);
    if (vers === 4) return noterPaiement(c, p.r);
    if (!p.email) return c.dire(`${p.nom} n'a pas d'adresse e-mail. Ouvrez sa fiche pour l'ajouter.`);
    if (!(p.r.prix > 0)) return c.dire(`Le prix de ${p.nom} manque. Ouvrez sa fiche pour le fixer.`);
    demanderPaiement(p.r);
  }
  function carte(p) {
    const taille = p.r?.longueur ?? p.d?.longueur, prix = p.r?.prix, souci = p.bloque ? "E-mail pas parti" : enRetard(p.r) ? "En retard" : "";
    const e = el("article", { className: "comite-carte" },
      el("div", { className: "qui" }, el("a", { href: `#${p.fiche}`, draggable: false }, p.nom), el("small", {}, p.b?.localite ?? p.d?.localite)),
      (p.places.length > 0 || taille || prix != null) && el("p", { className: "chiffre" }, [p.places.map((x) => x.numero).join(", "), taille && `${metres(taille)} m`, prix != null && p.etape > 1 && euros(prix)].filter(Boolean).join(" · ")),
      souci && el("small", { className: "comite-souci" }, souci));
    e.dataset.fiche = p.fiche;
    e.addEventListener("click", (x) => { if (!x.target.closest("a") && !String(getSelection())) c.aller(p.fiche); });
    return p.etape < 4 ? glissable(e, { nom: p.nom, personne: p }) : e;
  }
  return {
    boite,
    afficher(gens) {
      const avant = boite.scrollLeft;
      boite.replaceChildren(...Object.entries(COLONNES).map(([cle, [titre, couleur, invite]]) => {
        const etape = Number(cle), siennes = gens.filter((p) => p.etape === etape), reste = siennes.length - visibles[etape];
        const colonne = el("section", { className: `comite-colonne statut-${couleur}`, "aria-label": `${titre} : ${pluriel(siennes.length, "personne")}` },
          el("h3", {}, titre, el("strong", {}, String(siennes.length))), invite && el("p", { className: "invite", "aria-hidden": "true" }, invite),
          siennes.slice(0, visibles[etape]).map(carte), !siennes.length && el("p", { className: "vide" }, "Personne"),
          reste > 0 && bouton(`Voir la suite (${reste})`, () => { visibles[etape] += PAR_COLONNE; c.afficher(); }, "clair"));
        return depot(colonne, ({ personne: p }) => Boolean(p) && passe(p, etape), ({ personne: p }) => avancer(p, etape));
      }));
      boite.scrollLeft = avant;
    },
  };
}
