// Page comite.html : le panneau de droite. Il montre une fiche sans cacher la liste, et passe à la personne suivante ou précédente.
import { $, el, ouvrirFiche } from "./comite-outils.js";
import { personnesDe } from "./comite-etapes.js";

const cleDe = (p) => p.d ? `d${p.d.id}` : `r${p.r.id}`; // la demande garde son numéro quand elle devient une réservation
const icone = (nom) => `<svg class="ico" aria-hidden="true"><use href="#i-${nom}"/></svg>`;

/** « fiches » : { nom du tableau : rendre(ligne) }. « ordre » donne la liste du suivi. « fermer » revient à la page d'où l'on vient. */
export function ouvrirTiroir(c, tiroir, { fiches, ordre, fermer }) {
  let file = null, cleListe = "", courante = null;
  const rang = el("p", { className: "rang", role: "status" }), corps = el("div");
  const aller = (pas) => { const p = voisine(pas); if (p) c.aller(p.fiche); };
  const fleche = (titre, nom, pas) => el("button", { type: "button", className: "rond", title: `${titre} (touche ${pas < 0 ? "←" : "→"})`, "aria-label": titre, innerHTML: icone(nom), onclick: () => aller(pas) });
  const avant = fleche("Personne précédente", "avant", -1), apres = fleche("Personne suivante", "apres", 1);
  tiroir.append(el("div", { className: "tiroir-barre" }, avant, apres, rang, el("button", { type: "button", className: "rond", title: "Fermer (touche Échap)", "aria-label": "Fermer la fiche", innerHTML: icone("croix"), onclick: () => fermer() })), corps);
  const montrer = Object.fromEntries(Object.entries(fiches).map(([nom, rendre]) => [nom, ouvrirFiche(corps, tiroir, (id) => c.trouver(nom, id), rendre)]));

  /** La file est celle de la liste au moment où la fiche s'ouvre : une personne traitée y garde sa place. */
  function voisine(pas) {
    const par = new Map(personnesDe(c).map((p) => [cleDe(p), p]));
    for (let i = file.indexOf(courante) + pas; courante && i >= 0 && i < file.length; i += pas) if (par.has(file[i])) return par.get(file[i]);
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
      const gens = personnesDe(c), p = gens.find((x) => (nom === "reservations" ? x.r : x.d)?.id === id), liste = ordre();
      courante = p ? cleDe(p) : null;
      if (!file || cleListe !== liste.cle || (p && !file.includes(courante))) {
        file = liste.gens.map(cleDe);
        cleListe = liste.cle;
        if (p && !file.includes(courante)) file = gens.map(cleDe);
      }
      tiroir.hidden = false;
      const place = file.indexOf(courante);
      rang.textContent = place < 0 ? "" : `${place + 1} sur ${file.length}`;
      avant.disabled = !voisine(-1); apres.disabled = !voisine(1);
      montrer[nom](id);
      return p;
    },
    cacher() { tiroir.hidden = true; file = null; corps.replaceChildren(); },
  };
}
