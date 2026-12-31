// Page comite.html : ce que le comité doit faire pour chaque demande de stand. Les calculs sont dans comite-regles.js.
// La même page sert avec Baserow et avec le Google Sheet. Avec le Google Sheet, le serveur donne aussi des « reglages » :
// l'argent reçu et les e-mails passent alors par le classeur. Avec Baserow, l'e-mail part de la messagerie du comité.
import { lireInvitation, ouvrirServeur } from "./reservations-serveur.js";
import { ouvrirExemples } from "./reservations-exemples.js";
import { ouvrirRegles } from "./comite-regles.js";
import { communication, euros as enEuros, lienPaiement, montantValable } from "./paiement.js";
import { ouvrirBenevoles } from "./comite-benevoles.js";
import { choisirPlaces, cotesDe, enEmplacement, parNumeroDePlace, proposer, zonesPossibles } from "./placer-comite.js";
import { empechement, enPlaces, estChapiteau, libres, lireZones, numerosDe, occupants, placesDe, placesPour, prises, refusPlace } from "./zones.js";

const $ = (s, ou = document) => ou.querySelector(s);
const $$ = (s, ou = document) => [...ou.querySelectorAll(s)];
/** el("p", { className: "aide" }, "texte", autreElement) */
const el = (balise, proprietes, ...contenu) => {
  const e = Object.assign(document.createElement(balise), proprietes);
  e.append(...contenu.filter((c) => c != null && c !== false && c !== ""));
  return e;
};
const { reservations: r, prix, pdf, paiement, edition, samedi, dimanche } = JSON.parse($("#reglages").textContent);
const serveur = r.serveur ? ouvrirServeur(r.serveur) : ouvrirExemples(edition);
const contenu = $(".comite-contenu");
const erreur = $(".comite-erreur");
const fiche = $("[data-fiche]");
const suivi = $("[data-suivi]");
const courrier = $("[data-courrier]");
const recu = $("[data-recu]");
const SESSION = "comite-jeton";

let demandes = [];
let zones = [];
let operations = []; // virements à vérifier, avec le Google Sheet
let benevoles = null, taches = []; // seulement avec le Google Sheet
let scriptAncien = false; // le script du Google Sheet ne connaît pas encore les zones
let sheet = null; // les réglages du Google Sheet, ou null avec Baserow
let acces = "mot_de_passe";
let ouverte = null;
let rang = 0; // la ligne ouverte : si sa demande quitte la liste, la suivante prend sa place
let etapeChoisie = null; // une étape, ou « » pour toutes les demandes
const PAR_PAGE = 40;
let visibles = PAR_PAGE;
let demandeChoisie = "";
let zoneChoisie = ""; // cliquée sur le plan
let numeros = []; // les places choisies dans la liste officielle de cette zone

const regles = ouvrirRegles({ reservations: r, prix, edition, zones: () => zones });
const { saZone, tailleDe, parti, listeCodes, estimer, detailTarif, prioriteInfo, comparerArrivee, comparerPriorite, zonesDemandees, euros, metres, quand, simple, placee, estPayee, demandeeLe, etape } = regles;

const ETAPES = {
  placer: "Place à choisir", demander: "Paiement à demander", attendre: "Paiement attendu",
  confirmer: "Payé, à confirmer", fini: "Terminé", annulee: "Annulée",
};
const TITRES = {
  placer: "Place à choisir", demander: "Paiement à demander", attendre: "Paiement attendu",
  confirmer: "Place à confirmer", fini: "Terminées", "": "Toutes les demandes",
};
const VIDES = {
  placer: "Toutes les demandes ont une place.", demander: "Aucun paiement à demander.",
  attendre: "Aucun paiement attendu.", confirmer: "Aucune place à confirmer.", fini: "Aucune demande terminée pour l'instant.", "": "Aucune demande ne correspond.",
};
const COURRIERS = {
  demande: { titre: "Demander le paiement", fait: "Demande de paiement envoyée." },
  rappel: { titre: "Envoyer un rappel", fait: "Rappel envoyé." },
  confirmation: { titre: "Confirmer la place", fait: "Confirmation envoyée." },
};
const nomDe = (d) => `${d.prenom} ${d.nom}`;
const parNumero = (numero) => demandes.find((d) => d.numero === numero);
const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
/** Accepte « 2027-01-05 » et une date avec l'heure. */
const jour = (v) => new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", timeZone: "Europe/Brussels" }).format(new Date(v.length === 10 ? v + "T12:00Z" : v));
const joursDepuis = (v) => Math.max(0, Math.round((Date.parse(aujourdhui()) - Date.parse(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(v)))) / 864e5));
const jourCourt = (v) => new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "short", timeZone: "Europe/Brussels" }).format(new Date(v.length === 10 ? v + "T12:00Z" : v));
const ilYA = (n) => n === 0 ? "aujourd'hui" : n === 1 ? "hier" : `il y a ${n} jours`;
const mesure = (d) => `${metres(d.facade)} m sur ${metres(d.profondeur)} m`;
const joursDe = (d) => r.jours[d.jours] || "Jours à vérifier";
const taille = (d) => `${mesure(d)}, ${joursDe(d).toLowerCase()}`;
/** « A018 », « A018 et A020 » ou « A018, A020 et A022 ». */
const enListe = (mots) => mots.length > 1 ? `${mots.slice(0, -1).join(", ")} et ${mots.at(-1)}` : mots[0] ?? "";
/** Ce que l'on donne : « la place A018 » avec la liste officielle, sinon « une place » ou « 2 places ». */
const quoiEn = (choix) => Array.isArray(choix) ? `${choix.length > 1 ? "les places" : "la place"} ${enListe(choix)}` : choix > 1 ? enPlaces(choix) : "une place";
const numerosEn = (d) => numerosDe(d, saZone(d)).map((p) => p.code).join(", ");
const placesParCode = (z, choix) => z.liste ? choix.map((c) => z.liste.find((p) => p.code === c)).filter(Boolean) : undefined;
const mesurePlaces = (d, z, choix) => { const t = tailleDe(d, z, placesParCode(z, choix)); return `${metres(t.facade)} m sur ${metres(t.profondeur)} m`; };
const prixDe = (d, z, choix) => estimer(d, z, placesParCode(z, choix));
/** « A018 (zone A) » avec la liste officielle, sinon « Zone A » ou « Zone A, 2 places ». */
const placeEn = (d) => !placee(d) ? "" : saZone(d).liste ? `${placesDe(d) > 1 ? "Places" : "Place"} ${enListe(numerosDe(d, saZone(d)).map((p) => p.code))}` : `Zone ${saZone(d).zone}${placesDe(d) > 1 ? `, ${enPlaces(placesDe(d))}` : ""}`;
/** Ce qu'il reste dans une zone : « 9 places libres sur 12 ». */
const resteEn = (z, reste) => z.places == null ? "nombre de places à remplir" : reste > 0 ? `${enPlaces(reste)} libre${reste > 1 ? "s" : ""} sur ${z.places}` : reste < 0 ? `complète, ${enPlaces(-reste)} de trop` : "complète";
const actives = () => demandes.filter((d) => d.statut !== "annule");

// ---------- Enregistrer ----------
let minuterie;
function dire(message, d = null) {
  const p = $(".comite-message"), voir = $("[data-voir]", p);
  $("span", p).textContent = message;
  voir.hidden = !d;
  voir.onclick = d && (() => { p.hidden = true; ouvrir(parNumero(d.numero)); });
  p.hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { p.hidden = true; }, 7000);
}
function recevoir(etat) {
  demandes = etat.demandes;
  zones = lireZones(etat);
  scriptAncien = Boolean(etat.reglages) && !etat.zones;
  operations = etat.a_classer ?? [];
  sheet = etat.reglages ?? null;
  benevoles = etat.benevoles ?? null;
  taches = etat.taches ?? [];
  ouverte &&= parNumero(ouverte.numero) ?? null;
  afficher();
}
/** Bloque le bouton, fait l'action, met la liste à jour. L'erreur s'affiche là où la personne regarde. */
async function agir(bouton, action, message) {
  const texte = bouton.textContent;
  const dialogue = bouton.closest("dialog, [data-fiche]");
  const suivie = ouverte;
  const ici = dialogue ? $(".erreur", dialogue) : erreur;
  ici.textContent = "";
  bouton.disabled = true;
  bouton.textContent = "Un instant…";
  try {
    const reponse = await action();
    if (reponse?.etat) recevoir(reponse.etat);
    else if (reponse !== false) recevoir(await serveur.ouvrir());
    // La demande est passée à l'étape suivante : la liste montre déjà une autre demande.
    const partie = suivie && ouverte !== suivie && ouverte?.numero !== suivie.numero ? parNumero(suivie.numero) : null;
    if (message) dire(message, partie);
    if (partie || !ouverte) { fermerFiche(); if (!etroit.matches && !document.querySelector("dialog[open]")) $("h2", fiche).focus(); }
    return true;
  } catch (e) {
    if (e.code === 401) deconnecter("Votre session est terminée. Reconnectez-vous : la dernière action n'est pas enregistrée.");
    else {
      ici.textContent = `Cela n'a pas marché. ${e.message}`;
      ici.scrollIntoView({ block: "center" });
    }
    return false;
  } finally {
    bouton.disabled = false;
    bouton.textContent = texte;
  }
}
const modifier = (d, changements) => serveur.modifier(d.numero, changements);

// ---------- Ce qu'on peut faire pour une demande ----------
const boutonPour = (texte, action, principal = true) =>
  el("button", { type: "button", className: `bouton petit${principal ? "" : " clair"}`, textContent: texte, onclick: (e) => action(e.currentTarget) });

