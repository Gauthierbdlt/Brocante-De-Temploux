// Page comite.html : le panneau de droite. Il montre une fiche sans cacher la liste, et passe à la personne suivante ou précédente.
import { $, el, ouvrirFiche, parNumero } from "./comite-outils.js";
import { personnesDe } from "./comite-etapes.js";

/** La demande garde son numéro quand elle devient une réservation. */
const personne = (p) => ({ cle: p.d ? `d${p.d.id}` : `r${p.r.id}`, fiche: p.fiche, lignes: [p.d && `demandes/${p.d.id}`, p.r && `reservations/${p.r.id}`] });
const icone = (nom) => `<svg class="ico" aria-hidden="true"><use href="#i-${nom}"/></svg>`;

/** « fiches » : { nom du tableau : rendre(ligne) }. « ordre » donne la liste du suivi. « fermer » revient à la page d'où l'on vient. */
export function ouvrirTiroir(c, tiroir, { fiches, ordre, fermer }) {
  let file = null, cleListe = "", courante = null, tous = new Map();
  const rang = el("p", { className: "rang", role: "status" }), corps = el("div");
  const aller = (pas) => { const p = voisine(pas); if (p) c.aller(p.fiche); };
  const fleche = (titre, nom, pas) => el("button", { type: "button", className: "rond", title: `${titre} (touche ${pas < 0 ? "←" : "→"})`, "aria-label": titre, innerHTML: icone(nom), onclick: () => aller(pas) });
  const avant = fleche("Précédent", "avant", -1), apres = fleche("Suivant", "apres", 1);
  tiroir.append(el("div", { className: "tiroir-barre" }, avant, apres, rang, el("button", { type: "button", className: "rond", title: "Fermer (touche Échap)", "aria-label": "Fermer la fiche", innerHTML: icone("croix"), onclick: () => fermer() })), corps);
  const montrer = Object.fromEntries(Object.entries(fiches).map(([nom, rendre]) => [nom, ouvrirFiche(corps, tiroir, (id) => c.trouver(nom, id), rendre)]));

  /** Tout ce qui peut se suivre : les personnes de l'année, ou les places de la même rue. */
  function voisins(nom, id) {
    if (nom !== "emplacements") return personnesDe(c).map(personne);
    const circuit = c.trouver(nom, id)?.circuit;
    return c.donnees.emplacements.filter((p) => p.circuit === circuit).sort(parNumero).map((p) => ({ cle: `e${p.id}`, fiche: `emplacements/${p.id}`, lignes: [`emplacements/${p.id}`] }));
  }
  /** La file est celle de la liste au moment où la fiche s'ouvre : une personne traitée y garde sa place. */
  function voisine(pas) {
    for (let i = file.indexOf(courante) + pas; courante && i >= 0 && i < file.length; i += pas) if (tous.has(file[i])) return tous.get(file[i]);
    return null;
  }
  addEventListener("keydown", (e) => {
    if (tiroir.hidden || $("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
    if (e.key === "Escape") fermer();
    else if (e.key === "ArrowLeft") aller(-1);
    else if (e.key === "ArrowRight") aller(1);
  });
  return {
    afficher(nom, id) {
      const gens = voisins(nom, id), p = gens.find((x) => x.lignes.includes(`${nom}/${id}`)), liste = ordre();
      tous = new Map(gens.map((x) => [x.cle, x]));
      courante = p?.cle ?? null;
      if (!file || cleListe !== liste.cle || (p && !file.includes(courante))) {
        cleListe = liste.cle;
        file = liste.gens.map((x) => personne(x).cle);
        if (p && !file.includes(courante)) file = [...tous.keys()];
      }
      tiroir.hidden = false;
      const place = file.indexOf(courante);
      rang.textContent = place < 0 ? "" : `${place + 1} sur ${file.length}`;
      avant.disabled = !voisine(-1); apres.disabled = !voisine(1);
      montrer[nom](id);
    },
    cacher() { tiroir.hidden = true; file = null; corps.replaceChildren(); },
  };
}
