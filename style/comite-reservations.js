// Page comite.html : les réservations. Le comité choisit lui-même les places ; la page montre leur état et le prix.
import { $, bouton, choisirJour, el, euros, fenetre, jour, jourAn, dans, lien, metres, nommerStatuts, pluriel, rue, titreCircuit, aujourdhui } from "./comite-outils.js";
import { chemin, enCash, maintenant, personne, personnesDe, resteDe } from "./comite-etapes.js";
import { contact, souhaitDe } from "./comite-demandes.js";
import { autresActions, chiffre, fiche, infos, journal, notes } from "./comite-fiche.js";
import { conseilPlace, etatDe, jourAValider, joursPris, nouveauPrix, refusPlace, totaux } from "./regles.js";
import { communication } from "./paiement.js";
import { couleurDe } from "./comite-place.js";
import { CIRCUITS, choix } from "./tableaux.js";

const STATUTS = nommerStatuts(choix("reservations", "statut")), DUREES = choix("reservations", "duree");
const aPlacer = (r) => ["a_placer", "proposee"].includes(r.statut);
/** Noter un paiement reçu sur le compte ou en espèces. */
export const noterPaiement = (c, r, mode = r.mode_paiement || "virement") => fenetre({ pret: true,
  titre: mode === "cash" ? "Payé en cash" : "Paiement reçu", classe: "etroite", oui: "Enregistrer le paiement",
  contenu: [el("p", {}, `${c.trouver("brocanteurs", r.brocanteur[0])?.nom_complet ?? ""}, communication ${communication(r)}, ${euros(r.prix)}.`)],
  champs: [{ nom: "mode_paiement", titre: "Comment la personne a payé", type: "select", options: choix("reservations", "mode_paiement"), valeur: mode }, { nom: "montant_paye", titre: "Montant reçu au total, en euros", type: "number", valeur: r.montant_paye || r.prix, min: 0.01, max: 99999, required: true }, { nom: "paye_le", titre: "Date", type: "date", valeur: r.paye_le ?? aujourdhui(), required: true }],
  envoyer: (v, b) => c.agir(b, () => c.serveur.modifier("reservations", r.id, v), v.montant_paye < r.prix ? "Paiement partiel noté." : r.statut !== "payee" && c.trouver("brocanteurs", r.brocanteur[0])?.email ? "Paiement complet. La confirmation part par e-mail." : "Paiement complet."),
});