/** Le nombre de places proposé, d'après la façade du stand. Le comité peut le changer sur le plan. */
const aListe = () => zones.some((z) => z.liste);
const metresParPlace = () => sheet?.facade_place || 2;
const combien = (d) => placesPour(d, metresParPlace());
const raisonDuNombre = (d) => `${metres(d.facade)} m de façade = ${enPlaces(combien(d))} de ${metres(metresParPlace())} m`;
/** Les zones voulues, en commençant par celle que le comité a déjà notée. */
const voulues = (d) => [...listeCodes(d.zone), ...zonesDemandees(d)];
const propositions = () => proposer(demandes, zones, actives().filter((d) => !placee(d)).sort(comparerPriorite), voulues, combien);
const attribuer = (d, zone, choix) => {
  const montant = prixDe(d, zone, choix);
  if (montant == null) throw new Error("Le prix ne peut pas être calculé : vérifiez les jours et la taille du stand.");
  return modifier(d, { zone: zone.zone, emplacement: enEmplacement(choix), montant });
};
function versLaCarte(d) {
  choisirDemande(d.numero);
  afficherVue("places");
  scrollTo({ top: 0 });
  montrerSurLePlan();
}

/** La prochaine chose à faire pour une demande : une phrase, un chiffre, un bouton rouge. */
function suiteDe(d, proposee) {
  const ou = etape(d);
  const lignes = [], boutons = [];
  const titre = (texte) => lignes.push(el("h3", {}, texte));
  const chiffre = (texte, ...suite) => lignes.push(el("p", { className: "comite-chiffre" }, el("strong", {}, texte), el("span", {}, ...suite)));
  const dit = (texte) => lignes.push(el("p", {}, texte));
  const bloque = () => sheet && !sheet.compte_valable && lignes.push(el("p", { className: "comite-souci" }, "L'e-mail ne peut pas partir : l'IBAN de la brocante manque dans le Google Sheet."));
  if (ou === "placer") {
    const notee = listeCodes(d.zone)[0];
    if (proposee) {
      const { choix, liste } = proposee, quoi = quoiEn(choix), prixPlace = euros(prixDe(d, proposee, choix));
      titre(liste ? choix.length > 1 ? "Places proposées" : "Place proposée" : "Zone proposée");
      if (liste) chiffre(enListe(choix), `${proposee.rue}, zone ${proposee.zone}`, el("br"), `${mesurePlaces(d, proposee, choix)}, ${prixPlace}`);
      else chiffre(`Zone ${proposee.zone}`, proposee.rue, el("br"), `${resteEn(proposee, proposee.libres)}, ${prixPlace}`);
      if (proposee.zone === notee) dit(`C'est la zone déjà notée. Il manque ${liste ? "le numéro de la place" : "le nombre de places"}.`);
      else if (zonesDemandees(d).length) dit(proposee.souhaitee ? "C'est une zone demandée." : "Il n'y a plus de place dans les zones demandées.");
      dit(liste ? `L'exposant demande ${mesure(d)}.` : `${raisonDuNombre(d)}.`);
      const enZone = liste ? "" : ` en zone ${proposee.zone}`;
      boutons.push(boutonPour(`Donner ${quoi}${enZone}`, (b) => agir(b, () => attribuer(d, proposee, choix), `${nomDe(d)} a ${quoi}${enZone}.`)));
    } else {
      titre("Aucune zone ne convient");
      dit(aListe() ? `Aucune place libre ne convient seule pour ${metres(d.facade)} m, ${joursDe(d).toLowerCase()}. Ouvrez le plan pour choisir vous-même.`
        : `Il faut ${enPlaces(combien(d))}, et aucune zone possible pour ce stand n'en a assez de libres. Le plan montre où il en reste.`);
    }
    if (notee && !zones.some((z) => z.zone === notee)) lignes.push(el("p", { className: "comite-souci" }, `La zone ${notee} n'existe pas dans la liste des zones.`));
    boutons.push(boutonPour(proposee ? aListe() ? "Choisir une autre place" : "Autre zone, ou autre nombre de places" : "Ouvrir le plan", () => versLaCarte(d), !proposee));
  }
  if (ou === "demander") {
    if (!montantValable(d.montant)) {
      const montant = estimer(d);
      titre("Le montant n'est pas fixé");
      if (montant == null) {
        dit("Le prix ne se calcule pas pour cette demande. Écrivez le montant vous-même.");
        boutons.push(boutonPour("Écrire le montant", () => { $("details", fiche).open = true; suivi.elements.montant.focus(); }));
      } else {
        chiffre(euros(montant), detailTarif(d));
        boutons.push(boutonPour(`Fixer à ${euros(montant)}`, (b) => agir(b, () => modifier(d, { montant }), "Montant enregistré.")));
      }
    } else {
      titre("Demander le paiement");
      chiffre(euros(d.recu > 0 ? d.reste : d.montant), d.recu > 0 ? `encore à payer sur ${euros(d.montant)}` : "L'exposant reçoit le montant, le QR code et la communication.");
      bloque();
      boutons.push(boutonPour("Voir l'e-mail et l'envoyer", (b) => ouvrirCourrier(b, d, "demande")));
      if (sheet) boutons.push(boutonPour("Déjà payé", () => ouvrirRecu(d), false));
    }
  }
  if (ou === "attendre") {
    const rappel = d.courriers?.rappel;
    titre("En attente du paiement");
    chiffre(euros(d.reste ?? d.montant), `demandés ${ilYA(joursDepuis(demandeeLe(d)))}, le ${jour(demandeeLe(d))}`, d.recu > 0 && el("br"), d.recu > 0 && `Déjà reçu : ${euros(d.recu)}`);
    if (rappel) dit(`Dernier rappel le ${jour(rappel.le)}.`);
    bloque();
    boutons.push(boutonPour("Noter le paiement reçu", () => ouvrirRecu(d)));
    boutons.push(boutonPour(sheet ? "Envoyer un rappel" : "Renvoyer la demande", (b) => ouvrirCourrier(b, d, sheet ? "rappel" : "demande"), false));
  }
  if (ou === "confirmer") {
    titre("Confirmer la place");
    chiffre(placeEn(d), `${euros(d.recu ?? d.montant)} reçus. Dites à l'exposant que sa place est réservée.`);
    if (d.paiement === "Trop payé") lignes.push(el("p", { className: "comite-souci" }, `L'exposant a payé ${euros(-d.reste)} de trop.`));
    boutons.push(boutonPour("Voir l'e-mail et l'envoyer", (b) => ouvrirCourrier(b, d, "confirmation")));
  }
  if (ou === "fini") {
    titre("Tout est en ordre");
    chiffre(placeEn(d), "Payé et confirmé. Il n'y a plus rien à faire.");
  }
  if (ou === "annulee") {
    titre("Demande annulée.");
    if (d.recu > 0) lignes.push(el("p", { className: "comite-souci" }, `${euros(d.recu)} à rembourser.`));
    boutons.push(boutonPour("Rétablir la demande", (b) => agir(b, () => modifier(d, { statut: "recu" }), "Demande rétablie."), false));
  }
  if (d.statut === "incomplet") lignes.unshift(el("p", { className: "comite-souci" }, "Dossier incomplet", d.note ? ` : ${d.note}` : "."));
  return [...lignes, boutons.length ? el("p", { className: "boutons" }, ...boutons) : ""];
}
/** Les quatre étapes en haut de la demande, avec ce qui est déjà fait. */
function cheminDe(d) {
  const rangs = { placer: 0, demander: 1, attendre: 2, confirmer: 3, fini: 4 };
  const ici = rangs[etape(d)];
  const confirmation = parti(d.courriers?.confirmation);
  return [
    ["Place", placeEn(d) || "à choisir"],
    ["Demande de paiement", demandeeLe(d) ? `envoyée le ${jourCourt(demandeeLe(d))}` : ici > 1 ? "pas nécessaire" : "à envoyer"],
    ["Paiement", ici > 2 ? euros(d.recu ?? d.montant) : d.recu > 0 ? `${euros(d.recu)} reçus` : "à recevoir"],
    ["Confirmation", ici > 3 ? confirmation ? `envoyée le ${jourCourt(confirmation)}` : "envoyée" : "à envoyer"],
  ].map(([nom, detail], i) => {
    const li = el("li", { className: i < ici ? "fait" : i === ici ? "ici" : "" }, el("span", {}, i < ici ? "✓" : String(i + 1)), el("div", {}, el("strong", {}, nom), el("small", {}, detail)));
    if (i === ici) li.setAttribute("aria-current", "step");
    return li;
  });
}

