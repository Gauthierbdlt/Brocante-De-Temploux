// Page comite.html : les profils des brocanteurs, leurs réservations passées et présentes, et les doublons à réunir.
import { nommerStatuts, bouton, comparer, definitions, el, euros, fenetre, jourAn, ligne, lien, metres, ouvrirListe, pluriel, tableau } from "./comite-outils.js";
import { ajouterDemande, champsPersonne, souhaitDe } from "./comite-demandes.js";
import { CHAMPS_PROFIL, ressemblance, semblables } from "./regles.js";
import { choix } from "./tableaux.js";

const champs = (b = {}) => [...champsPersonne(b), { nom: "reduction", titre: "Réduction, en %", type: "number", valeur: b.reduction, min: 0, max: 100, aide: "Elle s'applique au prix de ses prochaines places." }, { nom: "remarques", titre: "Remarques, invisibles pour l'exposant", type: "textarea", valeur: b.remarques, maxLength: 2000 }];
/** Le comité a vérifié : ces deux profils sont deux personnes. */
const verifies = (c, a, b) => c.differents?.includes([a.id, b.id].sort((x, y) => x - y).join("-"));
/** Les profils qui portent peut-être la même personne, deux par deux, sans ceux que le comité a vérifiés. */
export function doublons(c) {
  // Seuls les profils qui commencent pareil ou partagent un e-mail sont comparés : la liste peut être longue.
  const groupes = new Map(), paires = new Map();
  const ranger = (cle, b) => { if (cle) groupes.set(cle, [...(groupes.get(cle) ?? []), b]); };
  for (const b of c.donnees.brocanteurs) { ranger(b.email?.toLowerCase(), b); for (const n of new Set([b.nom, b.prenom])) ranger(n?.toLowerCase().slice(0, 2), b); }
  for (const g of groupes.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const r = ressemblance(g[i], g[j]);
    if (r && !verifies(c, g[i], g[j])) paires.set([g[i].id, g[j].id].sort().join(), { a: g[i], b: g[j], ...r });
  }
  return [...paires.values()];
}

