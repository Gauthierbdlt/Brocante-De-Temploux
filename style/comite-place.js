// Page comite.html : les couleurs des places, et la fiche d'une place dans le panneau de droite.
import { bouton, COTES, definitions, el, euros, fenetre, lien, metres, nommerStatuts, simple, titreCircuit } from "./comite-outils.js";
import { personnesDe } from "./comite-etapes.js";
import { chiffre } from "./comite-fiche.js";
import { badge } from "./comite-statut.js";
import { etatDe, JOURS as SAMEDI_DIMANCHE } from "./regles.js";
import { CIRCUITS, choix } from "./tableaux.js";

const STATUTS = choix("emplacements", "statut"), JOURS = choix("emplacements", "jours");
/** Une couleur par situation, partout la même. Le bleu, « choisie », s'ajoute par-dessus. Les tons sont dans comite-places.css. */
export const COULEURS = { libre: "Libres", reserve: "Réservées, pas payées", paye: "Payées", ferme: "Pas disponibles" };
export const couleurDe = (etat) => ({ libre: "libre", payee: "paye", bloquee: "ferme" })[etat] ?? "reserve";
/** Qui cite cette place dans sa demande : elle passe en premier dans la liste. */
const cle = (n) => String(n).toUpperCase().replace(/[\s-]/g, "").replace(/^([A-Z]*)0*/, "$1");
const cite = (d, p) => String(d?.places_precedentes ?? "").split(/[,;/+\s]+/).some((m) => m && cle(m) === cle(p.numero));

/** Les personnes qui attendent une place. Avec « p », une place ou un circuit : celles qui la demandent d'abord, puis les plus anciennes. */
export const attendent = (c, p = {}) => personnesDe(c).filter((x) => x.etape === 1).sort((a, b) => (p.numero ? cite(b.d, p) - cite(a.d, p) : 0) || (p.circuit ? (b.d?.circuit === p.circuit) - (a.d?.circuit === p.circuit) : 0) || String(a.date).localeCompare(String(b.date)));
export const souhait = (x) => [x.d?.circuit && titreCircuit(x.d.circuit), x.d?.longueur && `${metres(x.d.longueur)} m`].filter(Boolean).join(", ") || "Pas de souhait";
/** Ouvre la fiche de la personne, la place déjà choisie. « remplace » : la place qu'elle quitte. */
export function donnerPlace(c, x, p, remplace) { c.placePour = { demande: x.d?.id, reservation: x.r?.id, place: p.id, remplace }; c.aller(x.fiche); }

export const modifierPlace = (c, p, circuit = "A") => fenetre({
  titre: p ? `Modifier la place ${p.numero}` : "Ajouter une place", champs: [
    { nom: "numero", titre: "Numéro", valeur: p?.numero, required: true, maxLength: 20, moitie: true }, { nom: "circuit", titre: "Circuit", type: "select", options: CIRCUITS, valeur: p?.circuit || circuit, moitie: true },
    { nom: "longueur", titre: "Longueur, en mètres", type: "number", valeur: p?.longueur, min: 0, max: 99, required: true, moitie: true }, { nom: "profondeur", titre: "Profondeur, en mètres", type: "number", valeur: p?.profondeur, min: 0, max: 99, required: true, moitie: true },
    { nom: "statut", titre: "Existe cette année ?", type: "select", options: STATUTS, valeur: p?.statut || "disponible", moitie: true },
    { nom: "adresse", titre: "Adresse", valeur: p?.adresse, maxLength: 200, moitie: true },
    { nom: "remarques", titre: "Remarques, invisibles pour les exposants", type: "textarea", valeur: p?.remarques, maxLength: 2000, aide: "« Deux jours » ou « samedi seulement » dans les remarques limite les jours de la place." }, { nom: "carte", titre: "Lien Google Maps", type: "url", pattern: "https://.*", valeur: p?.carte, maxLength: 300 }],
  envoyer: (v, b) => c.agir(b, () => p ? c.serveur.modifier("emplacements", p.id, v) : c.serveur.creer("emplacements", v), p ? "Place modifiée." : "Place ajoutée."),
});