// ---------- Liste des demandes ----------
const filtre = (nom) => $(`.comite-liste [name="${nom}"]`).value;
const deLAnnee = () => demandes.filter((d) => !filtre("edition") || String(d.edition) === filtre("edition"));
function choisies() {
  // La communication d'un virement se cherche avec ou sans ses signes : +++261/2270/00155+++ ou 261227000185.
  const mots = simple(filtre("cherche").replace(/[+*]{3}|(?<=\d)\/(?=\d)/g, "")).split(/\s+/).filter(Boolean);
  const ordres = {
    // Dans « Paiement attendu », les plus vieilles demandes de paiement d'abord : ce sont les rappels à faire.
    priorite: etapeChoisie === "attendre" ? (a, b) => new Date(demandeeLe(a)) - new Date(demandeeLe(b)) : comparerPriorite,
    date: (a, b) => comparerArrivee(b, a),
    nom: (a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"),
  };
  return deLAnnee().filter((d) => {
    const texte = simple([d.numero, d.prenom, d.nom, d.localite, d.email, d.gsm, placeEn(d), saZone(d)?.rue ?? "", communication(d.numero).replace(/\D/g, "")].join(" "));
    return mots.every((m) => texte.includes(m))
      && (!etapeChoisie || etape(d) === etapeChoisie)
      && (!filtre("situation") || d.situation === filtre("situation"))
      && (!filtre("zone_demandee") || zonesDemandees(d).includes(filtre("zone_demandee")));
  }).sort(ordres[filtre("ordre")]);
}
const ligne = (...cases) => el("tr", {}, ...cases.map((c) => el("td", {}, ...[c].flat())));
const pastille = (d) => el("span", { className: `pastille pastille-${etape(d)}`, textContent: ETAPES[etape(d)] });
const boutonNom = (d) => el("button", { type: "button", className: "nom-demande", textContent: nomDe(d), onclick: () => ouvrir(d) });
const priorite = (d) => { const { rang: n, libelle } = prioriteInfo(d); return n > 9 ? "Priorité à arbitrer" : `Priorité ${n}, ${(r.types[d.situation]?.titre ?? libelle).toLowerCase()}`; };
/** Ce qui compte à chaque étape, à droite du nom. */
const repere = (d, places) => ({
  placer: () => places.get(d.numero) ? [`Zone ${places.get(d.numero).zone}`, "proposée"] : ["Aucune", "zone possible"],
  demander: () => [euros(d.recu > 0 ? d.reste : d.montant), placeEn(d)],
  attendre: () => [euros(d.reste ?? d.montant), ilYA(joursDepuis(demandeeLe(d)))],
  confirmer: () => [placeEn(d), `${euros(d.recu ?? d.montant)} reçus`],
  fini: () => [placeEn(d), "confirmée"],
})[etapeChoisie]?.();
function afficherDemandes() {
  const groupes = deLAnnee().reduce((g, d) => { (g[etape(d)] ??= []).push(d); return g; }, {});
  etapeChoisie ??= ["placer", "demander", "attendre", "confirmer"].find((nom) => groupes[nom]) ?? "";
  for (const b of $$("[data-etape]")) $("strong", b).textContent = b.dataset.etape ? groupes[b.dataset.etape]?.length ?? 0 : deLAnnee().length;
  marquerMenu();
  const lignes = choisies();
  if (!lignes.includes(ouverte)) ouverte = lignes[Math.min(rang, lignes.length - 1)] ?? null;
  rang = Math.max(0, lignes.indexOf(ouverte));
  visibles = Math.max(visibles, rang + 1);
  const places = etapeChoisie === "placer" || (ouverte && etape(ouverte) === "placer") ? propositions() : new Map();
  let groupe = "";
  $("[data-liste]").replaceChildren(...lignes.slice(0, visibles).flatMap((d) => {
    const [fort, faible] = repere(d, places) ?? [];
    const bouton = el("button", { type: "button", onclick: () => ouvrir(d) },
      el("span", {}, el("strong", {}, nomDe(d)), el("small", {}, taille(d))),
      fort ? el("span", { className: "repere" }, el("strong", {}, fort), el("small", {}, faible)) : pastille(d));
    bouton.dataset.numero = d.numero;
    const titre = etapeChoisie === "placer" && filtre("ordre") === "priorite" ? priorite(d) : "";
    const entete = titre && titre !== groupe ? [el("li", { className: "comite-groupe" }, titre)] : [];
    groupe = titre;
    return [...entete, el("li", {}, bouton)];
  }));
  $("[data-titre-liste]").textContent = TITRES[etapeChoisie];
  $(".vide").hidden = lignes.length > 0;
  $(".vide").textContent = filtre("cherche") || filtre("situation") || filtre("zone_demandee") ? VIDES[""] : VIDES[etapeChoisie];
  $("[data-exporter]").disabled = !lignes.length;
  $(".compte").textContent = `${lignes.length} ${lignes.length > 1 ? "demandes" : "demande"}`;
  $("[data-suite]").hidden = lignes.length <= visibles;
  afficherFiche(places);
}
function choisirEtape(nom) {
  etapeChoisie = nom;
  visibles = PAR_PAGE;
  rang = 0;
  ouverte = null;
  if (nom) $('[name="cherche"]').value = "";
  fermerFiche();
  afficherDemandes();
  afficherVue("demandes");
  $(".comite-liste").scrollTop = $(".comite-fiche").scrollTop = 0;
}

// ---------- Places ----------
const nombreVoulu = $("[data-nombre-voulu]");
function choisirDemande(numero) {
  demandeChoisie = numero;
  const d = parNumero(numero);
  zoneChoisie = (d && placee(d) && saZone(d).zone) || "";
  nombreVoulu.value = (d && (placesDe(d) || combien(d))) || 1;
  numeros = zoneChoisie ? numerosDe(d, saZone(d)).map((p) => p.code) : [];
  afficherPlaces();
}
/** Amène au milieu du plan la zone choisie, ou la première qui convient. */
function montrerSurLePlan() {
  const place = $(".emplacement-repere.selectionne") ?? $(".emplacement-repere.recommande"), vue = $(".plan-vue");
  if (!place) return;
  const a = place.getBoundingClientRect(), b = vue.getBoundingClientRect();
  vue.scrollBy({ left: a.left - b.left - b.width / 2, top: a.top - b.top - b.height / 2 });
}
function basculer(zone) {
  zoneChoisie = zoneChoisie === zone ? "" : zone;
  // La zone s'ouvre avec les places de la demande, ou avec celles qui conviennent le mieux.
  const d = parNumero(demandeChoisie), z = zones.find((x) => x.zone === zoneChoisie);
  numeros = !d || !z?.liste ? [] : placee(d) && saZone(d) === z ? numerosDe(d, z).map((p) => p.code) : choisirPlaces(d, z, demandes);
  afficherPlaces();
  $("[aria-pressed=true]", $("[data-numeros]"))?.scrollIntoView({ block: "nearest" });
}
/** Les places d'une zone, un côté de la rue par colonne. Sans demande choisie, la liste montre seulement qui est où. */
function afficherNumeros(z, d) {
  const boite = $("[data-numeros]");
  boite.hidden = !z?.liste;
  if (!z?.liste) return boite.replaceChildren();
  const qui = occupants(z, demandes, d?.jours, d?.numero), haut = $(".comite-cotes", boite)?.scrollTop ?? 0;
  const place = (p) => {
    const pris = qui.get(p.code), refus = d ? refusPlace(d, z, p, qui) : "";
    const infos = [`${metres(p.facade)} × ${metres(p.profondeur)} m`, pris ? pris.map((x) => x.nom + (x.jours === "deux_jours" ? "" : `, ${joursDe(x).toLowerCase()}`)).join(" et ") : !p.actif && "Pas disponible", p.remarque];
    const contenu = [el("strong", {}, p.code), ...infos.filter(Boolean).map((t) => el("small", {}, t))];
    if (!d) return el("li", { className: pris ? "prise" : p.actif ? "" : "bloquee" }, ...(pris ? [el("button", { type: "button", onclick: () => ouvrir(pris[0]) }, ...contenu)] : contenu));
    const bouton = el("button", { type: "button", disabled: Boolean(refus) && !numeros.includes(p.code), title: refus, onclick: () => {
      numeros = numeros.includes(p.code) ? numeros.filter((c) => c !== p.code) : [...placesParCode(z, numeros), p].sort(parNumeroDePlace).map((x) => x.code);
      afficherPlaces();
      $(`[data-numero="${p.code}"]`)?.focus({ preventScroll: true }); // la liste vient d'être redessinée
    } }, ...contenu);
    bouton.dataset.numero = p.code;
    bouton.setAttribute("aria-pressed", numeros.includes(p.code));
    return el("li", { className: pris ? "prise" : refus ? "bloquee" : "" }, bouton);
  };
  boite.replaceChildren(el("div", { className: "comite-cotes" }, ...cotesDe(z).map((c) => el("div", {}, el("h3", {}, c.nom), el("ul", {}, ...c.places.map(place))))));
  boite.firstChild.scrollTop = haut;
}
const occupantsDe = (z) => actives().filter((d) => placee(d) && saZone(d) === z).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
function afficherPlaces() {
  const vivantes = actives().sort(comparerPriorite);
  const d = vivantes.find((x) => x.numero === demandeChoisie);
  if (!d) demandeChoisie = "";
  const option = (x) => new Option(`${nomDe(x)}, ${taille(x)}`, x.numero);
  const groupe = (label, liste) => liste.length ? [el("optgroup", { label }, ...liste.map(option))] : [];
  const select = $("[data-choisir-demande]");
  select.replaceChildren(new Option("Choisir une demande…", ""), ...groupe("À placer", vivantes.filter((x) => !placee(x))), ...groupe("Déjà placées", vivantes.filter(placee)));
  select.value = demandeChoisie;

  const possibles = d ? zonesPossibles(d, zones, demandes, voulues(d), combien(d)) : [];
  const conseillees = new Set(possibles.map((z) => z.zone));
  // Avec une demande choisie, le reste se compte pour ses jours, sans elle-même.
  const reste = (z) => libres(z, demandes, d?.jours, d?.numero);
  $("[data-recommandations]").replaceChildren(...(zoneChoisie ? [] : possibles.slice(0, 3).map((z) =>
    el("button", { type: "button", onclick: () => basculer(z.zone) }, el("strong", {}, `Zone ${z.zone}`), el("span", {}, z.rue, el("small", {}, z.liste ? `${enListe(z.choix)}, ${mesurePlaces(d, z, z.choix)}, ${euros(prixDe(d, z, z.choix))}` : `${resteEn(z, z.libres)}, ${euros(prixDe(d, z, z.choix))}`))))));

  const ns = "http://www.w3.org/2000/svg", carte = $(".attribution-emplacements"), positions = JSON.parse(carte.dataset.positions);
  carte.replaceChildren(...zones.filter((z) => positions[z.zone]).map((z) => {
    const n = reste(z), g = document.createElementNS(ns, "g");
    g.classList.add("emplacement-repere", n > 0 ? "libre" : "occupe");
    if (zoneChoisie === z.zone) g.classList.add("selectionne");
    if (conseillees.has(z.zone)) g.classList.add("recommande");
    g.dataset.emplacement = z.zone;
    g.setAttribute("transform", `translate(${positions[z.zone].join(" ")})`);
    g.setAttribute("role", "button");
    g.setAttribute("tabindex", "0");
    const etat = `Zone ${z.zone}, ${z.rue}, ${resteEn(z, n)}${zoneChoisie === z.zone ? ", choisie" : ""}`;
    g.setAttribute("aria-label", etat);
    const rond = document.createElementNS(ns, "circle"), lettre = document.createElementNS(ns, "text"), compte = document.createElementNS(ns, "text"), bulle = document.createElementNS(ns, "title");
    rond.setAttribute("r", "52");
    lettre.setAttribute("dy", "-.05em");
    lettre.textContent = z.zone;
    compte.setAttribute("dy", "1em");
    compte.classList.add("compte-zone");
    compte.textContent = z.places == null ? "?" : String(Math.max(0, n));
    bulle.textContent = etat;
    g.append(rond, lettre, compte, bulle);
    return g;
  }));

  $("[data-liste-officielle]").hidden = sheet?.liste_places === undefined;
  $("[data-liste-date]").textContent = sheet?.liste_places ? `Liste enregistrée le ${jour(sheet.liste_places)}.` : "Aucune liste officielle n'est encore enregistrée.";
  $("[data-nombre-places]").textContent = enPlaces(zones.reduce((n, z) => n + (z.places ?? 0), 0));
  $("[data-inventaire]").replaceChildren(...zones.map((z) => {
    const qui = occupantsDe(z);
    return ligne([el("button", { type: "button", className: "nom-demande", textContent: `Zone ${z.zone}`, onclick: () => { if (zoneChoisie !== z.zone) basculer(z.zone); $(".comite-choix").scrollIntoView({ block: "center" }); } }), estChapiteau(z) && el("small", {}, "Sous chapiteau")],
      [z.rue, el("small", {}, resteEn(z, libres(z, demandes)))],
      qui.length ? el("ul", { className: "comite-occupants" }, ...qui.map((x) => el("li", {}, boutonNom(x), (z.liste || placesDe(x) > 1 || x.jours !== "deux_jours") && el("small", {}, [z.liste ? placeEn(x) : placesDe(x) > 1 && enPlaces(placesDe(x)), x.jours !== "deux_jours" && joursDe(x)].filter(Boolean).join(", "))))) : "Personne");
  }));

  const z = zones.find((x) => x.zone === zoneChoisie), choix = z?.liste ? numeros : Number(nombreVoulu.value);
  const souci = d && z ? empechement(d, z, choix, demandes) : "";
  const pareil = d && z && placee(d) && saZone(d) === z && (z.liste ? numerosDe(d, z).map((p) => p.code).sort().join() === [...numeros].sort().join() : placesDe(d) === choix);
  $("[data-nombre-wrap]").hidden = !d || !z || Boolean(z.liste);
  afficherNumeros(z, d);
  const valider = $("[data-valider-attribution]");
  valider.hidden = !d || !z || pareil;
  valider.disabled = Boolean(souci);
  valider.textContent = z?.liste ? numeros.length ? `Donner ${quoiEn(numeros)}` : "Choisissez une place" : `Donner ${quoiEn(choix)} en zone ${z?.zone}`;
  const etat = $("[data-attribution-etat]");
  if (z && !d) {
    const qui = occupantsDe(z);
    etat.replaceChildren(`Zone ${z.zone}, ${z.rue} : ${resteEn(z, reste(z))}.`, qui.length ? " Avec " : "", ...qui.flatMap((x, i) => [i ? ", " : "", boutonNom(x)]), qui.length ? "." : "");
  } else etat.textContent = !d ? "Choisissez une demande, ou cliquez sur une zone pour voir qui s'y trouve."
    : !z ? possibles.length ? `${aListe() ? `L'exposant demande ${mesure(d)}` : raisonDuNombre(d)}. Prenez une de ces zones, ou cliquez sur le plan.` : aListe() ? "Aucune place libre ne convient seule. Cliquez sur une zone pour choisir vous-même." : "Aucune zone ne convient : celles qui sont possibles pour ce stand n'ont pas assez de places libres."
    : z.liste ? pareil ? `${nomDe(d)} a déjà ${quoiEn(numeros)}. Choisissez d'autres places, ou une autre zone.`
      : !numeros.length ? `Zone ${z.zone}, ${z.rue} : ${resteEn(z, reste(z))}. Choisissez une ou plusieurs places. L'exposant demande ${mesure(d)}.`
      : souci ? `${souci}.` : `${enListe(numeros)} : ${mesurePlaces(d, z, numeros)}, ${euros(prixDe(d, z, numeros))}. L'exposant demande ${mesure(d)}.${numeros.some((c) => z.liste.find((p) => p.code === c)?.aVerifier) ? " Lisez la remarque de cette place." : ""}`
    : pareil ? `${nomDe(d)} a déjà ${enPlaces(choix)} en zone ${z.zone}. Changez le nombre, ou cliquez sur une autre zone.`
    : souci ? `${souci}.` : `Zone ${z.zone}, ${z.rue} : ${resteEn(z, reste(z))}. Prix : ${euros(prixDe(d, z, choix))}.`;
}

// ---------- Places vendues ----------
const recuDe = (d) => d.recu ?? (estPayee(d) ? d.montant ?? 0 : 0);
const resteDe = (d) => Math.max(0, (d.montant ?? 0) - recuDe(d));
/** Toutes les demandes placées, zone par zone. */
const vendues = () => deLAnnee().filter((d) => d.statut !== "annule" && placee(d)).sort((a, b) => saZone(a).zone.localeCompare(saZone(b).zone) || a.nom.localeCompare(b.nom, "fr"));
const nombreDe = (liste) => liste.reduce((n, d) => n + placesDe(d), 0);
/** « 7 sur 140 », ou « 7 » tant que le nombre de places d'une zone manque. */
const surTout = (n) => zones.length && zones.every((z) => z.places != null) ? `${n} sur ${zones.reduce((t, z) => t + z.places, 0)}` : String(n);
const tri = (nom) => $(`[data-tri="${nom}"]`).value;
const venduesChoisies = () => vendues().filter((d) => (!tri("paiement") || (tri("paiement") === "paye") === estPayee(d)) && (!tri("zone") || saZone(d).zone === tri("zone")));
function afficherVendu() {
  const choix = $('[data-tri="zone"]'), avant = choix.value;
  const presentes = [...new Set(vendues().map((d) => saZone(d).zone))].sort();
  choix.replaceChildren(new Option("Toutes", ""), ...presentes.map((z) => new Option(z, z, false, z === avant)));
  const liste = venduesChoisies(), somme = (valeur) => euros(liste.reduce((total, d) => total + valeur(d), 0));
  const filtree = tri("zone") || tri("paiement");
  $('[data-vendu="places"]').textContent = filtree ? nombreDe(liste) : surTout(nombreDe(liste));
  $('[data-vendu="total"]').textContent = somme((d) => d.montant ?? 0);
  $('[data-vendu="recu"]').textContent = somme(recuDe);
  $('[data-vendu="reste"]').textContent = somme(resteDe);
  $("[data-liste-vendu]").replaceChildren(...liste.map((d) => ligne(
    [el("strong", {}, placeEn(d)), el("small", {}, saZone(d).rue)],
    [boutonNom(d), el("small", {}, taille(d))], d.montant == null ? "À fixer" : euros(d.montant),
    [el("span", { className: `pastille pastille-${estPayee(d) ? "confirmer" : "attendre"}` }, estPayee(d) ? "Payé" : recuDe(d) > 0 ? "En partie" : "Pas encore"), !estPayee(d) && recuDe(d) > 0 && el("small", {}, `Reste ${euros(resteDe(d))}`)])));
  const rien = $("[data-rien-vendu]");
  rien.hidden = liste.length > 0;
  rien.textContent = filtree ? "Aucune place ne correspond." : "Aucune place n'est encore donnée.";
  $("[data-exporter-vendu]").disabled = !liste.length;
}

// ---------- Paiements ----------
function afficherPaiements() {
  const suivies = demandes.filter((d) => (d.statut !== "annule" && placee(d) && d.montant != null) || d.recu > 0);
  const somme = (valeur) => euros(suivies.reduce((total, d) => total + valeur(d), 0));
  $('[data-total="recu"]').textContent = somme(recuDe);
  $('[data-total="reste"]').textContent = somme((d) => d.statut === "annule" ? 0 : Math.max(0, (d.montant ?? 0) - recuDe(d)));
  const aRembourser = demandes.filter((d) => d.statut === "annule" ? d.recu > 0 : d.reste < 0);
  $("[data-rembourser]").hidden = !aRembourser.length;
  $("[data-rembourser] tbody").replaceChildren(...aRembourser.map((d) =>
    ligne([boutonNom(d), el("small", {}, d.statut === "annule" ? "Demande annulée" : "A trop payé")], euros(d.statut === "annule" ? d.recu : -d.reste))));
  $("[data-releve]").hidden = !sheet;
  $("[data-a-classer]").hidden = !operations.length;
  $("[data-operations]").replaceChildren(...operations.map((o) => {
    // Le classeur cite parfois une seule demande possible dans sa remarque : elle est choisie d'avance.
    const cites = [...new Set(o.remarque.match(/\d{6}-\d{3,}/g))];
    const probable = o.numero || (cites.length === 1 ? cites[0] : "");
    const select = el("select", { ariaLabel: "Demande payée par ce virement" }, new Option("Choisir une demande…", ""),
      ...actives().sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((d) => new Option(`${nomDe(d)}, ${d.numero}, ${d.montant == null ? "montant à fixer" : `reste ${euros(d.reste)}`}`, d.numero, false, d.numero === probable)));
    return el("li", {},
      el("div", {}, el("h3", {}, `${euros(o.montant)}, ${o.de || "sans nom"}`), el("p", {}, `${o.date ? `Le ${jour(o.date)}. ` : ""}${o.communication}`), o.remarque && el("p", {}, o.remarque)),
      el("div", {}, select, el("p", { className: "boutons" }, boutonPour("C'est ce paiement", (b) => select.value ? agir(b, () => serveur.classer(o.id, select.value), "Paiement vérifié.") : select.focus()))));
  }));
}
/** Un fichier CSV vient souvent d'Excel, avec un ancien codage des accents. */
async function lireTexte(fichier) {
  const octets = await fichier.arrayBuffer(), texte = new TextDecoder("utf-8").decode(octets);
  return texte.includes("\ufffd") ? new TextDecoder("windows-1252").decode(octets) : texte;
}
$("[data-fichier-releve]").addEventListener("change", async (e) => {
  const [fichier] = e.target.files;
  if (!fichier) return;
  const bilan = $("[data-bilan]");
  bilan.hidden = false;
  bilan.textContent = "Lecture du relevé…";
  e.target.disabled = true;
  erreur.textContent = "";
  try {
    const reponse = await serveur.releve(await lireTexte(fichier), fichier.name.slice(0, 100));
    bilan.textContent = reponse.bilan;
    recevoir(reponse.etat);
  } catch (x) {
    bilan.hidden = true;
    if (x.code === 401) deconnecter("Votre session est terminée. Reconnectez-vous, puis redonnez le relevé.");
    else erreur.textContent = `Le relevé n'a pas été lu. ${x.message}`;
  }
  e.target.disabled = false;
  e.target.value = "";
});

// ---------- Liste officielle des places ----------
$("[data-fichier-places]").addEventListener("change", async (e) => {
  const [fichier] = e.target.files;
  if (!fichier) return;
  const bilan = $("[data-bilan-places]");
  bilan.hidden = false;
  bilan.textContent = "Enregistrement des places… Cela peut prendre une demi-minute.";
  e.target.disabled = true;
  erreur.textContent = "";
  try {
    const reponse = await serveur.importerPlaces(await lireTexte(fichier));
    bilan.textContent = reponse.bilan;
    zoneChoisie = "";
    numeros = [];
    recevoir(reponse.etat);
  } catch (x) {
    bilan.textContent = `La liste n'a pas été enregistrée. ${x.message}`;
    if (x.code === 401) deconnecter("Votre session est terminée. Reconnectez-vous, puis redonnez la liste.");
  }
  e.target.disabled = false;
  e.target.value = "";
});

// ---------- Fiche ----------
const etroit = matchMedia("(max-width: 899px)");
/** Ouvre une demande dans la liste où elle se trouve. Sur un téléphone, elle prend tout l'écran. */
function ouvrir(d) {
  if (!d) return;
  $("details", fiche).open = false;
  $(".erreur", fiche).textContent = "";
  ouverte = d;
  if (etapeChoisie && etape(d) !== etapeChoisie) etapeChoisie = "";
  if (!choisies().includes(d)) {
    for (const nom of ["cherche", "situation", "zone_demandee"]) $(`.comite-liste [name="${nom}"]`).value = "";
    $('.comite-liste [name="edition"]').value = d.edition;
  }
  afficherDemandes();
  afficherVue("demandes");
  if (!contenu.classList.contains("fiche-ouverte")) {
    contenu.classList.add("fiche-ouverte");
    if (etroit.matches) history.pushState({ fiche: true }, "");
  }
  fiche.scrollTop = 0;
  if (etroit.matches) { scrollTo(0, 0); $("h2", fiche).focus(); } else $(`[data-numero="${d.numero}"]`)?.focus();
}
/** Sur un téléphone, revient à la liste. */
function fermerFiche() {
  contenu.classList.remove("fiche-ouverte");
  if (history.state?.fiche) history.back();
}
addEventListener("popstate", () => contenu.classList.remove("fiche-ouverte"));
function afficherFiche(places) {
  const d = ouverte;
  $("[data-fiche-pleine]").hidden = !d;
  $("[data-fiche-vide]").hidden = Boolean(d);
  for (const b of $$("[data-numero]")) { if (b.dataset.numero === d?.numero) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }
  if (!d) return viderFiche();
  $("h2", fiche).textContent = nomDe(d);
  $("[data-sous-titre]", fiche).textContent = `Demande ${d.numero}${d.recue_le ? `, reçue le ${jour(d.recue_le)}` : ""}`;
  $("[data-chemin]", fiche).replaceChildren(...(etape(d) === "annulee" ? [] : cheminDe(d)));
  $("[data-suite-fiche]", fiche).replaceChildren(...suiteDe(d, places.get(d.numero)));
  const lien = (href, textContent) => el("a", { href, textContent });
  const { libelle, detail } = prioriteInfo(d);
  const groupes = [
    ["Le stand", [
      ["Taille", mesure(d)], ["Jours", joursDe(d)],
      ["Vend", [r.genres[d.genre], d.collections].filter(Boolean).join(" : ")],
      ["Zones voulues", zonesDemandees(d).join(", ") || d.circuits], ["Endroit voulu", d.emplacements_souhaites],
      ["Laissez-passer", d.laissez_passer != null && String(d.laissez_passer)],
      ["Priorité", `${prioriteInfo(d).rang > 9 ? libelle : priorite(d)}. ${detail}`],
      ["Remarque", d.remarque], ["Note du comité", d.note],
    ]],
    ["L'exposant", [
      ["GSM", d.gsm && lien(`tel:${d.gsm.replace(/[^\d+]/g, "")}`, d.gsm)], ["Téléphone", d.telephone],
      ["E-mail", lien(`mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(`Brocante de Temploux, demande ${d.numero}`)}`, d.email)],
      ["Adresse", `${[d.rue, d.numero_maison].filter(Boolean).join(" ")}, ${d.code_postal} ${d.localite}`], ["TVA", d.tva],
    ]],
    ["L'argent", [
      ["Montant", d.montant != null && `${euros(d.montant)}${d.recu > 0 ? `, reçu ${euros(d.recu)}` : ""}`],
      ["Communication", communication(d.numero)], ["Payé le", d.paye_le && jour(d.paye_le)],
    ]],
  ];
  $("[data-details]", fiche).replaceChildren(...groupes.map(([titre, infos]) => el("section", {}, el("h3", {}, titre),
    el("dl", {}, ...infos.filter(([, v]) => v).flatMap(([nom, v]) => [el("dt", { textContent: nom }), el("dd", {}, v)])))));
  if (sheet?.dossiers) $("[data-details]", fiche).append(el("section", {}, el("h3", {}, "Ses documents"),
    d.dossier?.documents.length ? el("ul", { className: "comite-documents" }, ...d.dossier.documents.map((nom) => el("li", {}, nom))) : el("p", {}, d.dossier ? "Le dossier est vide pour l'instant." : "Cette demande n'a pas encore de dossier."),
    el("p", { className: "boutons" }, d.dossier && el("a", { className: "bouton petit clair", href: d.dossier.lien, target: "_blank", rel: "noopener", textContent: "Ouvrir le dossier Drive" }),
      // Une demande reçue avant les dossiers n'y a pas son formulaire : la page le refait à partir des réponses.
      !d.dossier?.documents.some((nom) => nom.startsWith("Demande de stand")) && boutonPour(d.dossier ? "Y ajouter le formulaire" : "Créer son dossier", (b) => agir(b, async () => serveur.ranger(d.numero, await formulairePdf(d)), "Dossier complété."), false))));
  // Avec le Google Sheet, « Payé » vient de l'argent reçu, pas d'un choix à la main.
  for (const o of suivi.elements.statut.options) o.hidden = o.disabled = Boolean(sheet) && ["paye", "place"].includes(o.value) && d.statut !== o.value;
  for (const nom of ["situation", "statut", "montant", "note"]) suivi.elements[nom].value = d[nom] ?? "";
  $("#estime").textContent = detailTarif(d);
  $("[data-liberer]", fiche).hidden = !d.emplacement && !d.zone;
  $("[data-annuler-recu]", fiche).hidden = !d.note_page;
  $("[data-annuler-demande]", fiche).hidden = d.statut === "annule";
}
/** Rien de personnel ne reste dans la page quand aucune demande n'est ouverte. */
function viderFiche() {
  for (const bloc of [$("h2", fiche), $("[data-sous-titre]"), $("[data-chemin]"), $("[data-suite-fiche]"), $("[data-details]"), $("#estime")]) bloc.replaceChildren();
  suivi.reset();
}
suivi.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(suivi));
  // Seuls les champs changés partent, pour ne pas écraser le travail d'un collègue.
  const valeurs = { ...v, montant: v.montant === "" ? null : Number(v.montant) };
  if (valeurs.statut === "paye" && ouverte.statut !== "paye") valeurs.paye_le = aujourdhui();
  const changements = Object.fromEntries(Object.entries(valeurs).filter(([nom, x]) => x !== (ouverte[nom] ?? (nom === "montant" ? null : ""))));
  if (!Object.keys(changements).length) { $("details", fiche).open = false; return; }
  if (await agir($("[type=submit]", suivi), () => modifier(ouverte, changements), "Modification enregistrée.")) $("details", fiche).open = false;
});
$("[data-liberer]").addEventListener("click", (e) => {
  if (demandeeLe(ouverte) && !confirm("Le paiement de cette place a déjà été demandé. Retirer la place quand même ?")) return;
  agir(e.target, () => modifier(ouverte, { zone: "", emplacement: "", montant: null, ...(ouverte.statut !== "incomplet" && { statut: "recu" }) }), "Place retirée.");
});
$("[data-annuler-recu]").addEventListener("click", (e) => {
  if (confirm("Effacer le dernier paiement noté par le comité pour cette demande ?")) agir(e.target, () => serveur.annulerRecu(ouverte.numero), "Paiement effacé.");
});
$("[data-annuler-demande]").addEventListener("click", (e) => {
  if (confirm(`Annuler la demande de ${nomDe(ouverte)} ? Sa place redevient libre. Vous pourrez la rétablir.`)) agir(e.target, () => modifier(ouverte, { statut: "annule" }), "Demande annulée");
});
$("[data-supprimer]").addEventListener("click", async (e) => {
  if (!confirm(`Effacer pour toujours la demande ${ouverte.numero} de ${nomDe(ouverte)} ? Pour un désistement, choisissez plutôt « Annuler la demande ».${ouverte.dossier ? " Son dossier Drive ira à la corbeille." : ""}`)) return;
  await agir(e.target, () => serveur.supprimer(ouverte.numero), "Demande effacée.");
});
const formulairePdf = async (d) => (await import("./pdf-stand.js")).remplirPdf(d, pdf[d.langue]);
$("[data-pdf]").addEventListener("click", (e) => agir(e.target, async () => {
  telecharger(await formulairePdf(ouverte));
  return false;
}));
function telecharger(fichier) {
  const lien = el("a", { href: URL.createObjectURL(fichier), download: fichier.name });
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
}

