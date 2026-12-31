// Page comite.html : les réservations. Le comité choisit lui-même les places ; la page montre leur état et le prix.
import { $, bouton, choisirJour, definitions, el, euros, fenetre, jour, jourAn, dans, lien, metres, nommerStatuts, ouvrirListe, rue, titreCircuit, aujourdhui, tableau, ligne } from "./comite-outils.js";
import { souhaitDe } from "./comite-demandes.js";
import { conseilPlace, etatDe, jourAValider, joursPris, refusPlace, totaux } from "./regles.js";
import { communication } from "./paiement.js";
import { CIRCUITS, choix } from "./tableaux.js";

const STATUTS = nommerStatuts(choix("reservations", "statut")), DUREES = choix("reservations", "duree");
const aPlacer = (r) => ["a_placer", "proposee"].includes(r.statut);
const ETAPES = [["Place attribuée", ["confirmee", "a_payer", "payee"]], ["Paiement demandé", ["a_payer", "payee"]], ["Payée", ["payee"]]];

export const resteDe = (r) => Math.round(((r.prix ?? 0) - (r.montant_paye || 0)) * 100) / 100;

/** Noter un paiement reçu sur le compte ou en espèces. */
export const noterPaiement = (c, r) => fenetre({
  titre: "Paiement reçu", classe: "etroite", oui: "Enregistrer le paiement",
  contenu: [el("p", {}, `${c.trouver("brocanteurs", r.brocanteur[0])?.nom_complet ?? ""}, communication ${communication(r)}, ${euros(r.prix)}.`)],
  champs: [{ nom: "montant_paye", titre: "Montant reçu au total, en euros", type: "number", valeur: r.montant_paye || r.prix, min: 0.01, max: 99999, required: true }, { nom: "paye_le", titre: "Date", type: "date", valeur: r.paye_le ?? aujourdhui(), required: true }],
  envoyer: (v, b) => c.agir(b, () => c.serveur.modifier("reservations", r.id, v), v.montant_paye < r.prix ? "Paiement partiel noté." : r.statut !== "payee" && c.trouver("brocanteurs", r.brocanteur[0])?.email ? "Paiement complet. La confirmation part par e-mail." : "Paiement complet."),
});

