// Page comite.html : la liste des demandes de stand, leur suivi et l'export Excel.
import { lireInvitation, ouvrirServeur } from "./reservations-serveur.js";
import { ouvrirExemples } from "./reservations-exemples.js";
import { communication, euros as enEuros, lienPaiement, montantValable } from "./paiement.js";
import { emplacementsExemples } from "./emplacements-exemples.js";
import { recommanderEmplacements } from "./suggestions-emplacements.js";

const $ = (s, ou = document) => ou.querySelector(s);
const { reservations: r, prix, pdf, paiement, edition } = JSON.parse($("#reglages").textContent);
const serveur = r.serveur ? ouvrirServeur(r.serveur) : ouvrirExemples(edition);
const connexion = $(".connexion");
const nouveau = $(".nouveau-mot-de-passe");
const liste = $(".tableau-demandes");
const erreur = $(".comite-erreur");
const fiche = $(".fiche-demande");
const suivi = $("form", fiche);
const SESSION = "comite-jeton";
let demandes = [];
let emplacements = emplacementsExemples;
let ouverte = null;
let demandeChoisie = "";
let emplacementsSelectionnes = new Set();

// ---------- Calculs ----------
const typePlace = (place) => String(place?.type || "Circuit").toLowerCase() === "chapiteau" ? "Chapiteau" : "Circuit";
const placesDeDemande = (d) => emplacementsDe(d).map((code) => emplacements.find((p) => String(p.code).toUpperCase() === code)).filter(Boolean);
const tarifCircuit = (d) => Number(prix[d.jours === "deux_jours" ? "deux_jours" : "un_jour"]);
const estimer = (d, places = []) => {
  const attribuees = Array.isArray(places) ? places : [places].filter(Boolean);
  const types = [...new Set(attribuees.map(typePlace))];
  if (types.length > 1) return null;
  const type = types[0] || "Circuit";
  const facade = Number(d.facade), profondeur = Number(d.profondeur);
  if (!(facade > 0) || !Number.isFinite(facade)) return null;
  let tarif, base;
  if (type === "Chapiteau") {
    tarif = d.jours === "deux_jours" ? Number(prix.chapiteau_deux_jours)
      : d.jours === "samedi" ? Number(prix.chapiteau_un_jour) : NaN;
    base = facade; // Les tarifs chapiteau sont facturés par mètre de table.
  } else {
    tarif = tarifCircuit(d);
    base = facade * profondeur;
  }
  if (!(tarif > 0) || !(base > 0) || !Number.isFinite(base * tarif)) return null;
  return Math.round((base * tarif + Number.EPSILON) * 100) / 100;
};
const detailTarif = (d, places = []) => {
  const attribuees = places.length ? places : placesDeDemande(d);
  const types = [...new Set(attribuees.map(typePlace))];
  if (types.length > 1) return "Tarif impossible à calculer : les emplacements mélangent circuit et chapiteau.";
  const type = types[0] || "Circuit";
  const total = estimer(d, attribuees);
  if (type === "Chapiteau") {
    if (d.jours === "dimanche") return "Chapiteau le dimanche : aucun tarif d’un jour n’est indiqué dans les règles. Montant à arbitrer.";
    const tarif = d.jours === "deux_jours" ? Number(prix.chapiteau_deux_jours) : Number(prix.chapiteau_un_jour);
    if (total == null) return "Estimation chapiteau impossible : vérifiez la durée et les mètres de table.";
    return "Chapiteau : " + metres(d.facade) + " m de table × " + formatNombre(tarif) + " €/m = " + euros(total) + ".";
  }
  const tarif = tarifCircuit(d), surface = Number(d.facade) * Number(d.profondeur);
  if (total == null) return "Estimation circuit impossible : vérifiez la durée et les dimensions.";
  return "Circuit : " + metres(d.facade) + " × " + metres(d.profondeur) + " m = " + formatNombre(surface) + " m² × " + formatNombre(tarif) + " €/m² = " + euros(total) + ".";
};
const prioriteInfo = (d) => {
  const instant = Date.parse(d.recue_le ?? "");
  const date = Number.isFinite(instant)
    ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(instant))
    : "";
  const annee = Number(d.edition || edition);
  const jusquau = r.priorites?.riverains_et_anciens_meme_place_jusquau || "03-31";
  const apartirdu = r.priorites?.anciens_change_et_nouveaux_apartirde || "04-15";
  const avantFinMars = Boolean(date && date <= annee + "-" + jusquau);
  const depuis15Avril = Boolean(date && date >= annee + "-" + apartirdu);
  const dateLisible = (moisJour) => {
    const [mois, jour] = moisJour.split("-").map(Number);
    return new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, mois - 1, jour, 12)));
  };
  const limiteAffichee = dateLisible(jusquau);
  const debutAffiche = dateLisible(apartirdu);
  const p1 = Number(r.types.riverain.priorite || 1);
  const p2 = Number(r.types.ancien.priorite || 2);
  const p3 = Number(r.types.ancien_change.priorite || 3);
  const p4 = Number(r.types.nouveau.priorite || 4);
  const p5 = Number(r.types.nouveau.priorite_un_jour || 5);
  if (avantFinMars && d.situation === "riverain") return { rang: p1, libelle: "P" + p1 + " · " + r.types.riverain.titre, detail: "Demande reçue au plus tard le " + limiteAffichee + "." };
  if (avantFinMars && d.situation === "ancien") return { rang: p2, libelle: "P" + p2 + " · " + r.types.ancien.titre, detail: "Demande reçue au plus tard le " + limiteAffichee + "." };
  if (depuis15Avril && d.situation === "ancien_change") return { rang: p3, libelle: "P" + p3 + " · " + r.types.ancien_change.titre, detail: "Demande reçue à partir du " + debutAffiche + "." };
  if (depuis15Avril && d.situation === "nouveau" && d.jours === "deux_jours") return { rang: p4, libelle: "P" + p4 + " · " + r.types.nouveau.titre + ", deux jours", detail: "Demande reçue à partir du " + debutAffiche + "." };
  if (depuis15Avril && d.situation === "nouveau" && d.jours !== "deux_jours") return { rang: p5, libelle: "P" + p5 + " · " + r.types.nouveau.titre + ", un jour", detail: "Demande reçue à partir du " + debutAffiche + "." };
  const raison = !date ? "Date de réception absente : priorité impossible à appliquer."
    : !avantFinMars && !depuis15Avril ? "La période du 1er au 14 avril n’a pas de priorité définie."
    : "Cette combinaison de date et de catégorie n’a pas de priorité définie.";
  return { rang: 99, libelle: "À arbitrer", detail: raison };
};
const priorite = (d) => prioriteInfo(d).rang;
const dateRecue = (d) => { const t = Date.parse(d.recue_le ?? ""); return Number.isFinite(t) ? t : Infinity; };
const comparerArrivee = (a, b) => dateRecue(a) - dateRecue(b) || String(a.numero).localeCompare(String(b.numero));
const comparerPriorite = (a, b) => priorite(a) - priorite(b) || comparerArrivee(a, b);
const emplacementAttribue = (d) => Boolean(String(d.zone ?? "").trim() && String(d.emplacement ?? "").trim());
const listeCodes = (texte) => String(texte ?? "").split(/[,;|]+/).map((code) => code.trim().toUpperCase()).filter(Boolean);
const emplacementsDe = (d) => listeCodes(d.emplacement);
const zonesDemandees = (d) => listeCodes(d.circuits).filter((zone) => /^[A-Z]$/.test(zone));
const emplacementsSouhaites = (d) => listeCodes(d.emplacements_souhaites);
const correspondanceEmplacements = (d) => { const souhaites = emplacementsSouhaites(d); const places = emplacementsDe(d); return souhaites.length && places.length ? places.filter((code) => souhaites.includes(code)).length : 0; };
const preteAPayer = (d) => ["recu", "incomplet"].includes(d.statut) && emplacementAttribue(d) && montantValable(d.montant);
const euros = (n) => n == null || n === "" || !Number.isFinite(Number(n)) ? "À calculer" : enEuros(Number(n), "fr");
const formatNombre = (n) => new Intl.NumberFormat("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
const detailTarif = (d) => {
  const total = estimer(d), tarif = tarifCircuit(d), surface = Number(d.facade) * Number(d.profondeur);
  if (total == null) return "Estimation impossible : vérifiez la durée et les dimensions.";
  return "Circuit : " + metres(d.facade) + " × " + metres(d.profondeur) + " m = " + formatNombre(surface) + " m² × " + formatNombre(tarif) + " €/m² = " + euros(total) + ". Tarif chapiteau à confirmer séparément.";
};
const metres = (n) => new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 2 }).format(Number(n) || 0);
const jourCourt = (d) => new Intl.DateTimeFormat("fr-BE").format(new Date(d + "T12:00"));
const dateReceptionAffichee = (d) => Number.isFinite(dateRecue(d)) ? new Intl.DateTimeFormat("fr-BE", { dateStyle: "medium", timeZone: "Europe/Brussels" }).format(new Date(dateRecue(d))) : "date non renseignée";
const paye = (d) => d.paye_le ? "Payé le " + jourCourt(d.paye_le) : d.paiement_demande_le ? "Demandé le " + jourCourt(d.paiement_demande_le) : "";
const quand = (d) => new Intl.DateTimeFormat("fr-BE", { dateStyle: "long", timeStyle: "short" }).format(new Date(d));
const simple = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// ---------- Liste ----------
const filtre = (nom) => $(`.comite-outils [name="${nom}"]`).value;
function choisies() {
  // La communication d'un virement se cherche avec ou sans ses signes : +++261/2270/00155+++ ou 261227000185.
  const mots = simple(filtre("cherche").replace(/[+*]{3}|(?<=\d)\/(?=\d)/g, "")).split(/\s+/).filter(Boolean);
  const attribution = filtre("attribution");
  const ordres = {
    priorite: comparerPriorite,
    date: (a, b) => comparerArrivee(b, a),
    nom: (a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"),
  };
  return demandes.filter((d) => {
    const texte = simple([d.numero, d.prenom, d.nom, d.localite, d.email, d.gsm, d.zone, d.emplacement, communication(d.numero).replace(/\D/g, "")].join(" "));
    const correspondAttribution = !attribution || (attribution === "attribue"
      ? emplacementAttribue(d)
      : d.statut !== "annule" && !emplacementAttribue(d));
    return mots.every((m) => texte.includes(m))
      && correspondAttribution
      && ["situation", "statut", "edition"].every((nom) => !filtre(nom) || String(d[nom]) === filtre(nom))
      && (!filtre("zone_demandee") || zonesDemandees(d).includes(filtre("zone_demandee")));
  }).sort(ordres[filtre("ordre")]);
}

function selectionCarte() {
  const demande = demandes.find((d) => d.numero === demandeChoisie && d.statut !== "annule");
  const codes = [...emplacementsSelectionnes];
  const places = codes.map((code) => emplacements.find((p) => String(p.code).toUpperCase() === code)).filter(Boolean);
  const zones = [...new Set(places.map((p) => String(p.zone).toUpperCase()).filter(Boolean))];
  const types = [...new Set(places.map(typePlace))];
  const type = types[0] || "Circuit";
  const largeur = places.reduce((somme, p) => somme + Number(p.largeur || 0), 0);
  const profondeurOk = type === "Chapiteau" || (places.length === codes.length && places.every((p) => Number(p.profondeur) >= Number(demande?.profondeur)));
  const dimensionsOk = Boolean(demande && places.length === codes.length && types.length === 1 && zones.length > 0 && largeur >= Number(demande.facade) && profondeurOk);
  const reglesJourOk = Boolean(demande && (demande.jours === "deux_jours"
    || (type === "Chapiteau" ? demande.jours === "samedi" : zones.length > 0 && zones.every((zone) => zone === "J"))));
  const collectionneur = demande && ["collections", "les_deux"].includes(demande.genre);
  const marchandiseOk = type !== "Chapiteau" || Boolean(collectionneur);
  const disponible = Boolean(demande) && !codes.some((code) => demandes.some((d) => d.numero !== demande.numero && d.statut !== "annule" && emplacementsDe(d).includes(code)));
  const contiguiteVerifiee = codes.length < 2 || Boolean($("[data-confirmer-contiguite]")?.checked);
  return { demande, codes, places, zones, types, type, largeur, dimensionsOk, reglesJourOk, marchandiseOk, disponible, contiguiteVerifiee };
}

function afficherEmplacements() {
  const actif = demandes.filter((d) => d.statut !== "annule").sort(comparerPriorite);
  if (!actif.some((d) => d.numero === demandeChoisie)) {
    demandeChoisie = "";
    emplacementsSelectionnes = new Set();
  }
  const demande = actif.find((d) => d.numero === demandeChoisie);
  const select = $("[data-choisir-demande]");
  if (select) {
    const optionVide = new Option("Choisir une demande…", "");
    const options = actif.map((d) => new Option(
      d.numero + " · " + d.prenom + " " + d.nom + " · " + (r.types[d.situation]?.titre || d.situation) + " · " + r.jours[d.jours],
      d.numero
    ));
    select.replaceChildren(optionVide, ...options);
    select.value = demandeChoisie;
  }
  const suggestions = demande ? recommanderEmplacements(demande, emplacements, demandes) : [];
  const recommandations = $("[data-recommandations]");
  if (recommandations) recommandations.textContent = !demande ? "Les propositions respectent les dimensions et la règle du circuit J. Pour combiner deux adresses, vérifiez leur contiguïté sur la carte."
    : suggestions.length ? "Places individuelles compatibles : " + suggestions.slice(0, 3).map((p) =>
      p.code + " · " + p.rue + " " + p.adresse + " · " + p.type + " (" + p.raison + " ; "
      + (p.type === "Chapiteau" ? metres(p.largeur) + " m de table" : metres(p.largeur) + " × " + metres(p.profondeur) + " m") + ")"
    ).join(" — ")
    : "Aucune place individuelle libre ne respecte les dimensions et la règle du circuit J. Vous pouvez sélectionner plusieurs places, puis confirmer leur contiguïté sur la carte.";
  const groupe = $(".attribution-emplacements");
  groupe.replaceChildren();
  const ns = "http://www.w3.org/2000/svg";
  for (const place of emplacements) {
    const code = String(place.code).toUpperCase();
    const occupant = actif.find((d) => emplacementsDe(d).includes(code));
    const estSelectionnee = emplacementsSelectionnes.has(code);
    const repere = document.createElementNS(ns, "g");
    repere.classList.add("emplacement-repere", occupant ? "occupe" : "libre");
    if (estSelectionnee) repere.classList.add("selectionne");
    if (suggestions.some((s) => String(s.code).toUpperCase() === code)) repere.classList.add("recommande");
    if (occupant && emplacementsSouhaites(occupant).includes(code)) repere.classList.add("correspond");
    repere.dataset.emplacement = code;
    const x = place.x ?? (Number(place.longitude) - 4.749) * 70833;
    const y = place.y ?? (50.4835 - Number(place.latitude)) * 111200;
    repere.setAttribute("transform", "translate(" + Math.round(x) + " " + Math.round(y) + ")");
    repere.setAttribute("role", "button");
    repere.setAttribute("tabindex", "0");
    const adresse = [place.rue, place.adresse].filter(Boolean).join(" ");
    const attribution = occupant ? "attribué à " + occupant.prenom + " " + occupant.nom : "libre";
    repere.setAttribute("aria-label", code + ", " + adresse + ", " + metres(place.largeur) + " × " + metres(place.profondeur) + " m, " + attribution + (estSelectionnee ? ", sélectionné" : ""));
    const rond = document.createElementNS(ns, "circle");
    rond.setAttribute("r", "27");
    const texte = document.createElementNS(ns, "text");
    texte.setAttribute("dy", ".35em");
    texte.textContent = code;
    repere.append(rond, texte);
    if (occupant) {
      const nom = document.createElementNS(ns, "title");
      nom.textContent = occupant.prenom + " " + occupant.nom;
      repere.append(nom);
    }
    groupe.append(repere);
  }
  const etat = $("[data-attribution-etat]");
  const bouton = $("[data-valider-attribution]");
  const contiguite = $("[data-contiguite-wrap]");
  if (contiguite) contiguite.hidden = emplacementsSelectionnes.size < 2;
  const validation = selectionCarte();
  if (bouton) bouton.disabled = !validation.demande || !validation.codes.length || !validation.disponible || !validation.dimensionsOk || !validation.reglesJourOk || !validation.marchandiseOk || !validation.contiguiteVerifiee;
  if (!etat) return;
  if (!validation.demande) etat.textContent = "Choisissez une demande avant de sélectionner un repère.";
  else if (!validation.codes.length) etat.textContent = "Demande choisie : " + validation.demande.prenom + " " + validation.demande.nom + ". Cliquez sur une place libre.";
  else if (validation.places.length !== validation.codes.length) etat.textContent = "Une place sélectionnée n’est plus active dans l’inventaire. Actualisez avant de continuer.";
  else if (!validation.disponible) etat.textContent = "Au moins une place est maintenant attribuée à une autre demande. Actualisez l’inventaire.";
  else if (validation.types.length !== 1) etat.textContent = "Ne mélangez pas circuit et chapiteau dans une même attribution.";
  else if (!validation.marchandiseOk) etat.textContent = "Le chapiteau est réservé aux collectionneurs : vérifiez le type de marchandise indiqué.";
  else if (!validation.reglesJourOk) etat.textContent = validation.type === "Chapiteau"
    ? "Le tarif chapiteau d’un jour est publié pour le samedi seulement. Pour dimanche, demandez un arbitrage du comité."
    : "Une réservation d’un jour en circuit doit être placée uniquement dans J.";
  else if (!validation.dimensionsOk) etat.textContent = validation.type === "Chapiteau"
    ? "Sélection : " + metres(validation.largeur) + " m de table. Il faut au moins " + metres(validation.demande.facade) + " m de table."
    : "Sélection : " + metres(validation.largeur) + " m de largeur. Il faut au moins " + metres(validation.demande.facade) + " m et " + metres(validation.demande.profondeur) + " m de profondeur sur chaque place.";
  else if (validation.codes.length > 1 && !validation.contiguiteVerifiee) etat.textContent = "Dimensions couvertes (" + metres(validation.largeur) + " m). Vérifiez que les places sont côte à côte, puis cochez la confirmation.";
  else etat.textContent = "Sélection compatible : " + validation.codes.join(", ") + " · " + metres(validation.largeur) + " m de largeur totale. Confirmez pour enregistrer.";
}
function afficherPaiements() {
  const corps = $("[data-paiements]");
  if (!corps) return;
  const lignes = demandes.filter((d) => ["a_payer", "paye", "place"].includes(d.statut) || (emplacementAttribue(d) && ["recu", "incomplet"].includes(d.statut)));
  corps.replaceChildren(...lignes.map((d) => {
    const tr = document.createElement("tr");
    const action = Object.assign(document.createElement("button"), { type: "button", className: "bouton petit", textContent: d.statut === "paye" || d.statut === "place" ? "Confirmer / renvoyer" : d.statut === "a_payer" ? "Ouvrir l’appel de paiement" : "Vérifier avant paiement" });
    action.addEventListener("click", () => ouvrir(d));
    const estimation = estimer(d, placesDeDemande(d));
    const cellules = [d.numero, d.prenom + " " + d.nom, d.montant == null ? (estimation == null ? "À calculer / vérifier" : (placesDeDemande(d).some((p) => typePlace(p) === "Chapiteau") ? "Estimation chapiteau · " : "Estimation circuit · ") + euros(estimation)) : euros(d.montant), [d.zone, d.emplacement].filter(Boolean).join(" · ") || "Aucun emplacement", d.statut === "paye" ? "Reçu le " + (d.paye_le ? jourCourt(d.paye_le) : "date non renseignée") : r.statuts[d.statut]];
    for (const valeur of cellules) { const td = document.createElement("td"); td.textContent = valeur; tr.append(td); }
    const td = document.createElement("td"); td.append(action); tr.append(td);
    return tr;
  }));
}

function afficherInventaire() {
  const corps = $("[data-inventaire]");
  if (!corps) return;
  const codesOccupes = new Set(demandes.filter((d) => d.statut !== "annule").flatMap(emplacementsDe));
  corps.replaceChildren(...emplacements.map((p) => {
    const tr = document.createElement("tr");
    const type = typePlace(p);
    const dimensions = type === "Chapiteau" ? metres(p.largeur) + " m de table" : metres(p.largeur) + " × " + metres(p.profondeur) + " m";
    const valeurs = [p.code, p.zone, type, [p.rue, p.adresse].filter(Boolean).join(" "), dimensions,
      p.description || "Description non renseignée", codesOccupes.has(String(p.code).toUpperCase()) ? "Attribué" : "Libre", p.demo ? "Démo fictive" : "À confirmer"];
    for (const valeur of valeurs) { const td = document.createElement("td"); td.textContent = valeur; tr.append(td); }
    return tr;
  }));
}

function afficher() {
  const visibles = choisies();
  const actives = demandes.filter((d) => d.statut !== "annule");
  const indicateurs = {
    a_attribuer: actives.filter((d) => !emplacementAttribue(d)).length,
    attribuees: actives.filter(emplacementAttribue).length,
    pretes: actives.filter(preteAPayer).length,
    payees: actives.filter((d) => d.statut === "paye" || Boolean(d.paye_le)).length,
  };
  for (const [nom, valeur] of Object.entries(indicateurs)) $(`[data-indicateur="${nom}"]`).textContent = String(valeur);
  afficherEmplacements();
  afficherInventaire();
  afficherPaiements();
  const lignes = visibles.map((d) => {
    const tr = document.createElement("tr");
    const bouton = Object.assign(document.createElement("button"), { type: "button", textContent: d.numero });
    bouton.addEventListener("click", () => ouvrir(d));
    const statut = Object.assign(document.createElement("span"), { className: "pastille pastille-" + d.statut, textContent: r.statuts[d.statut] });
    const dimensions = metres(d.facade) + " × " + metres(d.profondeur) + " m · " + r.jours[d.jours];
    const preferences = [
      zonesDemandees(d).length ? "Zones : " + zonesDemandees(d).join(", ") : "",
      emplacementsSouhaites(d).length ? "Codes : " + emplacementsSouhaites(d).join(", ") : "",
    ].filter(Boolean).join(" · ") || "Aucune préférence";
    const attribution = emplacementAttribue(d) ? d.zone + " · " + d.emplacement + (correspondanceEmplacements(d) ? " · demandé" : "") : "À attribuer";
    const calcul = d.montant == null ? estimer(d, placesDeDemande(d)) : d.montant;
    const estime = calcul;
    const montant = d.montant == null ? (estime == null ? "À arbitrer" : (placesDeDemande(d).some((p) => typePlace(p) === "Chapiteau") ? "Est. " : "Est. circuit ") + euros(estime)) : euros(d.montant);
    const cases = [bouton, d.prenom + " " + d.nom, prioriteInfo(d).libelle + " · " + dateReceptionAffichee(d), dimensions, preferences, attribution, montant, statut];
    tr.append(...cases.map((c) => { const td = document.createElement("td"); td.append(c); return td; }));
    return tr;
  });
  $("tbody", liste).replaceChildren(...lignes);
  $(".vide", liste).hidden = lignes.length > 0;
  $("[data-exporter]", liste).disabled = !lignes.length;
  $(".compte", liste).textContent = `${lignes.length} ${lignes.length > 1 ? "demandes" : "demande"}`;
  const recu = (d) => d.statut === "paye" || (d.statut !== "annule" && d.paye_le);
  const attendu = (d) => ["a_payer", "place"].includes(d.statut) && !recu(d);
  const total = (lesquelles) => euros(visibles.filter(lesquelles).reduce((somme, d) => somme + (d.montant ?? 0), 0));
  $(".totaux", liste).textContent = `À recevoir : ${total(attendu)}. Reçu : ${total(recu)}.`;
}

async function charger() {
  try {
    demandes = await serveur.lister();
    if (r.serveur) emplacements = await serveur.listerEmplacements();
  } catch (e) {
    if (e.code !== 401) { erreur.textContent = `La liste ne s'est pas chargée. ${e.message}`; return; }
    return deconnecter(sessionStorage.getItem(SESSION) ? "Votre session est terminée. Reconnectez-vous." : "");
  }
  erreur.textContent = "";
  const annees = [...new Set([edition, ...demandes.map((d) => d.edition)])].sort((a, b) => b - a);
  const choix = $('.comite-outils [name="edition"]');
  const avant = choix.value || String(edition);
  choix.replaceChildren(...annees.map((a) => new Option(a, a, false, String(a) === avant)));
  connexion.hidden = true;
  nouveau.hidden = true;
  liste.hidden = false;
  afficher();
  afficherVue(location.hash.slice(1));
}

function deconnecter(message = "") {
  sessionStorage.removeItem(SESSION);
  demandes = [];
  if (fiche.open) fiche.close();
  $("tbody", liste).replaceChildren();
  liste.hidden = true;
  nouveau.hidden = true;
  connexion.hidden = false;
  erreur.textContent = message;
}

// ---------- Fiche d'une demande ----------
function ouvrir(d) {
  ouverte = d;
  demandeChoisie = d.numero;
  emplacementsSelectionnes = new Set(emplacementsDe(d));
  if ($("[data-confirmer-contiguite]")) $("[data-confirmer-contiguite]").checked = false;
  afficherEmplacements();
  $("h2", suivi).textContent = `${d.numero}, ${d.prenom} ${d.nom}`;
  const lien = (href, textContent) => Object.assign(document.createElement("a"), { href, textContent });
  const lignes = [
    ["Reçue le", quand(d.recue_le)],
    ["Priorité", prioriteInfo(d).libelle + " — " + prioriteInfo(d).detail],
    ["Emplacements spécifiques demandés", d.emplacements_souhaites],
    ["Adresse", `${d.rue} ${d.numero_maison}, ${d.code_postal} ${d.localite}`],
    ["GSM", lien(`tel:${d.gsm.replace(/[^\d+]/g, "")}`, d.gsm)],
    ["Téléphone", d.telephone],
    ["E-mail", lien(`mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(`Brocante de Temploux, demande ${d.numero}`)}`, d.email)],
    ["TVA", d.tva],
    ["Vend", [r.genres[d.genre], d.collections].filter(Boolean).join(" : ")],
    ["Stand", `${metres(d.facade)} m de façade sur ${metres(d.profondeur)} m, ${r.jours[d.jours].toLowerCase()}`],
    ["Zones voulues", d.circuits],
    ["Laissez-passer", String(d.laissez_passer)],
    ["Remarques", d.remarque],
  ].filter(([, v]) => v);
  $("dl", suivi).replaceChildren(...lignes.flatMap(([titre, v]) => {
    const dt = Object.assign(document.createElement("dt"), { textContent: titre });
    const dd = document.createElement("dd");
    dd.append(v);
    return [dt, dd];
  }));
  const zone = suivi.elements.zone;
  const options = [...zone.options].slice(1);
  const voulues = zonesDemandees(d);
  options.sort((a, b) => Number(voulues.includes(b.value)) - Number(voulues.includes(a.value)));
  zone.replaceChildren(zone.options[0], ...options);
  const aideZone = $("#aide-zone");
  aideZone.textContent = voulues.length ? `Zones demandées : ${voulues.join(", ")}. Les zones correspondantes sont proposées en premier.` : "Aucune zone préférée indiquée.";
  for (const nom of ["situation", "statut", "zone", "emplacement", "montant", "paiement_demande_le", "paye_le", "note"]) suivi.elements[nom].value = d[nom] ?? "";
  $(".estime", suivi).textContent = detailTarif(d, placesDeDemande(d));
  $(".erreur", suivi).textContent = "";
  preparerPaiement(d);
  fiche.showModal();
  fiche.scrollTop = 0;
}

// Une fois la demande acceptée et son montant enregistré, le PDF et l'e-mail sont prêts, dans la langue de l'exposant.
const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
const remplir = (texte, valeurs) => texte.replace(/\{(\w+)\}/g, (tout, nom) => valeurs[nom] ?? tout);
const pagePaiement = (d) => lienPaiement(new URL(paiement.pages[d.langue], location.href).href, d);

function mailPaiement(d) {
  const valeurs = { prenom: d.prenom, numero: d.numero, montant: enEuros(d.montant, d.langue), communication: communication(d.numero), compte: paiement.compte, beneficiaire: paiement.beneficiaire };
  const proteger = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const proteges = Object.fromEntries(Object.entries(valeurs).map(([nom, v]) => [nom, proteger(v)]));
  const html = remplir($(`template[data-mail="${d.langue}"]`).innerHTML, proteges).replace('"#lien"', () => `"${proteger(pagePaiement(d))}"`);
  // La même chose en texte simple, pour les messageries qui n'affichent pas la mise en forme.
  const { objet, bonjour, intro, bouton, virement, recopier, fin } = Object.fromEntries(Object.entries(paiement.message).map(([nom, t]) => [nom, remplir(t[d.langue], valeurs)]));
  const lignes = ["montant", "compte", "beneficiaire", "communication"].map((nom) => `- ${paiement.textes[nom][d.langue]}${d.langue === "fr" ? " :" : ":"} ${valeurs[nom]}`);
  const texte = [paiement.essai && paiement.document.essai[d.langue], bonjour, intro, `${bouton}${d.langue === "fr" ? " :" : ":"}\n${pagePaiement(d)}`,
    `${virement}\n${lignes.join("\n")}`, recopier, `${fin}\nBrocante de Temploux`].filter(Boolean).join("\n\n").replace(/[\u00a0\u202f]/g, " ");
  return { objet, html, texte };
}

async function pdfPaiement(d) {
  const { creerPdfPaiement } = await import("./pdf-paiement.js");
  const t = Object.fromEntries(Object.entries({ ...paiement.textes, ...paiement.document }).map(([nom, v]) => [nom, v[d.langue]]));
  t.jours = Object.fromEntries(Object.entries(paiement.document.jours).map(([nom, v]) => [nom, v[d.langue]]));
  return creerPdfPaiement(d, { t, ...paiement });
}

function preparerPaiement(d) {
  const bloc = $(".demander-paiement", suivi);
  bloc.hidden = !["a_payer", "paye", "place"].includes(d.statut) || !montantValable(d.montant);
  if (bloc.hidden) return;
  const { html } = mailPaiement(d);
  $(".reference", bloc).textContent = communication(d.numero);
  $("[data-confirmation-paiement]", fiche).hidden = d.statut !== "paye" && d.statut !== "place";
  $(".copie-etat", bloc).textContent = "";
  $("[data-a-envoyer]", bloc).hidden = $("[data-paye]", bloc).hidden = d.statut !== "a_payer";
  $("[data-voir]", bloc).href = pagePaiement(d);
  $(".apercu-mail", bloc).srcdoc = html;
}

function telecharger(fichier) {
  const lien = Object.assign(document.createElement("a"), { href: URL.createObjectURL(fichier), download: fichier.name });
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
}

async function agir(bouton, action) {
  bouton.disabled = true;
  try {
    await action();
  } catch (e) {
    if (e.code === 401) deconnecter("Votre session est terminée. Reconnectez-vous : la dernière modification n'est pas enregistrée.");
    else $(".erreur", suivi).textContent = `Cela n'a pas marché. ${e.message}`;
  }
  bouton.disabled = false;
}

// ---------- Export Excel ----------
const heureExcel = (d) => { // Excel ne connaît pas les fuseaux : on lui donne l'heure affichée ici.
  const t = new Date(d);
  return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds()));
};
const COLONNES = [
  ["Numéro", 13, (d) => d.numero], ["Reçue le", 17, (d) => heureExcel(d.recue_le), "dd/mm/yyyy hh:mm"], ["Année", 8, (d) => d.edition],
  ["Statut", 12, (d) => r.statuts[d.statut]], ["Type", 21, (d) => r.types[d.situation].titre], ["Priorité", 30, (d) => prioriteInfo(d).libelle],
  ["Nom", 18, (d) => d.nom], ["Prénom", 16, (d) => d.prenom], ["Rue", 26, (d) => d.rue], ["N°", 8, (d) => d.numero_maison],
  ["Code postal", 12, (d) => d.code_postal], ["Localité", 18, (d) => d.localite], ["GSM", 17, (d) => d.gsm], ["Téléphone", 17, (d) => d.telephone],
  ["E-mail", 28, (d) => d.email], ["TVA", 18, (d) => d.tva], ["Langue", 8, (d) => d.langue.toUpperCase()],
  ["Vend", 13, (d) => r.genres[d.genre]], ["Collections", 28, (d) => d.collections], ["Jours", 12, (d) => r.jours[d.jours]],
  ["Façade (m)", 11, (d) => d.facade], ["Profondeur (m)", 14, (d) => d.profondeur], ["Surface (m²)", 12, (d) => d.facade * d.profondeur],
  ["Zones voulues", 14, (d) => d.circuits], ["Zone", 7, (d) => d.zone], ["Emplacement", 13, (d) => d.emplacement],
  ["Laissez-passer", 14, (d) => d.laissez_passer], ["Estimation (€)", 14, estimer, "#,##0.00"], ["Montant (€)", 12, (d) => d.montant, "#,##0.00"], ["Communication", 22, (d) => communication(d.numero)],
  ["Paiement demandé le", 19, (d) => d.paiement_demande_le && new Date(d.paiement_demande_le), "dd/mm/yyyy"], ["Payé le", 12, (d) => d.paye_le && new Date(d.paye_le), "dd/mm/yyyy"],
  ["Remarques", 40, (d) => d.remarque], ["Note du comité", 40, (d) => d.note],
];
async function exporter() {
  if (!window.writeXlsxFile) await new Promise((ok, non) => {
    document.head.append(Object.assign(document.createElement("script"), { src: new URL("write-excel-file.min.js", import.meta.url), onload: ok, onerror: non }));
  });
  const entete = COLONNES.map(([value]) => ({ value, fontWeight: "bold", textColor: "#ffffff", backgroundColor: "#2b1b33" }));
  const lignes = choisies().map((d) => COLONNES.map(([, , lire, format]) => {
    const value = lire(d);
    return value === "" || value == null ? null : { value, type: value.constructor, ...(format && { format }) };
  }));
  const jour = new Intl.DateTimeFormat("sv-SE").format(new Date());
  await window.writeXlsxFile([entete, ...lignes], {
    sheet: "Réservations", columns: COLONNES.map(([, width]) => ({ width })), stickyRowsCount: 1,
    autoFilter: { from: { row: 1, column: 1 }, to: { row: lignes.length + 1, column: COLONNES.length } },
  }).toFile(`reservations-temploux-${filtre("edition")}-au-${jour}.xlsx`);
}