export function ouvrirReservations(c) {
  const brocanteurDe = (r) => c.trouver("brocanteurs", r.brocanteur[0]);
  const demandeDe = (r) => c.trouver("demandes", r.demande[0]);
  const nomDe = (r) => brocanteurDe(r)?.nom_complet ?? "Sans profil";
  const numerosDe = (r) => c.placesDe(r).map((p) => p.numero).join(", ");
  // Les places cochées avant d'enregistrer.
  let choixPlaces = { reservation: null, ids: [], duree: "deux_jours", circuit: "" };

  const exporter = (lignes, b) => c.exporter(b, [["Référence", 34, (r) => r.numero], ["Communication", 22, communication], ["Édition", 9, (r) => r.edition], ["Statut", 13, (r) => STATUTS[r.statut]], ["Brocanteur", 26, nomDe], ["E-mail", 28, (r) => brocanteurDe(r)?.email], ["Téléphone", 17, (r) => brocanteurDe(r)?.telephone],
      ["Places", 26, numerosDe], ["Jours", 20, (r) => DUREES[r.duree]], ["Longueur (m)", 13, (r) => r.longueur], ["Surface (m²)", 13, (r) => r.surface], ["Prix (€)", 12, (r) => r.prix, "0.00"], ["Payé (€)", 12, (r) => r.montant_paye, "0.00"],
      ["Payé le", 12, (r) => r.paye_le && new Date(r.paye_le), "dd/mm/yyyy"], ["Payé par", 16, (r) => choix("reservations", "mode_paiement")[r.mode_paiement]], ["Commentaires", 40, (r) => r.commentaires]], lignes, "reservations", "Réservations");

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
    // Une place donnée depuis le plan arrive déjà choisie. « remplace » : celle qu'elle quitte.
    const pour = c.placePour;
    if (pour && (pour.reservation === r.id || r.demande.includes(pour.demande))) {
      const place = c.trouver("emplacements", pour.place);
      if (place) Object.assign(choixPlaces, { ids: [...new Set([...choixPlaces.ids.filter((n) => n !== pour.remplace), place.id])], circuit: place.circuit });
      c.placePour = null;
    }
    const e = choixPlaces, prises = c.prises(r.id), d = demandeDe(r);
    const choisies = e.ids.map((id) => c.trouver("emplacements", id)).filter(Boolean);
    const refus = choisies.map((p) => refusPlace(r.emplacements.includes(p.id) ? { ...p, statut: "disponible" } : p, e.duree, prises)).filter(Boolean);
    const conseils = [...new Set(choisies.map((p) => conseilPlace(p, e.duree)).filter(Boolean))];
    const total = totaux(choisies, e.duree, brocanteurDe(r)?.reduction);
    const basculer = (p) => { e.ids = e.ids.includes(p.id) ? e.ids.filter((x) => x !== p.id) : [...e.ids, p.id]; c.afficher(); };
    const vus = joursPris(e.duree), ceJour = vus.includes(e.jour) ? e.jour : vus[0];
    /** Pourquoi la place est prise, vu du plan affiché : elle peut être libre ce jour-là et prise l'autre. */
    const dire = (p, sur) => { const ici = etatDe(p, prises, sur); return ici.etat !== "libre" ? ici.titre : vus.length > 1 ? `Prise le ${vus.find((j) => !sur.includes(j))}` : "2 jours seulement"; };
    const teinte = (p) => { const t = couleurDe(etatDe(p, prises, vus).etat); return t === "libre" ? "ferme" : t; };
    const aValider = jourAValider(choisies, e.duree);
    const pastille = (p, sur = vus) => {
      const refuse = refusPlace(p, e.duree, prises), pris = e.ids.includes(p.id);
      return el("button", { type: "button", className: `comite-place${pris ? " choisie" : refuse ? ` prise ton-${teinte(p)}` : ""}`, disabled: Boolean(refuse) && !pris, title: refuse || `${metres(p.longueur)} m sur ${metres(p.profondeur)} m${p.remarques ? `. ${p.remarques}` : ""}`, "aria-pressed": String(pris), onclick: () => basculer(p) },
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
      if (inconnues.length) $("[data-tiroir] .fiche-suite .erreur").textContent = `Aucune place ne porte ce numéro : ${inconnues.join(", ")}.`;
    };
    saisie.addEventListener("keydown", (x) => { if (x.key === "Enter") { x.preventDefault(); ajouter(); } });
    const duree = el("select", { onchange: (x) => { e.duree = x.target.value; e.valide = false; c.afficher(); } }, Object.entries(DUREES).map(([v, t]) => new Option(t, v, false, v === e.duree)));
    const circuit = el("select", { onchange: (x) => { e.circuit = x.target.value; c.afficher(); } }, [["", "Choisir un circuit…"], ...Object.entries(CIRCUITS)].map(([v, t]) => new Option(t, v, false, v === e.circuit)));
    const duCircuit = c.donnees.emplacements.filter((p) => p.circuit === e.circuit);
    const libres = duCircuit.filter((p) => !refusPlace(p, e.duree, prises)).length;
    const change = e.duree !== r.duree || e.ids.join() !== r.emplacements.join();
    return maintenant(aPlacer(r) ? 1 : 0, aPlacer(r) ? "Choisir sa place" : "Changer sa place",
      d && el("p", {}, `${souhaitDe(d)}.`),
      citees.length > 0 && el("div", {}, el("p", { className: "aide" }, "Places précédentes"), el("div", { className: "comite-places-liste" }, citees.map((p) => pastille(p)))),
      el("div", { className: "comite-saisie" }, el("label", {}, "Numéros", saisie), bouton("Ajouter", ajouter, "clair"), el("label", {}, "Jours", duree)),
      el("div", { className: "comite-saisie" }, el("label", {}, "La rue", circuit), duCircuit.length > 0 && el("p", { className: "aide" }, `${libres} places libres ${vus.length > 1 ? "les deux jours" : `le ${ceJour}`} sur ${duCircuit.length}. Cliquez pour choisir.`)),
      duCircuit.length > 0 && choisirJour(vus, ceJour, (j) => { e.jour = j; c.afficher(); }),
      duCircuit.length > 0 && el("p", { className: "legende" }, [["libre", "Libre"], ["reserve", "Réservée"], ["paye", "Payée"], ["ferme", "Pas possible"], ["choisie", "Choisie"]].map(([t, titre]) => el("span", { className: `ton-${t}` }, titre))),
      duCircuit.length > 0 && el("div", { className: "haute" }, rue(`${titreCircuit(e.circuit)}, ${ceJour}`, duCircuit, (p) => pastille(p, [ceJour]), c.positions.dessin(e.circuit))),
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
  const enChoix = (r) => aPlacer(r) || modifie === r.id;
  function suite(r) {
    const email = brocanteurDe(r)?.email;
    const boite = (etape, titre, texte, ...boutons) => maintenant(etape, titre, texte && el("p", {}, texte), el("p", { className: "erreur", role: "alert" }), el("p", { className: "boutons" }, boutons));
    const autres = personnesDe(c).filter((p) => p.etape === 1).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (r.statut === "confirmee") return boite(2, "Rien à faire pour l'instant", "Sa place est choisie, mais cette personne ne le sait pas encore. Quand tout est décidé, la page Paiements envoie à tout le monde sa place et son paiement en une fois.",
      autres[0] && el("a", { className: "bouton petit", href: `#${autres[0].fiche}` }, `Placer la personne suivante (${pluriel(autres.length, "reste", "restent")})`), el("a", { className: "bouton petit clair", href: "#paiements" }, "Aller à la page Paiements"), bouton("Noter un paiement déjà reçu", () => noterPaiement(c, r), "lien"), bouton("Payé en cash", () => noterPaiement(c, r, "cash"), "lien"), email && r.prix > 0 && bouton("Envoyer la place et le paiement maintenant", () => ecrire(r, "paiement"), "lien"));
    if (r.statut === "a_payer") return boite(3, `À payer : ${euros(resteDe(r))}`, `Paiement demandé le ${jour(r.paiement_demande_le)}${r.reponse_avant ? `, attendu avant le ${jour(r.reponse_avant)}` : ""}.${r.montant_paye ? ` Déjà reçu : ${euros(r.montant_paye)}.` : ""}`,
      bouton("Valider le paiement", () => noterPaiement(c, r)), bouton("Payé en cash", () => noterPaiement(c, r, r.montant_paye > 0 ? undefined : "cash"), "clair"), email && bouton("Envoyer un rappel", () => ecrire(r, "rappel"), "clair"));
    if (r.statut === "payee") return boite(4, "Tout est payé", `${euros(r.montant_paye)} reçus${enCash(r)}${r.paye_le ? ` le ${jourAn(r.paye_le)}` : ""}.`, email && bouton("Renvoyer la confirmation par e-mail", () => ecrire(r, "paiement_recu"), "clair"), bouton("Corriger le paiement", () => noterPaiement(c, r), "lien"));
    return boite(0, "Réservation annulée", "Les places sont libres.", bouton("Reprendre cette réservation", (b) => c.agir(b, () => c.serveur.modifier("reservations", r.id, { emplacements: [], statut: "a_placer" }), "Réservation reprise. Choisissez une place."), "clair"));
  }
  function rendre(r) {
    const b = brocanteurDe(r), d = demandeDe(r), places = c.placesDe(r), changement = nouveauPrix(r, places, b?.reduction);
    if (c.placePour?.reservation === r.id && !aPlacer(r) && r.statut !== "annulee") { modifie = r.id; choixPlaces = { reservation: null }; } // déplacée sur le plan
    if (choixPlaces.reservation !== r.id && modifie !== r.id) modifie = null;
    const p = personne(c, d, r), passe = (b ? c.reservationsDe(b) : []).filter((x) => x.id !== r.id);
    return fiche({
      personne: p, sous: `${r.numero}. Édition ${r.edition}.`, avancement: r.statut !== "annulee" && chemin(c, p),
      large: [
        enChoix(r) && choisirPlaces(r),
        changement != null && el("p", { className: "avis" }, `Le tableau Emplacements donne maintenant ${euros(changement)}, et cette réservation est notée ${r.prix == null ? "sans prix" : `à ${euros(r.prix)}`}. `, bouton("Prendre le prix du tableau", (x) => c.agir(x, () => c.serveur.modifier("reservations", r.id, { prix: changement }), "Prix mis à jour."), "lien"))],
      actions: [!enChoix(r) && suite(r), autresActions(
        !enChoix(r) && r.statut !== "annulee" && bouton("Changer l'emplacement", () => { modifie = r.id; choixPlaces = { reservation: null }; c.afficher(); $("[data-tiroir]").scrollTop = 0; }, "clair"),
        bouton("Changer le prix", () => fenetre({ titre: "Changer le prix", classe: "etroite", champs: [{ nom: "prix", titre: "Prix, en euros", type: "number", valeur: r.prix, min: 0, max: 99999, aide: "Il est recalculé si vous changez les places ou les jours." }],
          envoyer: (v, x) => v.prix === r.prix || c.agir(x, () => c.serveur.modifier("reservations", r.id, { prix: v.prix }), "Prix changé.") }), "clair"),
        bouton("Imprimer la fiche", () => print(), "clair"),
        r.statut !== "annulee" && bouton("Annuler la réservation", (x) => { if (confirm(`Annuler la réservation de ${nomDe(r)} ? Ses places redeviennent libres. Aucun e-mail ne part.`)) c.agir(x, () => c.serveur.modifier("reservations", r.id, { statut: "annulee" }), "Réservation annulée."); }, "lien"),
        !(r.montant_paye > 0) && (aPlacer(r) || r.statut === "annulee") && bouton("Effacer la réservation", (x) => { if (confirm("Effacer cette réservation ? La demande revient dans « À valider ».")) c.agir(x, async () => { const rep = await c.serveur.supprimer("reservations", r.id); c.noter(rep); c.aller("suivi"); }, "Réservation effacée."); }, "lien"))],
      infos: [
        infos("Son stand", [["Places", places.length > 0 && chiffre(places.map((x, i) => [i ? ", " : "", lien(x.numero, `#emplacements/${x.id}`)]))], ["Jours", DUREES[r.duree]], ["Taille", chiffre(r.longueur ? `${metres(r.longueur)} m, ${metres(r.surface)} m²` : d?.longueur && `${metres(d.longueur)} m demandés`)], ["Prix", r.prix != null ? chiffre(euros(r.prix)) : places.length ? "À fixer" : ""], ["Payé", r.montant_paye > 0 && [chiffre(euros(r.montant_paye)), enCash(r)]], ["Communication", chiffre(communication(r))],
          ["Marchandises", d?.marchandises], ["Ses remarques", d?.remarques], ["Note sur la demande", d?.note]]),
        b && infos("Exposant", [["Profil", lien(b.nom_complet, `#brocanteurs/${b.id}`)], ...contact(b), ["Société", b.societe]]),
        d && el("p", {}, lien("Voir sa demande", `#demandes/${d.id}`)),
        passe.length > 0 && el("section", {}, el("h3", {}, "Ses autres réservations"), el("ul", { className: "comite-documents" }, passe.map((x) => el("li", {}, lien(`${x.edition} : ${c.placesDe(x).map((y) => y.numero).join(", ") || "sans place"}`, `#reservations/${x.id}`), el("small", {}, [STATUTS[x.statut], x.prix != null && euros(x.prix)].filter(Boolean).join(", "))))))],
      fil: [notes(c, "reservations", r, "commentaires"), journal(c, p)],
    });
  }
  return { rendre, exporter, demanderPaiement: (r) => ecrire(r, "paiement") };
}