// ---------- E-mails ----------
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
/** Avec Baserow, la confirmation part en texte simple de la messagerie du comité. */
const mailConfirmation = (d) => ({
  objet: `Brocante de Temploux : paiement reçu et place confirmée, demande ${d.numero}`,
  texte: `Bonjour ${d.prenom},\n\nNous avons bien reçu votre paiement pour la Brocante de Temploux. Votre place est réservée : zone ${d.zone}, ${saZone(d)?.rue}.\n\nÀ bientôt,\nLe comité de la Brocante de Temploux`,
});

let envoi = null; // { d, type, mail } : l'e-mail montré dans la fenêtre
/** Montre l'e-mail avant tout envoi. */
async function ouvrirCourrier(bouton, d, type) {
  const automatique = sheet || (r.envoi_automatique && type === "demande");
  envoi = { d, type, automatique };
  const pret = $("[data-courrier-pret]", courrier), attente = $("[data-prepare]", courrier), envoyer = $("[data-courrier-envoyer]", courrier);
  $("h2", courrier).textContent = COURRIERS[type].titre;
  $(".erreur", courrier).textContent = "";
  pret.hidden = true;
  attente.hidden = !sheet;
  courrier.showModal();
  try {
    const mail = sheet ? await serveur.voirCourrier(d.numero, type) : type === "confirmation" ? mailConfirmation(d) : mailPaiement(d);
    if (envoi?.d !== d || envoi.type !== type) return; // la fenêtre montre déjà autre chose
    envoi.mail = mail;
    const bloque = sheet && type !== "confirmation" && !sheet.compte_valable;
    $("[data-courrier-a]", courrier).textContent = d.email;
    $("[data-courrier-objet]", courrier).textContent = mail.objet;
    $(".apercu-mail", courrier).srcdoc = mail.html ?? `<pre style="font:16px/1.6 sans-serif;white-space:pre-wrap">${mail.texte.replace(/[&<]/g, (c) => c === "&" ? "&amp;" : "&lt;")}</pre>`;
    envoyer.textContent = automatique ? "Envoyer" : "Ouvrir dans ma messagerie";
    envoyer.disabled = bloque;
    $("[data-courrier-fait]", courrier).hidden = Boolean(automatique);
    $("[data-courrier-aide]", courrier).textContent = bloque ? "L'envoi est bloqué : le compte bancaire de la brocante manque encore."
      : automatique ? "" : type === "demande" ? "L'e-mail est copié et le PDF se télécharge. Dans votre messagerie : collez (⌘ V ou Ctrl + V), joignez le PDF, envoyez. Puis cliquez sur « C'est envoyé »." : "Votre messagerie s'ouvre avec le message prêt. Envoyez-le, puis cliquez sur « C'est envoyé ».";
    pret.hidden = false;
  } catch (e) {
    if (e.code === 401) deconnecter("Votre session est terminée. Reconnectez-vous.");
    else $(".erreur", courrier).textContent = `L'e-mail n'a pas pu être préparé. ${e.message}`;
  }
  attente.hidden = true;
}
$("[data-courrier-envoyer]").addEventListener("click", async (e) => {
  const { d, type, mail, automatique } = envoi;
  if (sheet) {
    if (await agir(e.target, () => serveur.courrier(d.numero, type), COURRIERS[type].fait)) courrier.close();
    return;
  }
  const fait = await agir(e.target, async () => {
    if (type === "demande" && d.statut !== "a_payer") await modifier(d, { statut: "a_payer" });
    if (automatique) {
      if (!await serveur.envoyerPaiement(d.numero, { ...mail, fichier: await pdfPaiement(d) })) throw new Error("Le serveur n'est pas encore réglé pour envoyer des e-mails.");
      return;
    }
    let copie = false;
    if (mail.html) {
      // Un site ne peut ouvrir la messagerie qu'avec du texte simple : l'e-mail mis en forme se colle.
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([mail.html], { type: "text/html" }), "text/plain": new Blob([mail.texte], { type: "text/plain" }) })]);
        copie = true;
      } catch { /* le texte simple sera déjà dans le message */ }
      telecharger(await pdfPaiement(d));
    }
    location.href = `mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(mail.objet)}${copie ? "" : `&body=${encodeURIComponent(mail.texte.replace(/\n/g, "\r\n"))}`}`;
  });
  if (fait && automatique) { courrier.close(); dire(COURRIERS[type].fait); }
});
$("[data-courrier-fait]").addEventListener("click", async (e) => {
  const { d, type } = envoi;
  const changements = type === "confirmation" ? { statut: "place" } : { statut: "a_payer", paiement_demande_le: aujourdhui() };
  if (await agir(e.target, () => modifier(d, changements), COURRIERS[type].fait)) courrier.close();
});