// Propositions calculées à la demande : seule la validation écrit dans Baserow.
async function calculerPlacements() {
  const cible = $("[data-propositions]");
  const bouton = $("[data-calculer-placements]");
  bouton.disabled = true;
  cible.textContent = "Calcul des propositions…";
  try {
    const { calculerPropositions } = await import("./placer-comite.js");
    const propositions = calculerPropositions(demandes, emplacements, prioriteInfo, recommanderEmplacements, estimer);
    if (!propositions.length) { cible.textContent = "Toutes les demandes actives ont déjà un emplacement attribué."; return; }
    const table = document.createElement("table");
    table.className = "placement-tableau";
    const thead = document.createElement("thead");
    const trh = document.createElement("tr");
    for (const titre of ["Demande", "Priorité", "Proposition", "Critères respectés", "Écarts / à vérifier", "Calcul du montant", "Validation"]) {
      const th = document.createElement("th"); th.textContent = titre; trh.append(th);
    }
    thead.append(trh); table.append(thead);
    const tbody = document.createElement("tbody");
    for (const p of propositions) {
      const tr = document.createElement("tr");
      const respectes = p.criteres?.filter((critere) => critere.respecte).map((critere) => critere.libelle) ?? [];
      const ecarts = p.criteres?.filter((critere) => !critere.respecte).map((critere) => critere.libelle) ?? [];
      const adresse = p.place ? [p.place.rue, p.place.adresse].filter(Boolean).join(" ") : "";
      const valeurs = [
        p.demande.numero + " · " + p.demande.prenom + " " + p.demande.nom,
        p.priorite + (p.prioriteDetail ? " — " + p.prioriteDetail : ""),
        p.place ? p.place.code + " · " + adresse + " · Zone " + p.place.zone : (p.erreur || "Aucune place disponible"),
        p.place ? (respectes.length ? respectes.join("; ") : "Aucun critère préférentiel indiqué") : "Aucune proposition",
        p.place ? (ecarts.length ? ecarts.join("; ") : "Aucun écart parmi les critères renseignés") : "À examiner manuellement",
        p.montant == null ? "À calculer / vérifier" : detailTarif(p.demande, p.place ? [p.place] : []),
      ];
      for (const valeur of valeurs) { const td = document.createElement("td"); td.textContent = valeur; tr.append(td); }
      const td = document.createElement("td");
      const valider = Object.assign(document.createElement("button"), { type: "button", className: "bouton petit", textContent: "Valider cette proposition", disabled: !p.place || p.montant == null });
      valider.addEventListener("click", async () => {
        valider.disabled = true;
        try {
          await charger();
          const demandeActuelle = demandes.find((d) => d.numero === p.demande.numero);
          const placeActuelle = emplacements.find((x) => String(x.code).toUpperCase() === String(p.place.code).toUpperCase());
          const occupee = demandes.some((d) => d.numero !== p.demande.numero && d.statut !== "annule" && emplacementsDe(d).includes(String(p.place.code).toUpperCase()));
          if (!demandeActuelle || emplacementAttribue(demandeActuelle)) throw new Error("La demande a changé depuis le calcul. Recalculez les propositions.");
          if (!placeActuelle || placeActuelle.actif === false || occupee) throw new Error("Cette place n’est plus disponible. Actualisez puis recalculez.");
          const typeActuel = typePlace(placeActuelle);
          if (typeActuel === "Chapiteau" && !["collections", "les_deux"].includes(demandeActuelle.genre)) throw new Error("Le chapiteau est réservé aux collectionneurs.");
          if (demandeActuelle.jours !== "deux_jours" && (typeActuel === "Chapiteau" ? demandeActuelle.jours !== "samedi" : String(placeActuelle.zone).toUpperCase() !== "J")) throw new Error(typeActuel === "Chapiteau" ? "Le tarif chapiteau d’un jour est publié pour le samedi seulement." : "Une réservation d’un jour en circuit doit rester dans J.");
          if (Number(placeActuelle.largeur) < Number(demandeActuelle.facade) || (typeActuel === "Circuit" && Number(placeActuelle.profondeur) < Number(demandeActuelle.profondeur))) throw new Error("Les dimensions ne correspondent plus à la demande.");
          const montant = estimer(demandeActuelle, [placeActuelle]);
          if (montant == null) throw new Error("Le montant ne peut pas être calculé avec les dimensions actuelles.");
          const changes = { zone: placeActuelle.zone, emplacement: placeActuelle.code, contiguite_confirmee: false, montant };
          await serveur.modifier(demandeActuelle.numero, changes);
          Object.assign(demandeActuelle, changes);
          await charger();
          await calculerPlacements();
        } catch (e) { valider.disabled = false; cible.textContent = "Validation impossible : " + e.message; }
      });
      td.append(valider); tr.append(td); tbody.append(tr);
    }
    table.append(tbody); cible.replaceChildren(table);
  } catch (e) { cible.textContent = "Le calcul n’a pas abouti : " + e.message; }
  finally { bouton.disabled = false; }
}