export function ouvrirReservations(c, page) {
  const brocanteurDe = (r) => c.trouver("brocanteurs", r.brocanteur[0]);
  const demandeDe = (r) => c.trouver("demandes", r.demande[0]);
  const nomDe = (r) => brocanteurDe(r)?.nom_complet ?? "Sans profil";
  const numerosDe = (r) => c.placesDe(r).map((p) => p.numero).join(", ");
  // Les places cochées avant d'enregistrer.
  let choixPlaces = { reservation: null, ids: [], duree: "deux_jours", circuit: "" };

  const liste = ouvrirListe({
    page, vue: "reservations", titre: "Réservations",
    onglets: () => [{ cle: "a_placer", titre: "À placer", garder: aPlacer }, { cle: "confirmee", titre: "Attribuées", garder: (r) => r.statut === "confirmee" },
      { cle: "a_payer", titre: "À payer", garder: (r) => r.statut === "a_payer" }, { cle: "payee", titre: "Payées", garder: (r) => r.statut === "payee" }, { cle: "", titre: "Toutes" }],
    filtres: [{ cle: "circuit", titre: "Circuit", choix: CIRCUITS, garder: (r, v) => c.placesDe(r).some((p) => p.circuit === v) }, { cle: "duree", titre: "Jours", choix: DUREES, garder: (r, v) => r.duree === v }],
    texte: (r) => [r.numero, communication(r), communication(r).replace(/\D/g, ""), nomDe(r), brocanteurDe(r)?.email, brocanteurDe(r)?.localite, numerosDe(r), r.commentaires].join(" "),
    trier: (a, b) => String(a.creee_le).localeCompare(String(b.creee_le)),
    ligne: (r) => ({ titre: nomDe(r), detail: numerosDe(r) || "Place à choisir", repere: STATUTS[r.statut] }),
    vide: () => "Aucune réservation ici.",
    exporter: (lignes, b) => c.exporter(b, [["Référence", 34, (r) => r.numero], ["Communication", 22, communication], ["Édition", 9, (r) => r.edition], ["Statut", 13, (r) => STATUTS[r.statut]], ["Brocanteur", 26, nomDe], ["E-mail", 28, (r) => brocanteurDe(r)?.email], ["Téléphone", 17, (r) => brocanteurDe(r)?.telephone],
      ["Places", 26, numerosDe], ["Jours", 20, (r) => DUREES[r.duree]], ["Longueur (m)", 13, (r) => r.longueur], ["Surface (m²)", 13, (r) => r.surface], ["Prix (€)", 12, (r) => r.prix, "0.00"], ["Payé (€)", 12, (r) => r.montant_paye, "0.00"],
      ["Payé le", 12, (r) => r.paye_le && new Date(r.paye_le), "dd/mm/yyyy"], ["Commentaires", 40, (r) => r.commentaires]], lignes, "reservations", "Réservations"),
    rendre,
  });

  // ---------- Choisir les places ----------
  /** « A003, a5 ; B12 » → les places écrites, et ce qui n'existe pas. */
  function lirePlaces(texte) {
    const cle = (n) => String(n).toUpperCase().replace(/[\s-]/g, "").replace(/^([A-Z]*)0*/, "$1");
    const par = new Map(c.donnees.emplacements.map((p) => [cle(p.numero), p]));
    // « A 3 » et « A3 » sont la même place.
    const mots = texte.replace(/\b([a-z])\s+(?=\d)/gi, "$1").split(/[,;/+]|\s+et\s+|\s+/i).map((m) => m.trim()).filter(Boolean);
    return { places: mots.map((m) => par.get(cle(m))).filter(Boolean), inconnues: mots.filter((m) => !par.has(cle(m))) };
  }
  /** Le circuit à montrer d'abord : celui des places citées dans la demande, ou celui qu'elle demande. */
  const circuitVoulu = (r) => { const d = demandeDe(r); return lirePlaces(d?.places_precedentes ?? "").places[0]?.circuit ?? (Object.keys(CIRCUITS).includes(d?.circuit) ? d.circuit : ""); };
  function choisirPlaces(r) {
    if (choixPlaces.reservation !== r.id) choixPlaces = { reservation: r.id, ids: [...r.emplacements], duree: r.duree, circuit: c.placesDe(r)[0]?.circuit ?? circuitVoulu(r) };
    const e = choixPlaces, prises = c.prises(r.id), d = demandeDe(r);
    const choisies = e.ids.map((id) => c.trouver("emplacements", id)).filter(Boolean);
    const refus = choisies.map((p) => refusPlace(r.emplacements.includes(p.id) ? { ...p, statut: "disponible" } : p, e.duree, prises)).filter(Boolean);
    const conseils = [...new Set(choisies.map((p) => conseilPlace(p, e.duree)).filter(Boolean))];
    const total = totaux(choisies, e.duree, c.reglages.prix, brocanteurDe(r)?.reduction);
    const basculer = (p) => { e.ids = e.ids.includes(p.id) ? e.ids.filter((x) => x !== p.id) : [...e.ids, p.id]; c.afficher(); };
    const vus = joursPris(e.duree), ceJour = vus.includes(e.jour) ? e.jour : vus[0];
    /** Pourquoi la place est prise, vu du plan affiché : elle peut être libre ce jour-là et prise l'autre. */
    const dire = (p, sur) => { const ici = etatDe(p, prises, sur); return ici.etat !== "libre" ? ici.titre : vus.length > 1 ? `Prise le ${vus.find((j) => !sur.includes(j))}` : "2 jours seulement"; };
    const aValider = jourAValider(choisies, e.duree);
    const pastille = (p, sur = vus) => {
      const refuse = refusPlace(p, e.duree, prises), pris = e.ids.includes(p.id);
      return el("button", { type: "button", className: `comite-place${pris ? " choisie" : refuse ? " prise" : ""}`, disabled: Boolean(refuse) && !pris, title: refuse || `${metres(p.longueur)} m sur ${metres(p.profondeur)} m${p.remarques ? `. ${p.remarques}` : ""}`, "aria-pressed": String(pris), onclick: () => basculer(p) },
        p.numero, el("small", {}, refuse && !pris ? dire(p, sur) : `${metres(p.longueur)} × ${metres(p.profondeur)}`));
    };
    // Les places que l'exposant a citées, et celles de sa dernière réservation.
    const avant = c.reservationsDe(brocanteurDe(r) ?? { id: 0 }).find((x) => x.edition < r.edition && x.statut !== "annulee");
    const citees = [...new Map([...lirePlaces(d?.places_precedentes ?? "").places, ...(avant ? c.placesDe(avant) : [])].map((p) => [p.id, p])).values()];
    const saisie = el("input", { type: "text", placeholder: "Par exemple : A003, A005", "aria-label": "Numéros des places", autocomplete: "off" });
    const ajouter = () => {
      const { places, inconnues } = lirePlaces(saisie.value);
      if (!places.length && !inconnues.length) return;
      e.ids = [...new Set([...e.ids, ...places.map((p) => p.id)])];
      c.afficher();
      if (inconnues.length) $(".fiche-suite .erreur", page).textContent = `Aucune place ne porte ce numéro : ${inconnues.join(", ")}.`;
    };
    saisie.addEventListener("keydown", (x) => { if (x.key === "Enter") { x.preventDefault(); ajouter(); } });
    const duree = el("select", { onchange: (x) => { e.duree = x.target.value; e.valide = false; c.afficher(); } }, Object.entries(DUREES).map(([v, t]) => new Option(t, v, false, v === e.duree)));
    const circuit = el("select", { onchange: (x) => { e.circuit = x.target.value; c.afficher(); } }, [["", "Choisir un circuit…"], ...Object.entries(CIRCUITS)].map(([v, t]) => new Option(t, v, false, v === e.circuit)));
    const duCircuit = c.donnees.emplacements.filter((p) => p.circuit === e.circuit);
    const libres = duCircuit.filter((p) => !refusPlace(p, e.duree, prises)).length;
    const change = e.duree !== r.duree || e.ids.join() !== r.emplacements.join();
    return el("div", { className: "fiche-suite" },
      el("h3", {}, aPlacer(r) ? "Choisir les places" : "Changer les places"),
      d && el("p", {}, `${souhaitDe(d)}.`),
      citees.length > 0 && el("div", {}, el("p", { className: "aide" }, "Places précédentes"), el("div", { className: "comite-places-liste" }, citees.map((p) => pastille(p)))),
      el("div", { className: "comite-saisie" }, el("label", {}, "Numéros", saisie), bouton("Ajouter", ajouter, "clair"), el("label", {}, "Jours", duree)),
      el("div", { className: "comite-saisie" }, el("label", {}, "La rue", circuit), duCircuit.length > 0 && el("p", { className: "aide" }, `${libres} places libres ${vus.length > 1 ? "les deux jours" : `le ${ceJour}`} sur ${duCircuit.length}. Cliquez pour choisir.`)),
      duCircuit.length > 0 && choisirJour(vus, ceJour, (j) => { e.jour = j; c.afficher(); }),
      duCircuit.length > 0 && el("div", { className: "haute" }, rue(`${titreCircuit(e.circuit)}, ${ceJour}`, duCircuit, (p) => pastille(p, [ceJour]))),
      choisies.length > 0 && el("div", {}, el("p", { className: "aide" }, "Choisies"), el("div", { className: "comite-places-liste" }, choisies.map((p) => pastille(p))),
        el("p", { className: "comite-chiffre" }, el("strong", {}, total.prix == null ? "Prix à fixer" : euros(total.prix)), el("span", {}, `${metres(total.longueur)} m, ${metres(total.surface)} m²${brocanteurDe(r)?.reduction ? `, réduction de ${metres(brocanteurDe(r).reduction)} %` : ""}`))),
      refus.map((t) => el("p", { className: "comite-souci" }, `${t}.`)), conseils.map((t) => el("p", { className: "comite-conseil" }, `${t}.`)),
      aValider && el("label", { className: "comite-valider" }, el("input", { type: "checkbox", checked: Boolean(e.valide), onchange: (x) => { e.valide = x.target.checked; c.afficher(); } }), el("span", {}, "Le comité accepte un seul jour hors du circuit J")),
      el("p", { className: "erreur", role: "alert" }),
      aPlacer(r) && el("p", { className: "aide" }, "L'exposant n'est pas prévenu. Il recevra sa place avec la demande de paiement, quand vous le déciderez."),
      el("p", { className: "boutons" },
        aPlacer(r) ? el("button", { type: "button", className: "bouton petit", disabled: !choisies.length || refus.length > 0 || (aValider && !e.valide), onclick: (x) => garder(r, x.currentTarget, { statut: "confirmee" }, "Places attribuées. Aucun e-mail n'est parti.") }, "Attribuer ces places")
          : [bouton("Enregistrer", (b) => garder(r, b, {}, "Places changées."), change ? "" : "clair"), bouton("Annuler", () => { choixPlaces = { reservation: null }; modifie = null; c.afficher(); }, "clair")]));
  }
  let modifie = null; // la réservation dont on change les places
  const garder = (r, b, plus, message) => c.agir(b, async () => {
    const reponse = await c.serveur.modifier("reservations", r.id, { emplacements: choixPlaces.ids, duree: choixPlaces.duree, jour_valide: Boolean(choixPlaces.valide), ...plus });
    choixPlaces = { reservation: null }; modifie = null;
    return reponse;
  }, message);

  // ---------- Les e-mails ----------
  const COURRIERS = {
    paiement: { titre: "Envoyer la place et le paiement", message: "La place et la demande de paiement partent par e-mail.", delai: 21, aide: "À payer avant le" },
    rappel: { titre: "Envoyer un rappel", message: "Rappel envoyé.", delai: 7, aide: "À payer avant le" },
    paiement_recu: { titre: "Renvoyer la confirmation du paiement", message: "E-mail envoyé." },
  };
  function ecrire(r, genre) {
    const { titre, message, delai, aide } = COURRIERS[genre];
    c.courrier({
      titre, message, champs: delai ? [{ nom: "date", titre: aide, type: "date", valeur: dans(delai), min: aujourdhui(), required: true }] : [],
      preparer: (v) => c.serveur.faire("reservations", r.id, "courrier", { genre, date: v.date, apercu: true }), envoyer: (v) => c.serveur.faire("reservations", r.id, "courrier", { genre, date: v.date }),
    });
  }

  // ---------- La fiche ----------
  function suite(r) {
    if (aPlacer(r) || modifie === r.id) return choisirPlaces(r);
    const email = brocanteurDe(r)?.email;
    const boite = (titre, texte, ...boutons) => el("div", { className: "fiche-suite" }, el("h3", {}, titre), texte && el("p", {}, texte), el("p", { className: "erreur", role: "alert" }), el("p", { className: "boutons" }, boutons));
    if (r.statut === "confirmee") return boite("Place attribuée", "L'exposant n'est pas prévenu. Quand tout est décidé, la page Paiements envoie à chacun sa place et la demande de paiement.",
      el("a", { className: "bouton petit clair", href: "#paiements" }, "Voir les paiements"), bouton("Noter un paiement déjà reçu", () => noterPaiement(c, r), "lien"), email && r.prix > 0 && bouton("Envoyer la place et le paiement maintenant", () => ecrire(r, "paiement"), "lien"));
    if (r.statut === "a_payer") return boite(`À payer : ${euros(resteDe(r))}`, `Paiement demandé le ${jour(r.paiement_demande_le)}${r.reponse_avant ? `, attendu avant le ${jour(r.reponse_avant)}` : ""}.${r.montant_paye ? ` Déjà reçu : ${euros(r.montant_paye)}.` : ""}`,
      bouton("Noter le paiement", () => noterPaiement(c, r)), email && bouton("Envoyer un rappel", () => ecrire(r, "rappel"), "clair"));
    if (r.statut === "payee") return boite("Payée", `${euros(r.montant_paye)} reçus${r.paye_le ? ` le ${jourAn(r.paye_le)}` : ""}.`, email && bouton("Renvoyer la confirmation par e-mail", () => ecrire(r, "paiement_recu"), "clair"), bouton("Corriger le paiement", () => noterPaiement(c, r), "lien"));
    return boite("Annulée", "Les places sont libres.", bouton("Reprendre cette réservation", (b) => c.agir(b, () => c.serveur.modifier("reservations", r.id, { emplacements: [], statut: "a_placer" }), "Réservation reprise. Choisissez une place."), "clair"));
  }
  function rendre(r) {
    const b = brocanteurDe(r), d = demandeDe(r), places = c.placesDe(r);
    if (choixPlaces.reservation !== r.id && modifie !== r.id) modifie = null;
    return [
      el("header", {}, el("h2", {}, nomDe(r)), el("p", { className: "comite-reference" }, `Référence : ${r.numero}`), el("p", {}, `Édition ${r.edition}. ${STATUTS[r.statut]}.`)),
      r.statut !== "annulee" && el("ol", { className: "comite-chemin", "aria-label": "Avancement" }, ETAPES.map(([t, faits], i) => {
        const fait = faits.includes(r.statut), ici = !fait && (i === 0 || ETAPES[i - 1][1].includes(r.statut));
        return el("li", { className: fait ? "fait" : ici ? "ici" : "" }, el("span", {}, fait ? "✓" : String(i + 1)), el("div", {}, el("strong", {}, t)));
      })),
      suite(r),
      places.length > 0 && !aPlacer(r) && tableau(["Place", "Circuit", "Taille"], places.map((p) => ligne(lien(p.numero, `#emplacements/${p.id}`), p.circuit, `${metres(p.longueur)} m sur ${metres(p.profondeur)} m`))),
      definitions([["Brocanteur", b && lien(b.nom_complet, `#brocanteurs/${b.id}`)], ["E-mail", b?.email && lien(b.email, `mailto:${encodeURIComponent(b.email)}`)], ["Téléphone", b?.telephone && lien(b.telephone, `tel:${b.telephone.replace(/[^\d+]/g, "")}`)], ["Demande", d && lien(d.numero, `#demandes/${d.id}`)], ["Marchandises", d?.marchandises], ["Remarques de l'exposant", d?.remarques],
        ["Jours", DUREES[r.duree]], ["Longueur et surface", r.longueur ? `${metres(r.longueur)} m, ${metres(r.surface)} m²` : ""], ["Prix", r.prix != null ? euros(r.prix) : places.length ? "À fixer" : ""], ["Communication du paiement", communication(r)], ["Attribuée le", jourAn(r.confirmee_le)], ["Paiement demandé le", jourAn(r.paiement_demande_le)], ["Commentaires", r.commentaires]]),
      el("p", { className: "boutons fiche-autres" },
        !aPlacer(r) && r.statut !== "annulee" && modifie !== r.id && bouton("Changer les places", () => { modifie = r.id; choixPlaces = { reservation: null }; c.afficher(); }, "lien"),
        bouton("Prix et commentaires", () => fenetre({ titre: "Prix et commentaires", classe: "etroite", champs: [{ nom: "prix", titre: "Prix, en euros", type: "number", valeur: r.prix, min: 0, max: 99999, aide: "Il est recalculé si vous changez les places ou les jours." }, { nom: "commentaires", titre: "Commentaires, invisibles pour l'exposant", type: "textarea", valeur: r.commentaires, maxLength: 2000 }],
          envoyer: (v, x) => c.agir(x, () => c.serveur.modifier("reservations", r.id, { ...(v.prix !== r.prix && { prix: v.prix }), commentaires: v.commentaires }), "Réservation modifiée.") }), "lien"),
        bouton("Imprimer", () => print(), "lien"),
        r.statut !== "annulee" && bouton("Annuler la réservation", (x) => { if (confirm(`Annuler la réservation de ${nomDe(r)} ? Ses places redeviennent libres. Aucun e-mail ne part.`)) c.agir(x, () => c.serveur.modifier("reservations", r.id, { statut: "annulee" }), "Réservation annulée."); }, "lien"),
        !(r.montant_paye > 0) && (aPlacer(r) || r.statut === "annulee") && bouton("Effacer", (x) => { if (confirm("Effacer cette réservation ? La demande revient dans « À traiter ».")) c.agir(x, async () => { const rep = await c.serveur.supprimer("reservations", r.id); c.noter(rep); c.aller("reservations"); }, "Réservation effacée."); }, "lien")),
      c.historique(r.numero),
    ];
  }
  return { afficher: (id) => liste.afficher(c.donnees.reservations.filter((r) => r.edition === c.edition || r.id === id), id), montrer: liste.montrer };
}
