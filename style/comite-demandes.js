// Page comite.html : les demandes reçues. Le comité dit qui est la personne, et la demande devient une réservation.
import { $, bouton, comparer, el, euros, fenetre, lien, metres } from "./comite-outils.js";
import { chemin, maintenant, personne } from "./comite-etapes.js";
import { autresActions, fiche, infos, journal, notes } from "./comite-fiche.js";
import { CHAMPS_PROFIL, misesAJour, prioriteDe, PRIORITES, genreDe, ressemblance, semblables } from "./regles.js";
import { choix } from "./tableaux.js";

const DUREES = choix("demandes", "duree"), STATUTS = choix("demandes", "statut");
const LANGUES = { fr: "Français", nl: "Néerlandais", en: "Anglais" };
const nomDe = (d) => `${d.nom} ${d.prenom}`.trim();

/** Les champs d'une personne, les mêmes pour une demande et pour un profil. */
export const champsPersonne = (p = {}) => [
  { nom: "nom", titre: "Nom", valeur: p.nom, required: true, maxLength: 80, moitie: true }, { nom: "prenom", titre: "Prénom", valeur: p.prenom, maxLength: 80, moitie: true },
  { nom: "rue", titre: "Rue et numéro", valeur: p.rue, maxLength: 150 },
  { nom: "code_postal", titre: "Code postal", valeur: p.code_postal, maxLength: 12, moitie: true }, { nom: "localite", titre: "Localité", valeur: p.localite, maxLength: 80, moitie: true },
  { nom: "pays", titre: "Pays", valeur: p.pays ?? "Belgique", maxLength: 60, moitie: true }, { nom: "langue", titre: "Langue des e-mails", type: "select", options: LANGUES, valeur: p.langue || "fr", moitie: true },
  { nom: "email", titre: "E-mail", type: "email", valeur: p.email, maxLength: 200, moitie: true }, { nom: "telephone", titre: "Téléphone", type: "tel", valeur: p.telephone, maxLength: 30, moitie: true },
  { nom: "societe", titre: "Société", valeur: p.societe, maxLength: 120, moitie: true }, { nom: "tva", titre: "N° TVA", valeur: p.tva, maxLength: 30, moitie: true },
  { nom: "riverain", titre: "Riverain de Temploux", type: "checkbox", valeur: p.riverain },
];
const champsSouhait = (d = {}) => [
  { nom: "marchandises", titre: "Marchandises", type: "textarea", valeur: d.marchandises, maxLength: 1000 },
  { nom: "present", titre: "Présent l'année précédente", type: "checkbox", valeur: d.present }, { nom: "meme_place", titre: "Veut garder le même emplacement", type: "checkbox", valeur: d.meme_place },
  { nom: "places_precedentes", titre: "Ses emplacements de l'année précédente", valeur: d.places_precedentes, maxLength: 200, aide: "Par exemple : A003, A005" },
  { nom: "changer_taille", titre: "Veut agrandir ou diminuer", type: "checkbox", valeur: d.changer_taille },
  { nom: "circuit", titre: "Circuit souhaité", valeur: d.circuit, maxLength: 80 },
  { nom: "longueur", titre: "Longueur, en mètres", type: "number", valeur: d.longueur, min: 1, max: 200, moitie: true }, { nom: "profondeur", titre: "Profondeur, en mètres", type: "number", valeur: d.profondeur, min: 0.5, max: 10, moitie: true },
  { nom: "duree", titre: "Jours", type: "select", options: DUREES, valeur: d.duree || "deux_jours" },
  { nom: "remarques", titre: "Remarques", type: "textarea", valeur: d.remarques, maxLength: 1000 },
];

/** L'e-mail, le téléphone et l'adresse, prêts à cliquer. */
export const contact = (p) => [["E-mail", p.email && lien(p.email, `mailto:${encodeURIComponent(p.email)}`)], ["Téléphone", p.telephone && lien(p.telephone, `tel:${p.telephone.replace(/[^\d+]/g, "")}`)], ["Adresse", [p.rue, `${p.code_postal} ${p.localite}`.trim(), p.pays].filter(Boolean).join(", ")]];

/** Ce que la personne demande, en une phrase. */
export function souhaitDe(d) {
  const taille = d.longueur ? `${metres(d.longueur)} m${d.profondeur ? ` sur ${metres(d.profondeur)} m` : ""}` : "";
  const ou = d.meme_place ? `garder ${d.places_precedentes || "sa place"}${d.changer_taille ? ", en changeant la taille" : ""}` : d.present ? `changer de place (avant : ${d.places_precedentes || "non précisé"})` : "une première place";
  return [`Demande : ${ou}`, d.circuit && `circuit ${d.circuit}`, taille, DUREES[d.duree]?.toLowerCase()].filter(Boolean).join(", ");
}