function afficherVue(nom) {
  const valide = ["demandes", "placement", "emplacements", "paiements"].includes(nom) ? nom : "demandes";
  for (const section of liste.querySelectorAll("[data-page]")) section.hidden = section.dataset.page !== valide;
  for (const lien of liste.querySelectorAll("[data-vue]")) {
    if (lien.dataset.vue === valide) lien.setAttribute("aria-current", "page");
    else lien.removeAttribute("aria-current");
  }
  history.replaceState(null, "", `#${valide}`);
}
// ---------- Boutons ----------
$("[data-choisir-demande]").addEventListener("change", (e) => {
  demandeChoisie = e.target.value;
  const demande = demandes.find((d) => d.numero === demandeChoisie);
  emplacementsSelectionnes = new Set(demande ? emplacementsDe(demande) : []);
  if ($("[data-confirmer-contiguite]")) $("[data-confirmer-contiguite]").checked = false;
  afficherEmplacements();
});
$("[data-confirmer-contiguite]").addEventListener("change", afficherEmplacements);
$(".attribution-emplacements").addEventListener("click", (e) => {
  const repere = e.target.closest("[data-emplacement]");
  if (!repere) return;
  const code = repere.dataset.emplacement;
  const demande = demandes.find((d) => d.numero === demandeChoisie && d.statut !== "annule");
  if (!demande) {
    $("[data-attribution-etat]").textContent = "Choisissez une demande avant de sélectionner une place.";
    $("[data-choisir-demande]").focus();
    return;
  }
  const occupant = demandes.find((d) => d.statut !== "annule" && emplacementsDe(d).includes(code));
  if (occupant && occupant.numero !== demande.numero) { ouvrir(occupant); return; }
  if (emplacementsSelectionnes.has(code)) emplacementsSelectionnes.delete(code);
  else emplacementsSelectionnes.add(code);
  if ($("[data-confirmer-contiguite]")) $("[data-confirmer-contiguite]").checked = false;
  afficherEmplacements();
});
$("[data-valider-attribution]").addEventListener("click", async (e) => {
  const bouton = e.currentTarget;
  const demandeNumero = demandeChoisie;
  const etat = $("[data-attribution-etat]");
  bouton.disabled = true;
  etat.textContent = "Vérification de la disponibilité et enregistrement…";
  try {
    await charger();
    if (erreur.textContent) throw new Error(erreur.textContent);
    demandeChoisie = demandeNumero;
    afficherEmplacements();
    const validation = selectionCarte();
    if (!validation.demande || !validation.codes.length || !validation.disponible) throw new Error("La demande ou l’un des emplacements a changé. Vérifiez la carte et recommencez.");
    if (!validation.marchandiseOk) throw new Error("Le chapiteau est réservé aux collectionneurs.");
    if (!validation.reglesJourOk) throw new Error(validation.type === "Chapiteau" ? "Le tarif chapiteau d’un jour n’est publié que pour le samedi." : "Une réservation d’un jour en circuit doit être placée dans J.");
    if (!validation.dimensionsOk) throw new Error("Les dimensions attribuées ne couvrent pas la largeur et la profondeur demandées.");
    if (!validation.contiguiteVerifiee) throw new Error("Confirmez sur la carte que les deux emplacements sont côte à côte.");
    const montant = estimer(validation.demande, validation.places);
    if (montant == null) throw new Error("Le tarif du circuit ne peut pas être calculé. Vérifiez la durée et les dimensions.");
    const changements = { zone: validation.zones.join(", "), emplacement: validation.codes.join(", "), contiguite_confirmee: validation.codes.length > 1, montant };
    await serveur.modifier(validation.demande.numero, changements);
    Object.assign(validation.demande, changements);
    emplacementsSelectionnes = new Set(validation.codes);
    await charger();
    afficherEmplacements();
    etat.textContent = validation.codes.join(", ") + " attribué(s) à " + validation.demande.prenom + " " + validation.demande.nom + ". Montant calculé : " + euros(montant) + ".";
  } catch (erreur) {
    etat.textContent = "L’attribution n’a pas été enregistrée. " + erreur.message;
    bouton.disabled = false;
  }
});
$(".attribution-emplacements").addEventListener("keydown", (e) => {
  if (["Enter", " "].includes(e.key) && e.target.matches("[data-emplacement]")) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }
});
$(".comite-outils").addEventListener("input", afficher);
for (const lien of liste.querySelectorAll("[data-vue]")) lien.addEventListener("click", (e) => { e.preventDefault(); afficherVue(lien.dataset.vue); });
$("[data-actualiser]").addEventListener("click", charger);
$("[data-quitter]").addEventListener("click", () => deconnecter());
$("[data-calculer-placements]").addEventListener("click", calculerPlacements);
$("[data-exporter]").addEventListener("click", async () => {
  erreur.textContent = "";
  try { await exporter(); } catch (e) { console.error(e); erreur.textContent = "Le fichier Excel n'a pas pu être créé. Rechargez la page et réessayez."; }
});
$("[data-ferme]", fiche).addEventListener("click", () => fiche.close());
$("[data-pdf]", fiche).addEventListener("click", (e) => agir(e.target, async () => {
  const { remplirPdf } = await import("./pdf-stand.js");
  const fichier = await remplirPdf(ouverte, pdf[ouverte.langue]);
  telecharger(fichier);
}));
$("[data-supprimer]", fiche).addEventListener("click", (e) => {
  if (!confirm(`Effacer pour toujours la demande ${ouverte.numero} ? Pour un désistement, choisissez plutôt le statut « Annulé ».`)) return;
  agir(e.target, async () => { await serveur.supprimer(ouverte.numero); fiche.close(); await charger(); });
});
suivi.addEventListener("submit", (e) => {
  e.preventDefault();
  // Seuls les champs changés partent, pour ne pas écraser le travail d'un collègue.
  const valeurs = { ...Object.fromEntries(new FormData(suivi)), montant: suivi.elements.montant.value === "" ? null : Number(suivi.elements.montant.value) };
  for (const nom of ["paiement_demande_le", "paye_le"]) valeurs[nom] ||= null;
  if (valeurs.statut === "paye" && ouverte.statut !== "paye") valeurs.paye_le ??= aujourdhui();
  const changements = Object.fromEntries(Object.entries(valeurs).filter(([nom, v]) => v !== ouverte[nom]));
  if (valeurs.statut === "a_payer" && !emplacementAttribue(valeurs)) {
    $(".erreur", suivi).textContent = "Attribuez une zone et un code emplacement avant de passer la demande à « À payer ».";
    return (suivi.elements.zone.value ? suivi.elements.emplacement : suivi.elements.zone).focus();
  }
  if (valeurs.statut === "a_payer") {
    const codes = [...new Set(emplacementsDe(valeurs))];
    const places = codes.map((code) => emplacements.find((p) => String(p.code).toUpperCase() === code));
    const placesValides = places.length > 0 && places.every((p) => p && p.actif !== false);
    const typesPlaces = [...new Set(places.filter(Boolean).map(typePlace))];
    const type = typesPlaces[0] || "Circuit";
    const largeurAttribuee = placesValides ? places.reduce((somme, p) => somme + Number(p.largeur || 0), 0) : 0;
    const profondeurAttribuee = placesValides && (type === "Chapiteau" || places.every((p) => Number(p.profondeur) >= Number(valeurs.profondeur)));
    const occupee = codes.some((code) => demandes.some((d) => d.numero !== ouverte.numero && d.statut !== "annule" && emplacementsDe(d).includes(code)));
    const zonesPlaces = [...new Set(places.filter(Boolean).map((p) => String(p.zone).toUpperCase()))].sort();
    const zonesFormulaire = [...new Set(listeCodes(valeurs.zone))].sort();
    const zonesCoherentes = zonesPlaces.length === zonesFormulaire.length && zonesPlaces.every((zone, index) => zone === zonesFormulaire[index]);
    if (changements.emplacement && codes.length > 1) {
      $(".erreur", suivi).textContent = "Pour attribuer plusieurs places, utilisez la carte afin de vérifier leur contiguïté.";
      return suivi.elements.emplacement.focus();
    }
    if (!placesValides || typesPlaces.length !== 1) {
      $(".erreur", suivi).textContent = "Chaque code attribué doit correspondre à un emplacement actif du même type dans l’inventaire.";
      return suivi.elements.emplacement.focus();
    }
    if (!zonesCoherentes) {
      $(".erreur", suivi).textContent = "La zone doit correspondre à la zone de chaque code attribué.";
      return suivi.elements.zone.focus();
    }
    if (codes.length > 1 && ouverte.contiguite_confirmee !== true) {
      $(".erreur", suivi).textContent = "Confirmez sur la carte que les deux emplacements sont côte à côte avant de demander le paiement.";
      $(".attribution").open = true;
      return $("[data-confirmer-contiguite]").focus();
    }
    if (type === "Chapiteau" && !["collections", "les_deux"].includes(ouverte.genre)) {
      $(".erreur", suivi).textContent = "Le chapiteau est réservé aux collectionneurs.";
      return suivi.elements.emplacement.focus();
    }
    if (occupee) {
      $(".erreur", suivi).textContent = "Au moins un code est déjà attribué à une autre demande. Actualisez puis vérifiez l’inventaire.";
      return suivi.elements.emplacement.focus();
    }
    if (largeurAttribuee < Number(valeurs.facade) || !profondeurAttribuee) {
      $(".erreur", suivi).textContent = type === "Chapiteau" ? "Les mètres de table attribués ne couvrent pas la longueur demandée." : "La largeur cumulée et la profondeur des emplacements ne couvrent pas les dimensions demandées.";
      return suivi.elements.emplacement.focus();
    }
    if (valeurs.jours !== "deux_jours" && (type === "Chapiteau"
      ? valeurs.jours !== "samedi"
      : places.some((p) => String(p.zone).toUpperCase() !== "J"))) {
      $(".erreur", suivi).textContent = type === "Chapiteau" ? "Le tarif chapiteau d’un jour est publié pour le samedi seulement." : "Une réservation d’un jour en circuit doit être attribuée uniquement dans J.";
      return suivi.elements.jours.focus();
    }
  }
  if (valeurs.statut === "a_payer" && !montantValable(valeurs.montant)) {
    $(".erreur", suivi).textContent = "Indiquez le montant à payer avant de choisir « À payer ».";
    return suivi.elements.montant.focus();
  }
  if (!Object.keys(changements).length) return fiche.close();
  agir($("[type=submit]", suivi), async () => { 
    await serveur.modifier(ouverte.numero, changements);
    fiche.close();
    await charger();
    // La demande vient de passer « À payer » : la fiche se rouvre sur le message à envoyer.
    const d = demandes.find((x) => x.numero === ouverte.numero);
    if (changements.statut === "a_payer" && d && montantValable(d.montant)) {
      ouvrir(d);
      $(".demander-paiement", suivi).scrollIntoView({ block: "center" });
    }
  });
});