/** La fiche d'une place : qui l'occupe chaque jour, ou à qui la donner. */
export function ouvrirPlace(c, { fermer }) {
  const nomDe = (r) => c.trouver("brocanteurs", r.brocanteur[0])?.nom_complet ?? r.numero;
  /** Les personnes qui attendent une place. Cliquer ouvre leur fiche, la place déjà choisie : rien n'est enregistré avant « Attribuer ». */
  function donner(p) {
    const gens = attendent(c, p);
    const ul = el("ul", { className: "place-gens" }), cherche = el("input", { type: "search", placeholder: "Chercher un nom…", "aria-label": "Chercher une personne qui attend une place" });
    const montrer = () => {
      const trouves = gens.filter((x) => simple(`${x.nom} ${x.email}`).includes(simple(cherche.value.trim())));
      ul.replaceChildren(...trouves.slice(0, 8).map((x) => el("li", {}, el("button", { type: "button", onclick: () => donnerPlace(c, x, p) },
        el("strong", {}, x.nom), el("small", {}, cite(x.d, p) ? "A demandé cette place" : souhait(x))))),
        ...(trouves.length > 8 ? [el("li", { className: "aide" }, `Et ${trouves.length - 8} autres : écrivez leur nom.`)] : trouves.length ? [] : [el("li", { className: "aide" }, gens.length ? "Personne ne correspond." : "Personne n'attend une place.")]));
    };
    cherche.addEventListener("input", montrer);
    montrer();
    return el("section", { className: "fiche-suite" }, el("h3", {}, "Donner cette place à…"), gens.length > 8 && el("label", { className: "comite-cherche" }, cherche), ul, el("p", { className: "aide" }, "La fiche de la personne s'ouvre. Rien n'est enregistré avant votre accord."));
  }
  return function rendre(p) {
    const prises = c.prises(), parJour = SAMEDI_DIMANCHE.map((j) => ({ j, ...etatDe(p, prises, [j]) })), occupants = [...new Set(parJour.flatMap((x) => x.par))], gens = occupants.length ? personnesDe(c) : [];
    const passe = c.donnees.reservations.filter((r) => r.emplacements.includes(p.id) && r.statut !== "annulee").sort((a, b) => b.edition - a.edition);
    return [
      el("header", { className: "fiche-tete" }, el("h2", {}, `Place ${p.numero}`), el("p", { className: "comite-reference" }, [titreCircuit(p.circuit), COTES[p.cote]?.toLowerCase()].filter(Boolean).join(", "))),
      el("div", { className: "place-jours" }, parJour.map((x) => el("div", { className: `ton-${couleurDe(x.etat)}` }, el("small", {}, x.j === "samedi" ? "Samedi" : "Dimanche"), el("strong", {}, x.titre)))),
      occupants.map((r) => { const qui = gens.find((x) => x.r?.id === r.id); return el("section", { className: "fiche-suite attend" }, el("h3", {}, nomDe(r)), el("p", {}, qui && badge(qui), " ", choix("reservations", "duree")[r.duree]), el("p", { className: "boutons" }, el("a", { className: "bouton petit", href: `#reservations/${r.id}` }, "Ouvrir sa fiche"))); }),
      parJour.some((x) => x.etat === "libre") && donner(p),
      definitions([["Taille", chiffre(`${metres(p.longueur)} m sur ${metres(p.profondeur)} m, ${metres(p.longueur * p.profondeur)} m²`)], ["Prix", p.prix_1_jour > 0 && chiffre(`${euros(p.prix_1_jour)} un jour, ${euros(p.prix_2_jours)} deux jours`)], ["Jours possibles", JOURS[p.jours]], ["Existe cette année", STATUTS[p.statut]], ["Adresse", p.adresse], ["Remarques", p.remarques],
        ["Google Maps", p.carte && el("a", { href: p.carte, target: "_blank", rel: "noopener" }, "Ouvrir la carte")]]),
      passe.length > 0 && el("section", {}, el("h3", {}, "Toutes ses réservations"), el("ul", { className: "comite-documents" }, passe.map((r) => el("li", {}, lien(`${r.edition} : ${nomDe(r)}`, `#reservations/${r.id}`), el("small", {}, [nommerStatuts(choix("reservations", "statut"))[r.statut], r.prix != null && euros(r.prix)].filter(Boolean).join(", ")))))),
      el("div", { className: "fiche-autres" }, bouton("Modifier la place", () => modifierPlace(c, p), "clair"), !passe.length && bouton("Effacer la place", async (b) => { if (confirm(`Effacer la place ${p.numero} ?`) && await c.agir(b, () => c.serveur.supprimer("emplacements", p.id), "Place effacée.")) fermer(); }, "lien"), el("p", { className: "erreur", role: "alert" })),
      c.historique(p.numero),
    ];
  };
}
