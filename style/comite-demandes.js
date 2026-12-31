// Page comite.html : les demandes reçues. Le comité dit qui est la personne, et la demande devient une réservation.
import { $, bouton, definitions, el, euros, fenetre, jourAn, jourCourt, lien, metres, ouvrirListe } from "./comite-outils.js";
import { CHAMPS_PROFIL, misesAJour, prioriteDe, PRIORITES, genreDe, ressemblance, semblables } from "./regles.js";
import { choix } from "./tableaux.js";

const DUREES = choix("demandes", "duree"), STATUTS = choix("demandes", "statut");
const LANGUES = { fr: "Français", nl: "Néerlandais", en: "Anglais" };
const PAYS = { "": "", ...choix("brocanteurs", "pays") };
const nomDe = (d) => `${d.nom} ${d.prenom}`.trim();

/** Les champs d'une personne, les mêmes pour une demande et pour un profil. */
export const champsPersonne = (p = {}) => [
  { nom: "nom", titre: "Nom", valeur: p.nom, required: true, maxLength: 80, moitie: true }, { nom: "prenom", titre: "Prénom", valeur: p.prenom, maxLength: 80, moitie: true },
  { nom: "rue", titre: "Rue", valeur: p.rue, maxLength: 120, moitie: true }, { nom: "numero_maison", titre: "Numéro", valeur: p.numero_maison, maxLength: 20, moitie: true },
  { nom: "code_postal", titre: "Code postal", valeur: p.code_postal, maxLength: 12, moitie: true }, { nom: "localite", titre: "Localité", valeur: p.localite, maxLength: 80, moitie: true },
  { nom: "pays", titre: "Pays", type: "select", options: PAYS, valeur: p.pays, moitie: true }, { nom: "langue", titre: "Langue des e-mails", type: "select", options: LANGUES, valeur: p.langue || "fr", moitie: true },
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

export function ouvrirDemandes(c, page) {
  const reservationDe = (d) => c.donnees.reservations.find((r) => r.demande.includes(d.id));
  // La demande en cours de traitement : le profil choisi et les données cochées.
  let choisi = { demande: null, profil: null, champs: new Set() };

  const liste = ouvrirListe({
    page, vue: "demandes", titre: "Demandes", ajouter: () => ajouterDemande(c),
    onglets: () => [{ cle: "nouvelle", titre: "À traiter", garder: (d) => d.statut === "nouvelle" }, { cle: "en_cours", titre: "En cours", garder: (d) => d.statut === "en_cours" },
      { cle: "traitee", titre: "Traitées", garder: (d) => d.statut === "traitee" }, { cle: "refusee", titre: "Refusées", garder: (d) => d.statut === "refusee" }, { cle: "", titre: "Toutes" }],
    filtres: [{ cle: "genre", titre: "Priorité", choix: Object.fromEntries(Object.entries(PRIORITES).map(([k, p]) => [k, p.titre])), garder: (d, v) => genreDe(d) === v },
      { cle: "duree", titre: "Jours", choix: DUREES, garder: (d, v) => d.duree === v }],
    texte: (d) => [nomDe(d), d.prenom, d.nom, d.numero, d.email, d.telephone, d.localite, d.societe, d.marchandises, d.places_precedentes].join(" "),
    trier: (a, b) => String(a.recue_le).localeCompare(String(b.recue_le)),
    ligne: (d) => ({ titre: nomDe(d), detail: `${prioriteDe(d).titre}${d.localite ? `, ${d.localite}` : ""}`, repere: jourCourt(d.recue_le) }),
    vide: (o) => o === "nouvelle" ? "Aucune demande à traiter." : "Aucune demande ici.",
    exporter: (lignes, b) => c.exporter(b, [["Numéro", 14, (d) => d.numero], ["Reçue le", 12, (d) => new Date(d.recue_le), "dd/mm/yyyy"], ["Statut", 20, (d) => STATUTS[d.statut]], ["Priorité", 22, (d) => prioriteDe(d).titre],
      ...Object.entries(CHAMPS_PROFIL).map(([k, t]) => [t, 18, (d) => d[k]]), ["Marchandises", 40, (d) => d.marchandises], ["Emplacements précédents", 22, (d) => d.places_precedentes], ["Circuit", 12, (d) => d.circuit],
      ["Longueur (m)", 13, (d) => d.longueur], ["Profondeur (m)", 14, (d) => d.profondeur], ["Jours", 20, (d) => DUREES[d.duree]], ["Remarques", 40, (d) => d.remarques], ["Note du comité", 40, (d) => d.note]], lignes, "demandes", "Demandes"),
    rendre,
  });

  // ---------- Qui est cette personne ? ----------
  function choisirProfil(d) {
    const proches = semblables({ ...d, id: undefined }, c.donnees.brocanteurs);
    if (choisi.demande !== d.id) choisi = { demande: d.id, profil: proches.find((x) => x.sur)?.brocanteur.id ?? (proches.length ? null : 0), champs: null };
    const b = c.trouver("brocanteurs", choisi.profil), changements = b ? misesAJour(b, d) : [];
    choisi.champs ??= new Set(changements.map((m) => m.champ));
    const option = (id, titre, detail) => el("li", {}, el("label", { className: "comite-option" }, el("input", { type: "radio", name: "profil", checked: choisi.profil === id, onchange: () => { choisi = { demande: d.id, profil: id, champs: null }; c.afficher(); } }), el("span", {}, el("strong", {}, titre), el("small", {}, detail))));
    const passe = (x) => c.reservationsDe(x).map((r) => `${r.edition} : ${c.placesDe(r).map((p) => p.numero).join(", ") || "sans place"}`).slice(0, 3).join(" ; ");
    return el("div", { className: "fiche-suite" },
      el("h3", {}, proches.length ? "Cette personne a peut-être déjà un profil" : "Personne ne ressemble à cette demande"),
      proches.length ? el("ul", { className: "comite-options" }, proches.map((x) => option(x.brocanteur.id, nomDe(x.brocanteur), [x.pourquoi, x.brocanteur.localite, passe(x.brocanteur)].filter(Boolean).join(". "))), option(0, "C'est une autre personne", "Un nouveau profil sera créé"))
        : el("p", {}, "Un nouveau profil de brocanteur sera créé."),
      changements.length > 0 && el("fieldset", { className: "comite-changements" }, el("legend", {}, "Données différentes : cochez celles à mettre à jour dans le profil"),
        changements.map((m) => el("label", { className: "comite-radio" }, el("input", { type: "checkbox", checked: choisi.champs.has(m.champ), onchange: (e) => { choisi.champs[e.target.checked ? "add" : "delete"](m.champ); } }), el("span", {}, `${m.titre} : `, m.avant ? el("s", {}, m.avant) : "rien", ` → ${m.apres}`)))),
      el("p", { className: "erreur", role: "alert" }),
      el("p", { className: "boutons" }, el("button", { type: "button", className: "bouton petit", disabled: choisi.profil === null, onclick: (e) => traiter(d, e.currentTarget) }, "Continuer vers les places"), bouton("Refuser", () => refuser(d), "clair")),
      choisi.profil === null && el("p", { className: "aide" }, "Choisissez d'abord une ligne ci-dessus."));
  }
  const traiter = (d, b) => c.agir(b, async () => {
    const r = await c.serveur.faire("demandes", d.id, "traiter", choisi.profil ? { brocanteur: choisi.profil, champs: [...choisi.champs] } : { malgre_doublon: true });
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
    if (r) return el("div", { className: "fiche-suite" }, el("h3", {}, `Réservation : ${choix("reservations", "statut")[r.statut]}`), el("p", {}, c.placesDe(r).length ? `Place ${c.placesDe(r).map((p) => p.numero).join(", ")}${r.prix != null ? `, ${euros(r.prix)}` : ""}` : "Aucune place choisie."), el("p", {}, lien("Ouvrir la réservation", `#reservations/${r.id}`)));
    if (d.statut === "nouvelle") return choisirProfil(d);
    return el("div", { className: "fiche-suite" }, el("h3", {}, STATUTS[d.statut]), el("p", { className: "erreur", role: "alert" }), el("p", { className: "boutons" }, bouton("Remettre dans les demandes à traiter", (b) => c.agir(b, () => c.serveur.modifier("demandes", d.id, { statut: "nouvelle" }), "Demande remise à traiter."), "clair")));
  }
  function rendre(d) {
    const autres = c.donnees.demandes.filter((x) => x.id !== d.id && x.edition === d.edition && x.statut !== "refusee" && ressemblance(d, x)?.sur);
    return [
      el("header", {}, el("h2", {}, nomDe(d)), el("p", {}, `Demande n° ${d.numero}, reçue le ${jourAn(d.recue_le)}. Priorité ${prioriteDe(d).rang} : ${prioriteDe(d).titre.toLowerCase()}.`)),
      autres.map((x) => el("p", { className: "avis" }, "Cette personne a envoyé une autre demande cette année : ", lien(x.numero, `#demandes/${x.id}`))),
      suite(d),
      el("p", { className: "comite-phrase" }, `${souhaitDe(d)}.`),
      definitions([["Marchandises", d.marchandises], ["Remarques", d.remarques], ["Présent l'année précédente", d.present ? "Oui" : "Non"], ["Même emplacement", d.present ? (d.meme_place ? "Oui" : "Non") : ""], ["Emplacements précédents", d.places_precedentes],
        ["Circuit souhaité", d.circuit], ["Taille souhaitée", d.longueur ? `${metres(d.longueur)} m${d.profondeur ? ` sur ${metres(d.profondeur)} m` : ""}` : ""], ["Jours", DUREES[d.duree]],
        ["Adresse", [`${d.rue} ${d.numero_maison}`.trim(), `${d.code_postal} ${d.localite}`.trim(), d.pays].filter(Boolean).join(", ")], ["E-mail", d.email && lien(d.email, `mailto:${encodeURIComponent(d.email)}`)], ["Téléphone", d.telephone && lien(d.telephone, `tel:${d.telephone.replace(/[^\d+]/g, "")}`)],
        ["Société", d.societe], ["N° TVA", d.tva], ["Langue", LANGUES[d.langue]], ["Reçue par", choix("demandes", "origine")[d.origine]], ["Note du comité", d.note]]),
      el("p", { className: "boutons fiche-autres" },
        bouton("Modifier", () => fenetre({ titre: "Modifier la demande", champs: [...champsPersonne(d), ...champsSouhait(d), { nom: "note", titre: "Note du comité, invisible pour l'exposant", type: "textarea", valeur: d.note, maxLength: 2000 }], envoyer: (v, b) => { choisi.demande = null; return c.agir(b, () => c.serveur.modifier("demandes", d.id, v), "Demande modifiée."); } }), "lien"),
        bouton("Imprimer", () => print(), "lien"),
        !reservationDe(d) && bouton("Effacer", (b) => { if (confirm(`Effacer pour toujours la demande de ${nomDe(d)} ?`)) c.agir(b, async () => { const r = await c.serveur.supprimer("demandes", d.id); c.noter(r); c.aller("demandes"); }, "Demande effacée."); }, "lien")),
      c.historique(d.numero),
    ];
  }
  return { afficher: (id) => liste.afficher(c.donnees.demandes.filter((d) => d.edition === c.edition || d.id === id), id), montrer: liste.montrer };
}