// ---------- Demande de paiement ----------
const etat = (texte) => { $(".copie-etat", suivi).textContent = texte; };
const enregistrerPaiement = (bouton, changements) => agir(bouton, async () => {
  await serveur.modifier(ouverte.numero, changements);
  fiche.close();
  await charger();
});
for (const bouton of fiche.querySelectorAll("[data-pdf-paiement]")) {
  bouton.addEventListener("click", () => agir(bouton, async () => telecharger(await pdfPaiement(ouverte))));
}
$("[data-paye]", fiche).addEventListener("click", async (e) => {
  await enregistrerPaiement(e.target, { statut: "paye", paye_le: aujourdhui() });
  $("[data-confirmation-paiement]", fiche).hidden = false;
});
$("[data-confirmation-paiement]", fiche).addEventListener("click", () => {
  const d = ouverte;
  const objet = `Brocante de Temploux — paiement reçu et emplacement confirmé, demande ${d.numero}`;
  const corps = `Bonjour ${d.prenom},\n\nNous confirmons la réception de votre paiement pour la Brocante de Temploux. Votre emplacement attribué : ${d.zone}, ${d.emplacement}.\n\nÀ bientôt,\nLe comité de la Brocante de Temploux`;
  location.href = `mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
});
$("[data-envoye]", fiche)?.addEventListener("click", (e) => enregistrerPaiement(e.target, { paiement_demande_le: aujourdhui() }));
// Un site ne peut ouvrir la messagerie qu'avec du texte simple, sans pièce jointe : l'e-mail mis en forme se colle,
// et le PDF se télécharge. Si la copie est refusée, le texte simple est déjà dans le message.
$("[data-ecrire]", fiche)?.addEventListener("click", (e) => agir(e.target, async () => {
  const d = ouverte;
  const { objet, html, texte } = mailPaiement(d);
  let copie = true;
  try {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([texte], { type: "text/plain" }),
    })]);
  } catch { copie = false; }
  telecharger(await pdfPaiement(d));
  etat(copie ? "E-mail copié et PDF téléchargé. Collez l'e-mail dans le message vide." : "La copie n'a pas marché : le message s'ouvre en texte simple. Le PDF est téléchargé.");
  location.href = `mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(objet)}${copie ? "" : `&body=${encodeURIComponent(texte.replace(/\n/g, "\r\n"))}`}`;
}));
$("[data-envoyer]", fiche)?.addEventListener("click", (e) => {
  const dejaEnvoye = ouverte.paiement_demande_le ? ` Il a déjà été demandé le ${jourCourt(ouverte.paiement_demande_le)}.` : "";
  if (!confirm(`Envoyer la demande de paiement de ${euros(ouverte.montant)} à ${ouverte.email} ?${dejaEnvoye}`)) return;
  agir(e.target, async () => {
    const envoye = await serveur.envoyerPaiement(ouverte.numero, { ...mailPaiement(ouverte), fichier: await pdfPaiement(ouverte) });
    if (!envoye) throw new Error("Le serveur n'est pas encore réglé pour envoyer des e-mails.");
    fiche.close();
    await charger();
  });
});

connexion.addEventListener("submit", async (e) => {
  e.preventDefault();
  const bouton = $("button", connexion);
  bouton.disabled = true;
  erreur.textContent = "";
  try {
    sessionStorage.setItem(SESSION, await serveur.connecter(connexion.elements.email.value, connexion.elements.mot_de_passe.value));
    connexion.elements.mot_de_passe.value = "";
    await charger();
  } catch (e2) { erreur.textContent = e2.message; }
  bouton.disabled = false;
});

nouveau.addEventListener("submit", async (e) => {
  e.preventDefault();
  const { premier, second } = nouveau.elements;
  if (premier.value !== second.value) { erreur.textContent = "Les deux mots de passe sont différents."; return; }
  const bouton = $("button", nouveau);
  bouton.disabled = true;
  erreur.textContent = "";
  try {
    await serveur.choisirMotDePasse(premier.value);
    sessionStorage.setItem(SESSION, invitation.jeton);
    nouveau.reset();
    await charger();
  } catch (e2) {
    if (e2.code === 401) deconnecter("Cette invitation n'est plus valable. Demandez-en une nouvelle.");
    else erreur.textContent = e2.message;
  }
  bouton.disabled = false;
});

const invitation = r.serveur && lireInvitation(location.hash);
if (invitation) history.replaceState(null, "", location.pathname); // le jeton ne reste pas dans l'adresse
if (r.serveur) {
  $("[data-quitter]").hidden = false;
  const jeton = sessionStorage.getItem(SESSION);
  if (invitation?.jeton) { serveur.reprendre(invitation.jeton); nouveau.hidden = false; }
  else if (invitation) deconnecter("Ce lien a déjà servi ou n'est plus valable. Si vous avez déjà choisi un mot de passe, connectez-vous. Sinon, demandez une nouvelle invitation.");
  else if (jeton) { serveur.reprendre(jeton); charger(); } else connexion.hidden = false;
} else charger();