// ---------- Paiement reçu ----------
function ouvrirRecu(d) {
  const f = $("form", recu);
  recu.dataset.numero = d.numero;
  $("[data-recu-qui]", recu).textContent = `${nomDe(d)}, demande ${d.numero}. ${euros(d.reste ?? d.montant)} attendus.`;
  $(".erreur", recu).textContent = "";
  f.reset();
  f.elements.montant.value = d.reste ?? d.montant;
  f.elements.date.value = f.elements.date.max = aujourdhui();
  for (const bloc of $$("[data-seulement-sheet]", recu)) bloc.hidden = !sheet;
  recu.showModal();
}
$("form", recu).addEventListener("submit", async (e) => {
  e.preventDefault();
  const { montant, date, moyen } = Object.fromEntries(new FormData(e.target));
  const numero = recu.dataset.numero;
  if (await agir($("[type=submit]", recu), () => sheet ? serveur.recu(numero, { montant: Number(montant), date, moyen })
    : serveur.modifier(numero, { statut: "paye", paye_le: date }), "Paiement enregistré.")) recu.close();
});

// ---------- Export Excel ----------
const heureExcel = (d) => { // Excel ne connaît pas les fuseaux : on lui donne l'heure affichée ici.
  const t = new Date(d);
  return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds()));
};
const COLONNES = [
  ["Numéro", 13, (d) => d.numero], ["Reçue le", 17, (d) => heureExcel(d.recue_le), "dd/mm/yyyy hh:mm"], ["Année", 8, (d) => d.edition],
  ["Statut", 12, (d) => r.statuts[d.statut]], ["Étape", 24, (d) => ETAPES[etape(d)]], ["Type", 21, (d) => r.types[d.situation]?.titre], ["Priorité", 30, (d) => prioriteInfo(d).libelle],
  ["Nom", 18, (d) => d.nom], ["Prénom", 16, (d) => d.prenom], ["Rue", 26, (d) => d.rue], ["N°", 8, (d) => d.numero_maison],
  ["Code postal", 12, (d) => d.code_postal], ["Localité", 18, (d) => d.localite], ["GSM", 17, (d) => d.gsm], ["Téléphone", 17, (d) => d.telephone],
  ["E-mail", 28, (d) => d.email], ["TVA", 18, (d) => d.tva], ["Langue", 8, (d) => d.langue.toUpperCase()],
  ["Vend", 13, (d) => r.genres[d.genre]], ["Collections", 28, (d) => d.collections], ["Jours", 12, (d) => r.jours[d.jours]],
  ["Façade (m)", 11, (d) => d.facade], ["Profondeur (m)", 14, (d) => d.profondeur], ["Surface (m²)", 12, (d) => d.facade * d.profondeur],
  ["Zones voulues", 14, (d) => d.circuits], ["Endroit voulu", 26, (d) => d.emplacements_souhaites], ["Zone", 7, (d) => d.zone], ["Places", 8, (d) => placesDe(d) || null], ["Numéros", 18, numerosEn],
  ["Laissez-passer", 14, (d) => d.laissez_passer], ["Estimation (€)", 14, (d) => estimer(d), "#,##0.00"], ["Montant (€)", 12, (d) => d.montant, "#,##0.00"], ["Reçu (€)", 12, (d) => d.recu, "#,##0.00"], ["Communication", 22, (d) => communication(d.numero)],
  ["Paiement demandé le", 19, (d) => demandeeLe(d) && new Date(demandeeLe(d)), "dd/mm/yyyy"], ["Payé le", 12, (d) => d.paye_le && new Date(d.paye_le), "dd/mm/yyyy"],
  ["Remarques", 40, (d) => d.remarque], ["Note du comité", 40, (d) => d.note],
];
const COLONNES_VENDU = [
  ["Zone", 7, (d) => d.zone], ["Rue", 36, (d) => saZone(d).rue], ["Places", 8, placesDe], ["Numéros", 18, numerosEn], ["Numéro", 13, (d) => d.numero], ["Nom", 18, (d) => d.nom], ["Prénom", 16, (d) => d.prenom],
  ["GSM", 17, (d) => d.gsm], ["E-mail", 28, (d) => d.email], ["Jours", 12, (d) => r.jours[d.jours]], ["Façade (m)", 11, (d) => d.facade], ["Profondeur (m)", 14, (d) => d.profondeur],
  ["Prix (€)", 12, (d) => d.montant, "#,##0.00"], ["Reçu (€)", 12, recuDe, "#,##0.00"], ["Reste (€)", 12, resteDe, "#,##0.00"], ["Étape", 24, (d) => ETAPES[etape(d)]], ["Dossier Drive", 60, (d) => d.dossier?.lien],
];
async function exporter(colonnes = COLONNES, choix = choisies(), titre = "reservations", feuille = "Réservations") {
  if (!window.writeXlsxFile) await new Promise((ok, non) => {
    document.head.append(Object.assign(document.createElement("script"), { src: new URL("write-excel-file.min.js", import.meta.url), onload: ok, onerror: non }));
  });
  const entete = colonnes.map(([value]) => ({ value, fontWeight: "bold", textColor: "#ffffff", backgroundColor: "#2b1b33" }));
  const lignes = choix.map((d) => colonnes.map(([, , lire, format]) => {
    const value = lire(d);
    return value === "" || value == null ? null : { value, type: value.constructor, ...(format && { format }) };
  }));
  const jour = new Intl.DateTimeFormat("sv-SE").format(new Date());
  await window.writeXlsxFile([entete, ...lignes], {
    sheet: feuille, columns: colonnes.map(([, width]) => ({ width })), stickyRowsCount: 1,
    autoFilter: { from: { row: 1, column: 1 }, to: { row: lignes.length + 1, column: colonnes.length } },
  }).toFile(`${titre}-temploux-${filtre("edition")}-au-${jour}.xlsx`);
}