/** Ajouter une demande reçue à une permanence. « depuis » remplit la fiche avec un profil connu. */
export const ajouterDemande = (c, depuis) => fenetre({
  titre: depuis ? `Demande de ${nomDe(depuis)}` : "Ajouter une demande", oui: "Enregistrer la demande",
  champs: [...champsPersonne(depuis), ...champsSouhait(), { nom: "prevenir", titre: "Envoyer l'e-mail « Nous avons reçu votre demande »", type: "checkbox" }],
  envoyer: (v, b) => c.agir(b, async () => {
    const r = await c.serveur.creer("demandes", { ...v, edition: c.edition });
    c.noter(r);
    c.aller(`demandes/${r.maj.demandes[0].id}`);
  }, "Demande enregistrée."),
});

export function ouvrirDemandes(c) {
  const reservationDe = (d) => c.donnees.reservations.find((r) => r.demande.includes(d.id));
  // La demande en cours de traitement : le profil choisi et les données cochées.
  let choisi = { demande: null, profil: null, choix: {} };

  const exporter = (lignes, b) => c.exporter(b, [["Référence", 34, (d) => d.numero], ["Reçue le", 12, (d) => new Date(d.recue_le), "dd/mm/yyyy"], ["Statut", 20, (d) => STATUTS[d.statut]], ["Priorité", 22, (d) => prioriteDe(d).titre],
      ...Object.entries(CHAMPS_PROFIL).map(([k, t]) => [t, 18, (d) => d[k]]), ["Marchandises", 40, (d) => d.marchandises], ["Emplacements précédents", 22, (d) => d.places_precedentes], ["Circuit", 12, (d) => d.circuit],
      ["Longueur (m)", 13, (d) => d.longueur], ["Profondeur (m)", 14, (d) => d.profondeur], ["Jours", 20, (d) => DUREES[d.duree]], ["Remarques", 40, (d) => d.remarques], ["Note du comité", 40, (d) => d.note]], lignes, "demandes", "Demandes");

  // ---------- Qui est cette personne ? ----------
  function choisirProfil(d) {
    const proches = semblables({ ...d, id: undefined }, c.donnees.brocanteurs);
    if (choisi.demande !== d.id) choisi = { demande: d.id, profil: proches.find((x) => x.sur)?.brocanteur.id ?? (proches.length ? null : 0), choix: {} };
    const b = c.trouver("brocanteurs", choisi.profil), changements = b ? misesAJour(b, d) : [];
    const option = (id, titre, detail) => el("li", {}, el("label", { className: "comite-option" }, el("input", { type: "radio", name: "profil", checked: choisi.profil === id, onchange: () => { choisi = { demande: d.id, profil: id, choix: {} }; c.afficher(); } }), el("span", {}, el("strong", {}, titre), el("small", {}, detail))));
    const passe = (x) => c.reservationsDe(x).map((r) => `${r.edition} : ${c.placesDe(r).map((p) => p.numero).join(", ") || "sans place"}`).slice(0, 3).join(" ; ");
    return maintenant(1, "D'abord, qui est cette personne ?",
      c.placePour?.demande === d.id && el("p", { className: "avis" }, `Ensuite, la place ${c.trouver("emplacements", c.placePour.place)?.numero} sera déjà choisie pour elle.`),
      el("p", {}, proches.length ? "Elle a peut-être déjà un profil. Choisissez la bonne ligne, puis vous passerez à sa place." : "Personne ne lui ressemble dans les brocanteurs connus."),
      proches.length ? el("ul", { className: "comite-options" }, proches.map((x) => option(x.brocanteur.id, nomDe(x.brocanteur), [x.pourquoi, x.brocanteur.localite, passe(x.brocanteur)].filter(Boolean).join(". "))), option(0, "C'est une autre personne", "Un nouveau profil sera créé"))
        : el("p", {}, "Un nouveau profil de brocanteur sera créé."),
      changements.length > 0 && el("div", {}, el("h4", {}, "Le profil et la demande sont différents : que garder dans le profil ?"),
        comparer({ choix: choisi.choix, titres: { ancien: "Le profil actuel", nouveau: "Cette demande" }, lignes: changements.map((m) => ({ champ: m.champ, titre: m.titre, ancien: m.avant, nouveau: m.apres })) })),
      el("p", { className: "erreur", role: "alert" }),
      el("p", { className: "boutons" }, el("button", { type: "button", className: "bouton petit", disabled: choisi.profil === null, onclick: (e) => traiter(d, e.currentTarget) }, "Continuer vers les places"), bouton("Refuser", () => refuser(d), "clair")),
      choisi.profil === null && el("p", { className: "aide" }, "Choisissez d'abord une ligne ci-dessus."));
  }
  const traiter = (d, b) => c.agir(b, async () => {
    const r = await c.serveur.faire("demandes", d.id, "traiter", choisi.profil ? { brocanteur: choisi.profil, champs: Object.keys(choisi.choix).filter((k) => choisi.choix[k] === "nouveau") } : { malgre_doublon: true });
    c.noter(r);
    c.aller(`reservations/${r.maj.reservations[0].id}`);
  });
  const refuser = (d) => d.email ? c.courrier({
    titre: `Refuser la demande de ${nomDe(d)}`, oui: "Refuser et envoyer", message: "Demande refusée, e-mail envoyé.",
    champs: [{ nom: "sans_mail", titre: "Refuser sans envoyer d'e-mail", type: "checkbox" }],
    preparer: () => c.serveur.faire("demandes", d.id, "refuser", { apercu: true }), envoyer: (v) => c.serveur.faire("demandes", d.id, "refuser", { sans_mail: v.sans_mail }),
  }) : fenetre({ titre: `Refuser la demande de ${nomDe(d)} ?`, oui: "Refuser", contenu: [el("p", {}, "Cette personne n'a pas d'adresse e-mail : prévenez-la vous-même.")], envoyer: (v, b) => c.agir(b, () => c.serveur.faire("demandes", d.id, "refuser", { sans_mail: true }), "Demande refusée.") });

  // ---------- La fiche ----------
  function suite(d) {
    const r = reservationDe(d);
    if (r) return el("div", { className: "fiche-suite" }, el("h3", {}, "Sa réservation"), el("p", {}, c.placesDe(r).length ? `Place ${c.placesDe(r).map((p) => p.numero).join(", ")}${r.prix != null ? `, ${euros(r.prix)}` : ""}` : "Aucune place choisie."), el("p", { className: "boutons" }, el("a", { className: "bouton petit", href: `#reservations/${r.id}` }, "Ouvrir la réservation")));
    if (d.statut === "nouvelle") return null; // « Qui est cette personne ? » prend toute la largeur
    return el("div", { className: "fiche-suite" }, el("h3", {}, STATUTS[d.statut]), el("p", { className: "erreur", role: "alert" }), el("p", { className: "boutons" }, bouton("Remettre dans les demandes à traiter", (b) => c.agir(b, () => c.serveur.modifier("demandes", d.id, { statut: "nouvelle" }), "Demande remise à traiter."), "clair")));
  }
  function rendre(d) {
    const r = reservationDe(d), p = personne(c, d, r), autres = c.donnees.demandes.filter((x) => x.id !== d.id && x.edition === d.edition && x.statut !== "refusee" && ressemblance(d, x)?.sur);
    return fiche({
      personne: p, sous: `${d.numero}. Priorité ${prioriteDe(d).rang} : ${prioriteDe(d).titre.toLowerCase()}.`, avancement: d.statut !== "refusee" && chemin(c, p),
      large: [autres.map((x) => el("p", { className: "avis" }, "Cette personne a envoyé une autre demande cette année : ", lien(x.numero, `#demandes/${x.id}`))), !r && d.statut === "nouvelle" && choisirProfil(d)],
      actions: [suite(d), autresActions(
        bouton("Modifier la demande", () => fenetre({ titre: "Modifier la demande", champs: [...champsPersonne(d), ...champsSouhait(d)], envoyer: (v, b) => { choisi.demande = null; return c.agir(b, () => c.serveur.modifier("demandes", d.id, v), "Demande modifiée."); } }), "clair"),
        bouton("Imprimer la fiche", () => print(), "clair"),
        !r && bouton("Effacer la demande", (b) => { if (confirm(`Effacer pour toujours la demande de ${nomDe(d)} ?`)) c.agir(b, async () => { const rep = await c.serveur.supprimer("demandes", d.id); c.noter(rep); c.aller("suivi"); }, "Demande effacée."); }, "lien"))],
      infos: [
        infos("Ce que la personne demande", [["Place", d.present ? (d.meme_place ? `Garder ${d.places_precedentes || "sa place"}` : `Changer de place${d.places_precedentes ? `, avant : ${d.places_precedentes}` : ""}`) : "Une première place"], ["Circuit", d.circuit], ["Taille", d.longueur ? `${metres(d.longueur)} m${d.profondeur ? ` sur ${metres(d.profondeur)} m` : ""}` : ""], ["Changer la taille", d.changer_taille && "Oui"], ["Jours", DUREES[d.duree]],
          ["Marchandises", d.marchandises], ["Description", d.description], ["Remarques", d.remarques]]),
        infos("Coordonnées", [...contact(d), ["Société", d.societe], ["N° TVA", d.tva], ["Langue", LANGUES[d.langue]], ["Reçue par", choix("demandes", "origine")[d.origine]]])],
      fil: [notes(c, "demandes", d, "note"), journal(c, p)],
    });
  }
  return { rendre, exporter };
}
