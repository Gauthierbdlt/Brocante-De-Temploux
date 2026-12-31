// Page comite.html : les profils des brocanteurs, leurs réservations passées et présentes, et les doublons à réunir.
import { bouton, definitions, el, euros, fenetre, jourAn, ligne, lien, metres, ouvrirListe, tableau } from "./comite-outils.js";
import { ajouterDemande, champsPersonne } from "./comite-demandes.js";
import { CHAMPS_PROFIL, ressemblance, semblables } from "./regles.js";
import { choix } from "./tableaux.js";

const champs = (b = {}) => [...champsPersonne(b), { nom: "reduction", titre: "Réduction, en %", type: "number", valeur: b.reduction, min: 0, max: 100, aide: "Elle s'applique au prix de ses prochaines places." }, { nom: "remarques", titre: "Remarques, invisibles pour l'exposant", type: "textarea", valeur: b.remarques, maxLength: 2000 }];
/** Les profils qui portent presque sûrement la même personne, deux par deux. */
export function doublons(brocanteurs) {
  // Seuls les profils qui commencent pareil ou partagent un e-mail sont comparés : la liste peut être longue.
  const groupes = new Map(), paires = new Map();
  const ranger = (cle, b) => { if (cle) groupes.set(cle, [...(groupes.get(cle) ?? []), b]); };
  for (const b of brocanteurs) { ranger(b.email?.toLowerCase(), b); for (const n of new Set([b.nom, b.prenom])) ranger(n?.toLowerCase().slice(0, 2), b); }
  for (const g of groupes.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const r = ressemblance(g[i], g[j]);
    if (r) paires.set([g[i].id, g[j].id].sort().join(), { a: g[i], b: g[j], ...r });
  }
  return [...paires.values()];
}