// ---------- Vue d'ensemble ----------
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const SAUVEGARDE_MAX = 48; // heures : au-delà, la page prévient
/** Une ligne « à faire » : ce qu'il faut faire, le détail, et un clic pour y aller. */
const aFaire = (n, titre, detail, aller, presse = false) => n ? [el("li", {}, el("button", { type: "button", className: presse ? "presse" : "", onclick: aller },
  el("strong", {}, String(n)), el("span", {}, el("b", {}, titre), el("small", {}, detail))))] : [];
function afficherAccueil() {
  const parEtape = Object.groupBy ? Object.groupBy(deLAnnee(), etape) : deLAnnee().reduce((g, d) => { (g[etape(d)] ??= []).push(d); return g; }, {});
  const { placer = [], demander = [], attendre = [], confirmer = [] } = parEtape;
  const ancienne = (liste, date) => [...liste].sort((a, b) => new Date(date(a)) - new Date(date(b)))[0];
  const depuis = (liste, date) => { const d = ancienne(liste.filter(date), date); return d ? `La plus ancienne : ${nomDe(d)}, ${ilYA(joursDepuis(date(d)))}` : ""; };
  const relance = (d) => [demandeeLe(d), parti(d.courriers?.rappel)].filter(Boolean).sort().at(-1);
  const enRetard = attendre.filter((d) => joursDepuis(relance(d)) >= (sheet?.jours_rappel ?? 14));
  const rembourser = demandes.filter((d) => d.statut === "annule" ? d.recu > 0 : d.reste < 0);
  const somme = (liste, valeur) => euros(liste.reduce((t, d) => t + valeur(d), 0));
  const vers = (nom) => () => { afficherVue(nom); scrollTo(0, 0); };
  const etapeVers = (nom) => () => { $('[name="cherche"]').value = ""; choisirEtape(nom); scrollTo(0, 0); };
  const manque = equipe.manque(), nouveaux = (benevoles ?? []).filter((b) => b.statut === "nouveau");
  const lignes = [
    ...aFaire(placer.length, "Choisir une place", depuis(placer, (d) => d.recue_le), etapeVers("placer")),
    ...aFaire(demander.length, "Demander le paiement", somme(demander, resteDe), etapeVers("demander")),
    ...aFaire(enRetard.length, "Envoyer un rappel", `Paiement attendu depuis au moins ${sheet?.jours_rappel ?? 14} jours, ${somme(enRetard, resteDe)}`, etapeVers("attendre"), true),
    ...aFaire(confirmer.length, "Confirmer la place", "Le paiement est arrivé. L'exposant attend sa confirmation.", etapeVers("confirmer")),
    ...aFaire(operations.length, "Vérifier un virement", "La page n'a pas trouvé seule la demande qu'il paie.", vers("paiements")),
    ...aFaire(rembourser.length, "Rembourser un exposant", somme(rembourser, (d) => d.statut === "annule" ? d.recu : -d.reste), vers("paiements")),
    ...aFaire(nouveaux.length, "Contacter un bénévole", nouveaux.slice(0, 3).map((b) => equipe.nom(b)).join(", "), vers("benevoles")),
    ...aFaire(manque.postes, "Trouver des bénévoles", `Postes libres dans ${pluriel(manque.taches, "tâche")}`, vers("benevoles")),
  ];
  $("[data-a-faire]").replaceChildren(...lignes);
  $("[data-rien-a-faire]").hidden = lignes.length > 0;

  const reste = Math.round((Date.parse(samedi) - Date.parse(aujourdhui())) / 864e5);
  const numero = (v) => Number(v.slice(8, 10));
  $("[data-dates]").textContent = `Brocante des ${numero(samedi)} et ${numero(dimanche)} ${new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(samedi))}${reste > 0 ? `, dans ${pluriel(reste, "jour")}` : ""}`;

  const heures = sheet?.sauvegarde_le ? (Date.now() - Date.parse(sheet.sauvegarde_le)) / 36e5 : Infinity;
  const alertes = [];
  if (sheet && !sheet.compte_valable) alertes.push([el("strong", {}, "Les e-mails de paiement sont bloqués."), " Écrivez l'IBAN de la brocante dans l'onglet Paramètres du Google Sheet."]);
  if (sheet && benevoles && heures > SAUVEGARDE_MAX) alertes.push(heures === Infinity
    ? [el("strong", {}, "Les sauvegardes ne sont pas activées."), " Dans le Google Sheet, ouvrez le menu Brocante, puis « Dossiers Drive et sauvegardes »."]
    : [el("strong", {}, `Aucune sauvegarde depuis le ${jour(sheet.sauvegarde_le)}.`), " Dans le Google Sheet, relancez le menu Brocante, puis « Dossiers Drive et sauvegardes »."]);
  if (scriptAncien && benevoles) alertes.push([el("strong", {}, "Le script du Google Sheet est ancien."), " Collez la nouvelle version pour régler les zones et leur nombre de places."]);
  const sansNombre = zones.filter((z) => z.places == null).map((z) => z.zone);
  if (sansNombre.length) alertes.push([el("strong", {}, `Le nombre de places manque pour ${sansNombre.length > 1 ? "les zones" : "la zone"} ${sansNombre.join(", ")}.`), " Écrivez-le dans l'onglet Paramètres du Google Sheet. En attendant, la page ne peut pas dire quand une zone est complète."]);
  if (benevoles && sheet.liste_places === null) alertes.push([el("strong", {}, "La liste officielle des places n'est pas encore importée."), " Ouvrez « Plan des zones », puis « Liste officielle des places »."]);
  if (sheet && !benevoles) alertes.push([el("strong", {}, "Le script du Google Sheet est ancien."), " Collez la nouvelle version pour avoir les bénévoles et les sauvegardes."]);
  $("[data-alertes]").replaceChildren(...alertes.map((a) => el("li", {}, ...a)));

  const toutes = vendues();
  const note = (nom, texte) => { $(`[data-bilan-vente="${nom}"]`).textContent = texte; };
  note("places", surTout(nombreDe(toutes)));
  note("total", somme(toutes, (d) => d.montant ?? 0));
  note("recu", somme(toutes, recuDe));
  note("reste", somme(toutes, resteDe));
  $("[data-zones]").replaceChildren(...zones.map((z) => {
    const n = prises(z, toutes), barre = el("span", { className: "comite-part" }, el("i", {}));
    barre.firstChild.style.width = `${z.places ? Math.min(100, n / z.places * 100) : 0}%`;
    return ligne([`Zone ${z.zone}`, el("small", {}, z.rue)], barre, z.places == null ? `${n} sur ?` : `${n} sur ${z.places}`);
  }));
  const dernieres = [...deLAnnee()].sort((a, b) => comparerArrivee(b, a)).slice(0, 5);
  $("[data-dernieres]").replaceChildren(...dernieres.map((d) => ligne([boutonNom(d), el("small", {}, ETAPES[etape(d)])], d.recue_le ? jourCourt(d.recue_le) : "")));
  $("[data-dernieres]").parentElement.hidden = !dernieres.length;
  $("[data-aucune-demande]").hidden = dernieres.length > 0;

  $("[data-sauvegarde]").hidden = heures === Infinity;
  if (heures !== Infinity) $("[data-sauvegarde-etat]").replaceChildren(`Dernière copie complète : ${quand(sheet.sauvegarde_le)}. Elle se refait chaque nuit. `, el("a", { href: sheet.sauvegarde_dossier, target: "_blank", rel: "noopener", textContent: "Ouvrir les sauvegardes dans Drive" }));
}