export function ouvrirBrocanteurs(c, page) {
  let doubles = new Set();
  const placesDe = (b) => c.reservationsDe(b).filter((r) => r.edition === c.edition && r.statut !== "annulee").flatMap(c.placesDe).map((p) => p.numero).join(", ");
  const liste = ouvrirListe({
    page, vue: "brocanteurs", titre: "Brocanteurs", intro: "Tous les exposants connus, avec leurs places des autres années.",
    ajouter: () => fenetre({ titre: "Ajouter un brocanteur", champs: [...champs(), { nom: "malgre_doublon", titre: "Créer même si un profil ressemble", type: "checkbox" }], envoyer: (v, b) => c.agir(b, async () => { const r = await c.serveur.creer("brocanteurs", v); c.noter(r); c.aller(`brocanteurs/${r.maj.brocanteurs[0].id}`); }, "Profil créé.") }),
    onglets: () => [{ cle: "", titre: "Tous" }, { cle: "present", titre: `Avec une place en ${c.edition}`, garder: (b) => Boolean(placesDe(b)) }, { cle: "doubles", titre: "Doublons possibles", garder: (b) => doubles.has(b.id) }],
    texte: (b) => [b.ref, b.nom_complet, b.prenom, b.email, b.telephone, b.localite, b.societe, b.remarques, placesDe(b)].join(" "),
    trier: (a, b) => a.nom_complet.localeCompare(b.nom_complet, "fr"),
    ligne: (b) => ({ titre: b.nom_complet, detail: [b.localite, b.riverain && "riverain"].filter(Boolean).join(", "), repere: placesDe(b) }),
    vide: (o) => o === "doubles" ? "Aucun doublon." : "Aucun profil pour l'instant. Un profil se crée quand vous traitez une demande.",
    exporter: (lignes, x) => c.exporter(x, [["Référence", 40, (b) => b.ref], ...Object.entries(CHAMPS_PROFIL).map(([k, t]) => [t, 18, (b) => b[k]]), ["Riverain", 9, (b) => b.riverain ? "Oui" : ""], ["Réduction (%)", 13, (b) => b.reduction], [`Places ${c.edition}`, 22, placesDe], ["Éditions", 24, (b) => [...new Set(c.reservationsDe(b).filter((r) => r.statut !== "annulee").map((r) => r.edition))].join(", ")], ["Remarques", 40, (b) => b.remarques]], lignes, "brocanteurs", "Brocanteurs"),
    rendre,
  });

  // ---------- Réunir deux profils ----------
  const LANGUES = { fr: "Français", nl: "Néerlandais", en: "Anglais" };
  const INFOS = [...Object.entries(CHAMPS_PROFIL), ["riverain", "Riverain", (v) => v ? "Oui" : "Non"], ["langue", "Langue", (v) => LANGUES[v]], ["reduction", "Réduction", (v) => v ? `${metres(v)} %` : ""], ["remarques", "Remarques"]];
  const verifier = (x, y, bouton, differents = true) => c.agir(bouton, async () => { c.noterReglages(await c.serveur.changerReglages("differents", { a: x.id, b: y.id, differents })); }, differents ? "Noté : deux personnes différentes." : "Remis dans les doublons possibles.");
  function reunir(x, y) {
    const [ancien, nouveau] = x.id < y.id ? [x, y] : [y, x], choisis = {};
    const resume = (b) => { const n = c.reservationsDe(b).length; return `${b.nom_complet}, ${n ? pluriel(n, "réservation") : "aucune réservation"}`; };
    const d = fenetre({
      titre: "Réunir deux profils", classe: "large", oui: "Réunir les deux profils", contenu: [
        el("p", {}, "Choisissez l'information à garder sur chaque ligne. L'ancien est le profil créé en premier."),
        comparer({ choix: choisis, deux: ["remarques"], titres: { ancien: resume(ancien), nouveau: resume(nouveau) }, lignes: INFOS.map(([champ, titre, dire = (v) => v]) => ({ champ, titre, ancien: dire(ancien[champ]), nouveau: dire(nouveau[champ]) })) }),
        el("p", { className: "aide" }, "Les réservations, les demandes et l'historique des deux profils se retrouvent ensemble. Il ne reste qu'un profil, et ce choix ne s'annule pas.")],
      envoyer: (v, b) => c.agir(b, async () => {
        c.noter(await c.serveur.faire("brocanteurs", ancien.id, "fusionner", { avec: nouveau.id, choix: choisis }));
        c.aller(`brocanteurs/${ancien.id}`);
      }, "Profils réunis."),
      autres: !verifies(c, x, y) && ressemblance(x, y) && bouton("Ce sont deux personnes différentes", async (b) => { if (await verifier(x, y, b)) d.close(); }, "clair"),
    });
  }

  // ---------- La fiche ----------
  function rendre(b) {
    const reservations = c.reservationsDe(b), siennes = c.donnees.demandes.filter((d) => d.brocanteur.includes(b.id) || reservations.some((r) => r.demande.includes(d.id))).sort((x, y) => String(y.recue_le).localeCompare(String(x.recue_le)));
    const attendent = c.donnees.demandes.filter((d) => d.statut === "nouvelle" && !siennes.includes(d) && ressemblance(d, b)?.sur);
    const STATUTS = nommerStatuts(choix("reservations", "statut")), DUREES = choix("reservations", "duree"), maintenant = placesDe(b);
    const proches = semblables(b, c.donnees.brocanteurs);
    return [
      el("header", {}, el("h2", {}, b.nom_complet), el("p", { className: "comite-reference" }, `Référence : ${b.ref}`), el("p", {}, [b.riverain && "Riverain de Temploux", b.reduction && `Réduction de ${metres(b.reduction)} %`].filter(Boolean).join(". "))),
      proches.filter((x) => !verifies(c, b, x.brocanteur)).map((x) => el("div", { className: "avis comite-double" }, el("p", {}, `Peut-être la même personne. ${x.pourquoi} : `, lien(x.brocanteur.nom_complet, `#brocanteurs/${x.brocanteur.id}`), "."),
        el("p", { className: "boutons" }, bouton("Comparer et réunir", () => reunir(b, x.brocanteur)), bouton("Ce sont deux personnes différentes", (y) => verifier(b, x.brocanteur, y), "clair")))),
      attendent.map((d) => el("p", { className: "avis" }, "Une demande attend : ", lien(d.numero, `#demandes/${d.id}`))),
      el("p", { className: "comite-phrase" }, maintenant ? `En ${c.edition} : ${maintenant}.` : `Aucune place en ${c.edition}.`),
      el("h3", {}, "Historique"),
      reservations.length ? tableau(["Année", "Places", "Jours", "État", "Prix", "Payé"], reservations.map((r) => ligne(lien(String(r.edition), `#reservations/${r.id}`), c.placesDe(r).map((p) => p.numero).join(", ") || "À choisir", DUREES[r.duree], STATUTS[r.statut], r.prix != null ? euros(r.prix) : "", r.montant_paye ? [euros(r.montant_paye), r.paye_le && el("small", {}, jourAn(r.paye_le))] : "")), "comite-annees")
        : el("p", {}, "Aucune réservation enregistrée."),
      siennes.length > 0 && el("div", {}, el("h4", {}, "Ses demandes"), el("ul", { className: "comite-documents" }, siennes.map((d) => el("li", {}, lien(d.numero, `#demandes/${d.id}`), el("small", {}, `${choix("demandes", "statut")[d.statut]}. ${souhaitDe(d)}.`))))),
      c.historique([b.ref, `profil ${b.id}`, ...reservations.map((r) => r.numero), ...siennes.map((d) => d.numero)], "Tout ce qui a été fait : e-mails, paiements, corrections"),
      el("h3", {}, "Coordonnées"),
      definitions([["Adresse", [b.rue, `${b.code_postal} ${b.localite}`.trim(), b.pays].filter(Boolean).join(", ")], ["E-mail", b.email && lien(b.email, `mailto:${encodeURIComponent(b.email)}`)], ["Téléphone", b.telephone && lien(b.telephone, `tel:${b.telephone.replace(/[^\d+]/g, "")}`)],
        ["Société", b.societe], ["N° TVA", b.tva], ["Langue", LANGUES[b.langue]], ["Remarques", b.remarques]]),
      el("p", { className: "boutons fiche-autres" },
        bouton("Modifier", () => fenetre({ titre: "Modifier le profil", champs: champs(b), envoyer: (v, x) => c.agir(x, () => c.serveur.modifier("brocanteurs", b.id, v), "Profil modifié.") }), "lien"),
        bouton("Ajouter une demande", () => ajouterDemande(c, b), "lien"), bouton("Imprimer", () => print(), "lien"),
        bouton("Réunir avec un autre profil", () => {
          const autres = c.donnees.brocanteurs.filter((x) => x.id !== b.id).sort((x, y) => x.nom_complet.localeCompare(y.nom_complet, "fr"));
          const d = fenetre({ titre: "Réunir avec quel profil ?", classe: "etroite", oui: "Comparer", champs: [{ nom: "avec", titre: `À comparer avec « ${b.nom_complet} »`, type: "select", options: Object.fromEntries([["", "Choisir…"], ...autres.map((x) => [`p${x.id}`, `${x.nom_complet}${x.localite ? `, ${x.localite}` : ""}`])]), required: true }],
            envoyer: (v) => { d.close(); reunir(b, c.trouver("brocanteurs", Number(v.avec.slice(1)))); } });
        }, "lien"),
        proches.filter((x) => verifies(c, b, x.brocanteur)).map((x) => bouton(`Revoir le doublon avec ${x.brocanteur.nom_complet}`, (y) => verifier(b, x.brocanteur, y, false), "lien")),
        !reservations.length && bouton("Effacer", (x) => { if (confirm(`Effacer le profil de ${b.nom_complet} ?`)) c.agir(x, async () => { const r = await c.serveur.supprimer("brocanteurs", b.id); c.noter(r); c.aller("brocanteurs"); }, "Profil effacé."); }, "lien")),
    ];
  }
  return {
    afficher(id) { doubles = new Set(doublons(c).flatMap((p) => [p.a.id, p.b.id])); liste.afficher([...c.donnees.brocanteurs], id); },
    montrer: liste.montrer,
  };
}