export function ouvrirBrocanteurs(c, page) {
  let doubles = new Set();
  const placesDe = (b) => c.reservationsDe(b).filter((r) => r.edition === c.edition && r.statut !== "annulee").flatMap(c.placesDe).map((p) => p.numero).join(", ");
  const liste = ouvrirListe({
    page, vue: "brocanteurs", titre: "Brocanteurs",
    ajouter: () => fenetre({ titre: "Ajouter un brocanteur", champs: [...champs(), { nom: "malgre_doublon", titre: "Créer même si un profil ressemble", type: "checkbox" }], envoyer: (v, b) => c.agir(b, async () => { const r = await c.serveur.creer("brocanteurs", v); c.noter(r); c.aller(`brocanteurs/${r.maj.brocanteurs[0].id}`); }, "Profil créé.") }),
    onglets: () => [{ cle: "", titre: "Tous" }, { cle: "present", titre: `Avec une place en ${c.edition}`, garder: (b) => Boolean(placesDe(b)) }, { cle: "doubles", titre: "Doublons possibles", garder: (b) => doubles.has(b.id) }],
    texte: (b) => [b.nom_complet, b.prenom, b.email, b.telephone, b.localite, b.societe, b.remarques, placesDe(b)].join(" "),
    trier: (a, b) => a.nom_complet.localeCompare(b.nom_complet, "fr"),
    ligne: (b) => ({ titre: b.nom_complet, detail: [b.localite, b.riverain && "riverain"].filter(Boolean).join(", "), repere: placesDe(b) }),
    vide: (o) => o === "doubles" ? "Aucun doublon." : "Aucun profil pour l'instant. Un profil se crée quand vous traitez une demande.",
    exporter: (lignes, x) => c.exporter(x, [...Object.entries(CHAMPS_PROFIL).map(([k, t]) => [t, 18, (b) => b[k]]), ["Riverain", 9, (b) => b.riverain ? "Oui" : ""], ["Réduction (%)", 13, (b) => b.reduction], [`Places ${c.edition}`, 22, placesDe], ["Éditions", 24, (b) => [...new Set(c.reservationsDe(b).filter((r) => r.statut !== "annulee").map((r) => r.edition))].join(", ")], ["Remarques", 40, (b) => b.remarques]], lignes, "brocanteurs", "Brocanteurs"),
    rendre,
  });

  const reunir = (b, autre) => fenetre({
    titre: "Réunir deux profils", oui: "Réunir", contenu: [el("p", {}, `Les réservations de « ${autre.nom_complet} » passent à « ${b.nom_complet} », puis le profil « ${autre.nom_complet} » disparaît. Ce choix ne s'annule pas.`),
      el("p", {}, `Les données de « ${b.nom_complet} » restent. Celles qui manquent sont reprises de l'autre profil.`)],
    envoyer: (v, x) => c.agir(x, () => c.serveur.faire("brocanteurs", b.id, "fusionner", { avec: autre.id }), "Profils réunis."),
  });
  function rendre(b) {
    const reservations = c.reservationsDe(b), actuelles = reservations.filter((r) => r.edition === c.edition), anciennes = reservations.filter((r) => r.edition !== c.edition);
    const demandes = c.donnees.demandes.filter((d) => d.statut === "nouvelle" && ressemblance(d, b)?.sur);
    const lignes = (liste) => tableau(["Édition", "Places", "Statut", "Prix"], liste.map((r) => ligne(lien(String(r.edition), `#reservations/${r.id}`), c.placesDe(r).map((p) => p.numero).join(", ") || "À choisir", choix("reservations", "statut")[r.statut], r.prix != null ? euros(r.prix) : "")));
    return [
      el("header", {}, el("h2", {}, b.nom_complet), el("p", {}, [b.riverain && "Riverain de Temploux", b.reduction && `Réduction de ${metres(b.reduction)} %`, b.cree_le && `Profil créé le ${jourAn(b.cree_le)}`].filter(Boolean).join(". "))),
      semblables(b, c.donnees.brocanteurs).map((x) => el("p", { className: "avis" }, `${x.pourquoi} : `, lien(x.brocanteur.nom_complet, `#brocanteurs/${x.brocanteur.id}`), ". ", bouton("Réunir les deux", () => reunir(b, x.brocanteur), "lien"))),
      demandes.map((d) => el("p", { className: "avis" }, "Une demande attend : ", lien(d.numero, `#demandes/${d.id}`))),
      el("h3", {}, `Places attribuées en ${c.edition}`), actuelles.length ? lignes(actuelles) : el("p", {}, "Aucune."),
      el("h3", {}, "Autres éditions"), anciennes.length ? lignes(anciennes) : el("p", {}, "Aucune réservation enregistrée."),
      el("h3", {}, "Coordonnées"),
      definitions([["Adresse", [`${b.rue} ${b.numero_maison}`.trim(), `${b.code_postal} ${b.localite}`.trim(), b.pays].filter(Boolean).join(", ")], ["E-mail", b.email && lien(b.email, `mailto:${encodeURIComponent(b.email)}`)], ["Téléphone", b.telephone && lien(b.telephone, `tel:${b.telephone.replace(/[^\d+]/g, "")}`)],
        ["Société", b.societe], ["N° TVA", b.tva], ["Langue", { fr: "Français", nl: "Néerlandais", en: "Anglais" }[b.langue]], ["Remarques", b.remarques]]),
      el("p", { className: "boutons fiche-autres" },
        bouton("Modifier", () => fenetre({ titre: "Modifier le profil", champs: champs(b), envoyer: (v, x) => c.agir(x, () => c.serveur.modifier("brocanteurs", b.id, v), "Profil modifié.") }), "lien"),
        bouton("Ajouter une demande", () => ajouterDemande(c, b), "lien"), bouton("Imprimer", () => print(), "lien"),
        bouton("Réunir avec un autre profil", () => {
          const autres = c.donnees.brocanteurs.filter((x) => x.id !== b.id).sort((x, y) => x.nom_complet.localeCompare(y.nom_complet, "fr"));
          const d = fenetre({ titre: "Quel profil disparaît ?", classe: "etroite", oui: "Continuer", champs: [{ nom: "avec", titre: `À réunir dans « ${b.nom_complet} »`, type: "select", options: Object.fromEntries([["", "Choisir…"], ...autres.map((x) => [`p${x.id}`, `${x.nom_complet}${x.localite ? `, ${x.localite}` : ""}`])]), required: true }],
            envoyer: (v) => { d.close(); reunir(b, c.trouver("brocanteurs", Number(v.avec.slice(1)))); } });
        }, "lien"),
        !reservations.length && bouton("Effacer", (x) => { if (confirm(`Effacer le profil de ${b.nom_complet} ?`)) c.agir(x, async () => { const r = await c.serveur.supprimer("brocanteurs", b.id); c.noter(r); c.aller("brocanteurs"); }, "Profil effacé."); }, "lien")),
      c.historique(`profil ${b.id}`),
    ];
  }
  return {
    afficher(id) { doubles = new Set(doublons(c.donnees.brocanteurs).flatMap((p) => [p.a.id, p.b.id])); liste.afficher([...c.donnees.brocanteurs], id); },
    montrer: liste.montrer,
  };
}