// ---------- Bénévoles ----------
const equipe = ouvrirBenevoles({ $, $$, el, ligne, agir, serveur, simple, samedi, jour, pluriel, exporter, erreur, donnees: () => ({ benevoles: benevoles ?? [], taches }) });

// ---------- Affichage ----------
const VUES = ["accueil", "demandes", "vendu", "places", "paiements", "benevoles"];
let vue = "";
function marquerMenu() {
  const marquer = (e, oui) => { if (oui) e.setAttribute("aria-current", "page"); else e.removeAttribute("aria-current"); };
  for (const lien of $$("[data-vue]")) marquer(lien, lien.dataset.vue === vue);
  for (const b of $$("[data-etape]")) marquer(b, vue === "demandes" && b.dataset.etape === etapeChoisie);
}
function afficherVue(nom) {
  vue = VUES.includes(nom) && (nom !== "benevoles" || benevoles) ? nom : VUES[0];
  contenu.dataset.montre = vue;
  if (vue !== "demandes" && contenu.classList.contains("fiche-ouverte")) {
    contenu.classList.remove("fiche-ouverte");
    history.replaceState(null, "");
  }
  for (const section of $$("[data-page]")) section.hidden = section.dataset.page !== vue;
  marquerMenu();
  history.replaceState(history.state, "", `#${vue}`);
}
function afficher() {
  const annees = [...new Set([edition, ...demandes.map((d) => d.edition)])].sort((a, b) => b - a);
  const choix = $('.comite-liste [name="edition"]');
  const avant = choix.value || String(edition);
  choix.replaceChildren(...annees.map((a) => new Option(a, a, false, String(a) === avant)));
  $("[data-compte-absent]").hidden = !sheet || sheet.compte_valable;
  afficherDemandes();
  afficherPlaces();
  afficherVendu();
  afficherPaiements();
  equipe.afficher();
  afficherAccueil();
  $('[data-vue="benevoles"]').hidden = !benevoles;
}
async function charger() {
  $("[data-chargement]").hidden = false;
  erreur.textContent = "";
  try {
    recevoir(await serveur.ouvrir());
    for (const f of $$(".connexion")) f.hidden = true;
    contenu.hidden = false;
    $(".comite").classList.add("ouvert");
    $("[data-reessayer]").hidden = true;
    afficherVue(location.hash.slice(1));
  } catch (e) {
    if (e.code === 401) deconnecter(lireSession() ? "Votre session est terminée. Reconnectez-vous." : "");
    else {
      erreur.textContent = `La liste ne s'est pas chargée. ${e.message}`;
      $("[data-reessayer]").hidden = false;
    }
  }
  $("[data-chargement]").hidden = true;
}

// ---------- Connexion ----------
// Avec un code par e-mail, la connexion reste 12 heures sur cet appareil. Avec un mot de passe, elle finit avec l'onglet.
const coffre = () => acces === "code" ? localStorage : sessionStorage;
const lireSession = () => coffre().getItem(SESSION);
const montrer = (nom) => { for (const f of $$("[data-connexion]")) f.hidden = f.dataset.connexion !== nom; };
function deconnecter(message = "") {
  coffre().removeItem(SESSION);
  $('[name="cherche"]').value = "";
  etapeChoisie = null;
  fermerFiche();
  recevoir({ demandes: [], zones: [] });
  $(".comite").classList.remove("ouvert");
  for (const d of $$("dialog[open]")) d.close();
  // Rien de personnel ne reste dans la page.
  for (const bloc of [$("[data-recu-qui]"), $("[data-courrier-a]"), $("[data-courrier-objet]"), $(".comite-message span"), $("[data-attribution-etat]"), $("[data-bilan]")]) bloc.replaceChildren();
  $(".apercu-mail").srcdoc = "";
  $(".comite-message").hidden = true;
  equipe.vider();
  envoi = null;
  contenu.hidden = $("[data-reessayer]").hidden = $(".nouveau-mot-de-passe").hidden = true;
  montrer(acces);
  erreur.textContent = message;
}
/** Envoie un formulaire de connexion, en montrant l'attente et l'erreur. */
const soumettre = (formulaire, action) => formulaire.addEventListener("submit", async (e) => {
  e.preventDefault();
  const bouton = $("[type=submit]", formulaire), texte = bouton.textContent;
  bouton.disabled = true;
  bouton.textContent = "Un instant…";
  erreur.textContent = "";
  try { await action(formulaire.elements); } catch (x) { erreur.textContent = x.message; }
  bouton.disabled = false;
  bouton.textContent = texte;
});
const entrer = async (email, secret) => {
  coffre().setItem(SESSION, await serveur.connecter(email, secret));
  await charger();
};
const [parCode, codeRecu, parMotDePasse] = ["code", "entrer", "mot_de_passe"].map((nom) => $(`[data-connexion="${nom}"]`));
soumettre(parCode, async ({ email }) => {
  await serveur.demanderCode(email.value.trim());
  $("[data-adresse]").textContent = email.value.trim();
  montrer("entrer");
  codeRecu.elements.code.focus();
});
soumettre(codeRecu, async ({ code }) => {
  await entrer(parCode.elements.email.value.trim(), code.value.replace(/\s/g, ""));
  codeRecu.reset();
});
$("[data-autre-adresse]").addEventListener("click", () => { erreur.textContent = ""; montrer("code"); });
soumettre(parMotDePasse, async ({ email, mot_de_passe: secret }) => {
  await entrer(email.value, secret.value);
  secret.value = "";
});
const nouveau = $(".nouveau-mot-de-passe");
soumettre(nouveau, async ({ premier, second }) => {
  if (premier.value !== second.value) throw new Error("Les deux mots de passe sont différents.");
  try { await serveur.choisirMotDePasse(premier.value); } catch (e) {
    if (e.code !== 401) throw e;
    return deconnecter("Cette invitation n'est plus valable. Demandez-en une nouvelle.");
  }
  coffre().setItem(SESSION, invitation.jeton);
  nouveau.reset();
  await charger();
});

// ---------- Boutons ----------
for (const lien of $$("[data-vue]")) lien.addEventListener("click", (e) => { e.preventDefault(); afficherVue(lien.dataset.vue); });
for (const b of $$("[data-etape]")) b.addEventListener("click", () => choisirEtape(b.dataset.etape));
$("[data-suite]").addEventListener("click", () => { visibles += PAR_PAGE; afficherDemandes(); });
$(".comite-liste").addEventListener("input", (e) => {
  if (e.target.name === "cherche" && e.target.value.trim()) etapeChoisie = ""; // la recherche regarde partout
  rang = 0;
  ouverte = null;
  afficherDemandes();
});
for (const c of $$("[data-tri]")) c.addEventListener("change", afficherVendu);
$("[data-retour]").addEventListener("click", fermerFiche);
$("[data-ouvre-regles]").addEventListener("click", () => $("[data-regles]").showModal());
for (const b of $$("[data-actualiser]")) b.addEventListener("click", () => agir(b, async () => { await charger(); return false; }));
$("[data-quitter]").addEventListener("click", () => deconnecter());
for (const b of $$("[data-ferme]")) b.addEventListener("click", () => b.closest("dialog").close());
for (const b of $$("[data-exporter], [data-exporter-vendu]")) b.addEventListener("click", async () => {
  erreur.textContent = "";
  try { await (b.matches("[data-exporter]") ? exporter() : exporter(COLONNES_VENDU, venduesChoisies(), "places-vendues")); } catch (e) { console.error(e); erreur.textContent = "Le fichier Excel n'a pas pu être créé. Rechargez la page et réessayez."; }
});
$("[data-choisir-demande]").addEventListener("change", (e) => { choisirDemande(e.target.value); montrerSurLePlan(); });
nombreVoulu.addEventListener("input", afficherPlaces);
$("[data-valider-attribution]").addEventListener("click", async (e) => {
  const d = parNumero(demandeChoisie), z = zones.find((x) => x.zone === zoneChoisie), choix = z.liste ? [...numeros] : Number(nombreVoulu.value);
  if (await agir(e.currentTarget, () => attribuer(d, z, choix), `${nomDe(d)} a ${quoiEn(choix)}${z.liste ? "" : ` en zone ${z.zone}`}.`)) {
    choisirDemande("");
    choisirEtape("placer");
  }
});
const carte = $(".attribution-emplacements");
carte.addEventListener("click", (e) => { const repere = e.target.closest("[data-emplacement]"); if (repere) basculer(repere.dataset.emplacement); });
carte.addEventListener("keydown", (e) => {
  if (!["Enter", " "].includes(e.key)) return;
  e.preventDefault();
  const { emplacement } = e.target.closest("[data-emplacement]").dataset;
  basculer(emplacement);
  $(`[data-emplacement="${emplacement}"]`)?.focus(); // la carte vient d'être redessinée
});

// ---------- Ouverture ----------
const invitation = r.serveur && lireInvitation(location.hash);
if (invitation) history.replaceState(null, "", location.pathname); // le jeton ne reste pas dans l'adresse
if (r.serveur) {
  $("[data-quitter]").hidden = false;
  // Un serveur qui ne connaît pas cette question demande un mot de passe.
  acces = await serveur.acces().catch((e) => {
    if (e.code !== 404) erreur.textContent = `La page n'arrive pas à joindre le serveur. ${e.message}`;
    return "mot_de_passe";
  });
  const jeton = lireSession();
  if (invitation?.jeton) { serveur.reprendre(invitation.jeton); nouveau.hidden = false; }
  else if (invitation) deconnecter("Ce lien a déjà servi ou n'est plus valable. Si vous avez déjà choisi un mot de passe, connectez-vous. Sinon, demandez une nouvelle invitation.");
  else if (jeton) { serveur.reprendre(jeton); await charger(); } else montrer(acces);
} else await charger();
