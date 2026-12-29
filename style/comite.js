// Page comite.html : ce que le comité doit faire pour chaque demande de stand. Les calculs sont dans comite-regles.js.
// La même page sert avec Baserow et avec le Google Sheet. Avec le Google Sheet, le serveur donne aussi des « reglages » :
// l'argent reçu et les e-mails passent alors par le classeur. Avec Baserow, l'e-mail part de la messagerie du comité.
import { lireInvitation, ouvrirServeur } from "./reservations-serveur.js";
import { ouvrirExemples } from "./reservations-exemples.js";
import { ouvrirRegles } from "./comite-regles.js";
import { communication, euros as enEuros, lienPaiement, montantValable } from "./paiement.js";
import { recommanderEmplacements } from "./suggestions-emplacements.js";
import { calculerPropositions } from "./placer-comite.js";

const $ = (s, ou = document) => ou.querySelector(s);
const $$ = (s, ou = document) => [...ou.querySelectorAll(s)];
/** el("p", { className: "aide" }, "texte", autreElement) */
const el = (balise, proprietes, ...contenu) => {
  const e = Object.assign(document.createElement(balise), proprietes);
  e.append(...contenu.filter((c) => c != null && c !== false && c !== ""));
  return e;
};
const { reservations: r, prix, pdf, paiement, edition } = JSON.parse($("#reglages").textContent);
const serveur = r.serveur ? ouvrirServeur(r.serveur) : ouvrirExemples(edition);
const contenu = $(".comite-contenu");
const erreur = $(".comite-erreur");
const fiche = $("[data-fiche]");
const suivi = $("[data-suivi]");
const courrier = $("[data-courrier]");
const recu = $("[data-recu]");
const SESSION = "comite-jeton";

let demandes = [];
let emplacements = [];
let operations = []; // virements à vérifier, avec le Google Sheet
let sheet = null; // les réglages du Google Sheet, ou null avec Baserow
let acces = "mot_de_passe";
let ouverte = null;
let etapeChoisie = "";
let visibles = 10;
let demandeChoisie = "";
let choisis = new Set(); // les places cliquées sur la carte

const regles = ouvrirRegles({ reservations: r, prix, edition, emplacements: () => emplacements });
const { typePlace, placesDeDemande, estimer, detailTarif, prioriteInfo, comparerArrivee, comparerPriorite, emplacementsDe, zonesDemandees,
  emplacementsSouhaites, euros, metres, quand, simple, placee, estPayee, demandeeLe, etape } = regles;

const ETAPES = {
  placer: "Place à choisir", demander: "Paiement à demander", attendre: "Paiement attendu",
  confirmer: "Payé, à confirmer", fini: "Terminé", annulee: "Annulée",
};
const AIDES = {
  placer: "Les demandes sont dans l'ordre des priorités. La place proposée est libre et assez grande, dans la zone demandée quand c'est possible.",
  demander: "La place est choisie. L'exposant reçoit le montant, le QR code et la communication à recopier.",
  attendre: "L'argent est attendu. Notez le paiement quand il arrive, ou envoyez un rappel.",
  confirmer: "Le paiement est complet. Dites à l'exposant que sa place est réservée.",
};
const VIDES = {
  placer: "Toutes les demandes ont une place.", demander: "Aucun paiement à demander.",
  attendre: "Aucun paiement attendu.", confirmer: "Aucune place à confirmer.",
};
const COURRIERS = {
  demande: { titre: "Demander le paiement", fait: "Demande de paiement envoyée" },
  rappel: { titre: "Envoyer un rappel", fait: "Rappel envoyé" },
  confirmation: { titre: "Confirmer la place", fait: "Confirmation envoyée" },
};
const nomDe = (d) => `${d.prenom} ${d.nom}`;
const parNumero = (numero) => demandes.find((d) => d.numero === numero);
const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
/** Accepte « 2027-01-05 » et une date avec l'heure. */
const jour = (v) => new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", timeZone: "Europe/Brussels" }).format(new Date(v.length === 10 ? v + "T12:00Z" : v));
const joursDepuis = (v) => Math.max(0, Math.round((Date.parse(aujourdhui()) - Date.parse(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(v)))) / 864e5));
const ilYA = (n) => n === 0 ? "aujourd'hui" : n === 1 ? "hier" : `il y a ${n} jours`;
const taille = (d) => `${metres(d.facade)} m sur ${metres(d.profondeur)} m, ${(r.jours[d.jours] || "jours à vérifier").toLowerCase()}`;
const adresseDe = (p) => [p.rue, p.adresse].filter(Boolean).join(" ");
const placeEn = (d) => d.emplacement ? `Place ${d.emplacement}${d.zone ? `, zone ${d.zone}` : ""}` : "";
const actives = () => demandes.filter((d) => d.statut !== "annule");

// ---------- Enregistrer ----------
let minuterie;
function dire(message) {
  const p = $(".comite-message");
  p.textContent = message;
  p.hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { p.hidden = true; }, 5000);
}
function recevoir(etat) {
  demandes = etat.demandes;
  emplacements = etat.emplacements;
  operations = etat.a_classer ?? [];
  sheet = etat.reglages ?? null;
  ouverte &&= parNumero(ouverte.numero) ?? null;
  afficher();
}
/** Bloque le bouton, fait l'action, met la liste à jour. L'erreur s'affiche là où la personne regarde. */
async function agir(bouton, action, message) {
  const texte = bouton.textContent;
  const dialogue = bouton.closest("dialog");
  const ici = dialogue ? $(".erreur", dialogue) : erreur;
  ici.textContent = "";
  bouton.disabled = true;
  bouton.textContent = "Un instant…";
  try {
    const reponse = await action();
    if (reponse?.etat) recevoir(reponse.etat);
    else if (reponse !== false) recevoir(await serveur.ouvrir());
    if (message) dire(message);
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

/** La place à proposer pour chaque demande. Une place n'est jamais proposée deux fois. */
function propositions() {
  const parDemande = new Map();
  for (const p of calculerPropositions(demandes, emplacements, prioriteInfo, recommanderEmplacements, estimer)) parDemande.set(p.demande.numero, p.place);
  for (const d of actives()) { // une place est notée, mais la zone manque
    const [place, autre] = placesDeDemande(d);
    if (!placee(d) && place && !autre) parDemande.set(d.numero, place);
  }
  return parDemande;
}
const attribuer = (d, places) => {
  const montant = estimer(d, places);
  if (montant == null) throw new Error("Le prix ne peut pas être calculé : vérifiez les jours et la taille du stand.");
  return modifier(d, {
    zone: [...new Set(places.map((p) => p.zone))].join(", "), emplacement: places.map((p) => p.code).join(", "),
    contiguite_confirmee: places.length > 1, montant,
  });
};
function versLaCarte(d) {
  if (fiche.open) fiche.close();
  choisirDemande(d.numero);
  afficherVue("places");
  scrollTo({ top: 0 });
}

/** Le texte et les boutons de la prochaine étape. Sert dans « À faire » et dans la fiche. */
function suiteDe(d, proposee) {
  const ou = etape(d);
  const lignes = [], boutons = [];
  if (ou === "placer") {
    const inconnue = emplacementsDe(d).filter((code) => !emplacements.some((p) => p.code.toUpperCase() === code));
    if (inconnue.length) lignes.push(el("p", { className: "comite-souci" }, `La place ${inconnue.join(", ")} n'existe pas dans la liste des places.`));
    if (proposee) {
      const montant = estimer(d, [proposee]);
      const raison = emplacementsDe(d).includes(proposee.code.toUpperCase()) ? "déjà notée" : emplacementsSouhaites(d).includes(proposee.code.toUpperCase()) ? "place demandée"
        : zonesDemandees(d).includes(proposee.zone.toUpperCase()) ? "zone demandée" : "hors des zones demandées";
      lignes.push(el("p", {}, "Proposition : ", el("strong", {}, proposee.code), `, ${adresseDe(proposee)}${zonesDemandees(d).length || raison === "déjà notée" ? ` (${raison})` : ""}. ${euros(montant)}.`));
      boutons.push(boutonPour(`Choisir ${proposee.code}`, (b) => agir(b, () => attribuer(d, [proposee]), `${proposee.code} attribuée à ${nomDe(d)}`)));
    } else lignes.push(el("p", {}, "Aucune place libre ne convient seule. Sur la carte, vous pouvez en choisir deux côte à côte."));
    boutons.push(boutonPour(proposee ? "Autre place" : "Voir la carte", () => versLaCarte(d), !proposee));
  }
  if (ou === "demander") {
    if (!montantValable(d.montant)) {
      const montant = estimer(d, placesDeDemande(d));
      lignes.push(el("p", {}, montant == null ? "Le montant n'est pas fixé. Ouvrez la demande pour l'écrire." : `Le montant n'est pas fixé. Calcul : ${euros(montant)}.`));
      boutons.push(montant == null ? boutonPour("Ouvrir la demande", () => ouvrir(d)) : boutonPour(`Fixer à ${euros(montant)}`, (b) => agir(b, () => modifier(d, { montant }), "Montant enregistré")));
    } else {
      lignes.push(el("p", {}, el("strong", {}, euros(d.recu > 0 ? d.reste : d.montant)), d.recu > 0 ? ` encore à payer sur ${euros(d.montant)}. ` : " à demander. ", placeEn(d) + "."));
      boutons.push(boutonPour("Demander le paiement", (b) => ouvrirCourrier(b, d, "demande")));
      if (sheet) boutons.push(boutonPour("Déjà payé", () => ouvrirRecu(d), false));
    }
  }
  if (ou === "attendre") {
    const depuis = joursDepuis(demandeeLe(d)), rappel = d.courriers?.rappel;
    lignes.push(el("p", {}, el("strong", {}, euros(d.reste ?? d.montant)), ` attendus. Demandé ${ilYA(depuis)}, le ${jour(demandeeLe(d))}.${d.recu > 0 ? ` Déjà reçu : ${euros(d.recu)}.` : ""}`));
    if (rappel) lignes.push(el("p", {}, `Dernier rappel le ${jour(rappel.le)}.`));
    boutons.push(boutonPour("Paiement reçu", () => ouvrirRecu(d)));
    boutons.push(boutonPour(sheet ? "Envoyer un rappel" : "Renvoyer la demande", (b) => ouvrirCourrier(b, d, sheet ? "rappel" : "demande"), false));
  }
  if (ou === "confirmer") {
    lignes.push(el("p", {}, el("strong", {}, euros(d.recu ?? d.montant)), ` reçus. ${placeEn(d)}.${d.paiement === "Trop payé" ? ` L'exposant a payé ${euros(-d.reste)} de trop.` : ""}`));
    boutons.push(boutonPour("Confirmer la place", (b) => ouvrirCourrier(b, d, "confirmation")));
  }
  if (ou === "fini") lignes.push(el("p", {}, `Payé et confirmé. ${placeEn(d)}.`));
  if (ou === "annulee") {
    lignes.push(el("p", {}, `Demande annulée.${d.recu > 0 ? ` ${euros(d.recu)} à rembourser.` : ""}`));
    boutons.push(boutonPour("Rétablir la demande", (b) => agir(b, () => modifier(d, { statut: "recu" }), "Demande rétablie"), false));
  }
  if (d.statut === "incomplet") lignes.unshift(el("p", { className: "comite-souci" }, "Dossier incomplet", d.note ? ` : ${d.note}` : "."));
  return [...lignes, boutons.length ? el("p", { className: "boutons" }, ...boutons) : ""];
}

// ---------- À faire ----------
const boutonNom = (d) => el("button", { type: "button", className: "nom-demande", textContent: nomDe(d), onclick: () => ouvrir(d) });
function afficherAFaire() {
  const groupes = Object.groupBy ? Object.groupBy(demandes, etape) : demandes.reduce((g, d) => { (g[etape(d)] ??= []).push(d); return g; }, {});
  if (!etapeChoisie) etapeChoisie = Object.keys(AIDES).find((nom) => groupes[nom]?.length) ?? "placer";
  for (const b of $$("[data-etape]")) {
    $("strong", b).textContent = groupes[b.dataset.etape]?.length ?? 0;
    b.setAttribute("aria-pressed", String(b.dataset.etape === etapeChoisie));
  }
  const ordre = etapeChoisie === "attendre" ? (a, b) => new Date(demandeeLe(a)) - new Date(demandeeLe(b)) : comparerPriorite;
  const liste = (groupes[etapeChoisie] ?? []).sort(ordre);
  const places = etapeChoisie === "placer" ? propositions() : new Map();
  $("[data-aide-etape]").textContent = liste.length ? AIDES[etapeChoisie] : VIDES[etapeChoisie];
  $("[data-cartes]").replaceChildren(...liste.slice(0, visibles).map((d) => {
    const voeux = [zonesDemandees(d).length && `zone ${zonesDemandees(d).join(", ")}`, emplacementsSouhaites(d).length && `place ${emplacementsSouhaites(d).join(", ")}`].filter(Boolean).join(" ou ");
    return el("li", {},
      el("div", {}, el("h3", {}, boutonNom(d)), el("p", {}, taille(d)),
        etapeChoisie === "placer" && el("p", {}, `${prioriteInfo(d).libelle}${voeux ? `. Souhaite ${voeux}` : ""}`),
        d.remarque && el("p", {}, `« ${d.remarque} »`)),
      el("div", {}, ...suiteDe(d, places.get(d.numero))));
  }));
  $("[data-suite]").hidden = liste.length <= visibles;
}

// ---------- Toutes les demandes ----------
const filtre = (nom) => $(`.comite-outils [name="${nom}"]`).value;
function choisies() {
  // La communication d'un virement se cherche avec ou sans ses signes : +++261/2270/00155+++ ou 261227000185.
  const mots = simple(filtre("cherche").replace(/[+*]{3}|(?<=\d)\/(?=\d)/g, "")).split(/\s+/).filter(Boolean);
  const ordres = {
    priorite: comparerPriorite,
    date: (a, b) => comparerArrivee(b, a),
    nom: (a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"),
  };
  return demandes.filter((d) => {
    const texte = simple([d.numero, d.prenom, d.nom, d.localite, d.email, d.gsm, d.zone, d.emplacement, communication(d.numero).replace(/\D/g, "")].join(" "));
    return mots.every((m) => texte.includes(m))
      && (!filtre("etape") || etape(d) === filtre("etape"))
      && ["situation", "edition"].every((nom) => !filtre(nom) || String(d[nom]) === filtre(nom))
      && (!filtre("zone_demandee") || zonesDemandees(d).includes(filtre("zone_demandee")));
  }).sort(ordres[filtre("ordre")]);
}
const ligne = (...cases) => el("tr", {}, ...cases.map((c) => el("td", {}, ...[c].flat())));
const pastille = (d) => el("span", { className: `pastille pastille-${etape(d)}`, textContent: ETAPES[etape(d)] });
function afficherListe() {
  const lignes = choisies();
  $("[data-liste]").replaceChildren(...lignes.map((d) => {
    const estime = d.montant == null ? estimer(d, placesDeDemande(d)) : null;
    return ligne([boutonNom(d), el("small", {}, d.numero)], [taille(d), el("small", {}, r.types[d.situation]?.titre ?? "Type à vérifier")],
      d.emplacement || "À choisir", d.montant != null ? euros(d.montant) : estime != null ? `Environ ${euros(estime)}` : "À calculer", pastille(d));
  }));
  $(".vide").hidden = lignes.length > 0;
  $("[data-exporter]").disabled = !lignes.length;
  $(".compte").textContent = `${lignes.length} ${lignes.length > 1 ? "demandes" : "demande"}`;
}

// ---------- Places ----------
function choisirDemande(numero) {
  demandeChoisie = numero;
  const d = parNumero(numero);
  choisis = new Set(d ? emplacementsDe(d).filter((code) => emplacements.some((p) => p.code.toUpperCase() === code)) : []);
  $("[data-confirmer-contiguite]").checked = false;
  afficherPlaces();
}
/** Ce qui empêche d'attribuer les places choisies, ou « » si tout va bien. Le serveur refait ces contrôles. */
function empechement(d, places) {
  const types = new Set(places.map(typePlace));
  const largeur = places.reduce((somme, p) => somme + p.largeur, 0);
  const chapiteau = types.has("Chapiteau");
  if (types.size > 1) return "Ne mélangez pas une place en rue et une place sous chapiteau.";
  if (chapiteau && !["collections", "les_deux"].includes(d.genre)) return "Le chapiteau est réservé aux collectionneurs.";
  if (chapiteau && d.jours === "dimanche") return "Sous chapiteau, aucun prix n'existe pour le dimanche seul.";
  if (!chapiteau && d.jours !== "deux_jours" && places.some((p) => p.zone.toUpperCase() !== "J")) return "Un stand d'un seul jour va dans la zone J.";
  if (largeur < d.facade) return `Il manque ${metres(d.facade - largeur)} m de largeur. Ajoutez une place voisine ou choisissez-en une plus grande.`;
  if (!chapiteau && places.some((p) => p.profondeur < d.profondeur)) return `La place n'est pas assez profonde : il faut ${metres(d.profondeur)} m.`;
  if (places.length > 1 && !$("[data-confirmer-contiguite]").checked) return "Vérifiez que ces places sont côte à côte, puis cochez la case.";
  return "";
}
function basculer(code) {
  const occupant = actives().find((d) => emplacementsDe(d).includes(code));
  if (occupant && occupant.numero !== demandeChoisie) return ouvrir(occupant);
  if (!demandeChoisie) {
    $("[data-attribution-etat]").textContent = "Choisissez d'abord une demande.";
    return $("[data-choisir-demande]").focus();
  }
  if (!choisis.delete(code)) choisis.add(code);
  $("[data-confirmer-contiguite]").checked = false;
  afficherPlaces();
}
function afficherPlaces() {
  const vivantes = actives().sort(comparerPriorite);
  const d = vivantes.find((x) => x.numero === demandeChoisie);
  if (!d) { demandeChoisie = ""; choisis = new Set(); }
  const option = (x) => new Option(`${nomDe(x)}, ${taille(x)}`, x.numero);
  const groupe = (label, liste) => liste.length ? [el("optgroup", { label }, ...liste.map(option))] : [];
  const select = $("[data-choisir-demande]");
  select.replaceChildren(new Option("Choisir une demande…", ""), ...groupe("À placer", vivantes.filter((x) => !placee(x))), ...groupe("Déjà placées", vivantes.filter(placee)));
  select.value = demandeChoisie;

  const suggestions = d ? recommanderEmplacements(d, emplacements, demandes) : [];
  const conseillees = new Set(suggestions.map((p) => p.code.toUpperCase()));
  const occupants = new Map(vivantes.flatMap((x) => emplacementsDe(x).map((code) => [code, x])));
  $("[data-recommandations]").replaceChildren(...(choisis.size ? [] : suggestions.slice(0, 3).map((p) => boutonPour(`${p.code}, ${adresseDe(p)}`, () => basculer(p.code.toUpperCase()), false))));

  const ns = "http://www.w3.org/2000/svg";
  $(".attribution-emplacements").replaceChildren(...emplacements.filter((p) => p.latitude != null && p.longitude != null).map((p) => {
    const code = p.code.toUpperCase(), occupant = occupants.get(code), choisi = choisis.has(code);
    const g = document.createElementNS(ns, "g");
    g.classList.add("emplacement-repere", occupant ? "occupe" : "libre");
    if (choisi) g.classList.add("selectionne");
    if (conseillees.has(code)) g.classList.add("recommande");
    g.dataset.emplacement = code;
    g.setAttribute("transform", `translate(${Math.round((p.longitude - 4.749) * 70833)} ${Math.round((50.4835 - p.latitude) * 111200)})`);
    g.setAttribute("role", "button");
    g.setAttribute("tabindex", "0");
    const etat = `${code}, ${adresseDe(p)}, ${metres(p.largeur)} sur ${metres(p.profondeur)} m, ${occupant ? `occupée par ${nomDe(occupant)}` : "libre"}${choisi ? ", choisie" : ""}`;
    g.setAttribute("aria-label", etat);
    const rond = document.createElementNS(ns, "circle"), texte = document.createElementNS(ns, "text"), bulle = document.createElementNS(ns, "title");
    rond.setAttribute("r", "44");
    texte.setAttribute("dy", ".35em");
    texte.textContent = code;
    bulle.textContent = etat;
    g.append(rond, texte, bulle);
    return g;
  }));

  $("[data-nombre-places]").textContent = emplacements.length;
  $("[data-inventaire]").replaceChildren(...emplacements.map((p) => {
    const code = p.code.toUpperCase(), occupant = occupants.get(code);
    const nom = d && !occupant && p.actif !== false ? el("button", { type: "button", className: "nom-demande", textContent: p.code, onclick: () => { basculer(code); $(".comite-choix").scrollIntoView({ block: "center" }); } }) : p.code;
    return ligne([nom, el("small", {}, `Zone ${p.zone}`)], [adresseDe(p), p.demo && el("small", {}, "Place inventée, pour les essais")],
      typePlace(p) === "Chapiteau" ? `${metres(p.largeur)} m de table, chapiteau` : `${metres(p.largeur)} m sur ${metres(p.profondeur)} m`,
      occupant ? boutonNom(occupant) : p.actif === false ? "Hors service" : "Libre");
  }));

  const places = [...choisis].map((code) => emplacements.find((p) => p.code.toUpperCase() === code));
  const souci = d && places.length ? empechement(d, places) : "";
  const pareil = d && [...choisis].sort().join() === emplacementsDe(d).sort().join() && placee(d);
  $("[data-contiguite-wrap]").hidden = choisis.size < 2 || pareil;
  const valider = $("[data-valider-attribution]");
  valider.hidden = !places.length || pareil;
  valider.disabled = Boolean(souci);
  valider.textContent = places.length > 1 ? "Attribuer ces places" : `Attribuer ${places[0]?.code ?? "cette place"}`;
  $("[data-attribution-etat]").textContent = !d ? "Choisissez une demande, ou cliquez sur une place occupée pour voir l'exposant."
    : !places.length ? suggestions.length ? "Cliquez sur une place entourée de bleu, ou prenez une proposition." : "Aucune place libre ne convient seule. Choisissez deux places côte à côte."
    : pareil ? `${nomDe(d)} a déjà ${places.length > 1 ? "ces places" : "cette place"}. Cliquez dessus pour en changer.`
    : souci || `${places.map((p) => p.code).join(", ")} : ${euros(estimer(d, places))}.`;
}

// ---------- Paiements ----------
function afficherPaiements() {
  const suivies = demandes.filter((d) => (d.statut !== "annule" && placee(d) && d.montant != null) || d.recu > 0);
  const recuDe = (d) => d.recu ?? (estPayee(d) ? d.montant : 0);
  const somme = (valeur) => euros(suivies.reduce((total, d) => total + valeur(d), 0));
  $('[data-total="recu"]').textContent = somme(recuDe);
  $('[data-total="reste"]').textContent = somme((d) => d.statut === "annule" ? 0 : Math.max(0, (d.montant ?? 0) - recuDe(d)));
  $("[data-paiements]").replaceChildren(...suivies.sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((d) =>
    ligne([boutonNom(d), el("small", {}, d.numero)], d.emplacement || "À choisir",
      [euros(d.montant), d.recu > 0 && d.recu !== d.montant && el("small", {}, `Reçu : ${euros(d.recu)}`)], pastille(d))));
  $("[data-releve]").hidden = !sheet;
  $("[data-a-classer]").hidden = !operations.length;
  $("[data-operations]").replaceChildren(...operations.map((o) => {
    // Le classeur cite parfois une seule demande possible dans sa remarque : elle est choisie d'avance.
    const cites = [...new Set(o.remarque.match(/\d{6}-\d{3,}/g))];
    const probable = o.numero || (cites.length === 1 ? cites[0] : "");
    const select = el("select", { ariaLabel: "Demande payée par ce virement" }, new Option("Choisir une demande…", ""),
      ...actives().sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((d) => new Option(`${nomDe(d)}, ${d.numero}, reste ${euros(d.reste)}`, d.numero, false, d.numero === probable)));
    return el("li", {},
      el("div", {}, el("h3", {}, `${euros(o.montant)}, ${o.de || "sans nom"}`), el("p", {}, `${o.date ? `Le ${jour(o.date)}. ` : ""}${o.communication}`), o.remarque && el("p", {}, o.remarque)),
      el("div", {}, select, el("p", { className: "boutons" }, boutonPour("C'est ce paiement", (b) => select.value ? agir(b, () => serveur.classer(o.id, select.value), "Paiement vérifié") : select.focus()))));
  }));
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
    const octets = await fichier.arrayBuffer();
    let texte = new TextDecoder("utf-8").decode(octets);
    if (texte.includes("\ufffd")) texte = new TextDecoder("windows-1252").decode(octets);
    const reponse = await serveur.releve(texte, fichier.name.slice(0, 100));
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

// ---------- Fiche ----------
function ouvrir(d) {
  ouverte = d;
  $(".erreur", fiche).textContent = "";
  $("details", fiche).open = false;
  afficherFiche();
  if (!fiche.open) fiche.showModal();
  fiche.scrollTop = 0;
}
function afficherFiche() {
  const d = ouverte;
  $("h2", fiche).textContent = nomDe(d);
  $("[data-sous-titre]", fiche).replaceChildren(`Demande ${d.numero} `, pastille(d));
  $("[data-suite-fiche]", fiche).replaceChildren(...suiteDe(d, etape(d) === "placer" ? propositions().get(d.numero) : null));
  const lien = (href, textContent) => el("a", { href, textContent });
  const priorite = prioriteInfo(d);
  $("dl", fiche).replaceChildren(...[
    ["Stand", taille(d)],
    ["Place", placeEn(d)],
    ["Montant", d.montant != null && `${euros(d.montant)}${d.recu > 0 ? `, reçu ${euros(d.recu)}` : ""}`],
    ["Communication", communication(d.numero)],
    ["GSM", d.gsm && lien(`tel:${d.gsm.replace(/[^\d+]/g, "")}`, d.gsm)],
    ["Téléphone", d.telephone],
    ["E-mail", lien(`mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(`Brocante de Temploux, demande ${d.numero}`)}`, d.email)],
    ["Adresse", `${[d.rue, d.numero_maison].filter(Boolean).join(" ")}, ${d.code_postal} ${d.localite}`],
    ["Vend", [r.genres[d.genre], d.collections].filter(Boolean).join(" : ")],
    ["Zones voulues", d.circuits],
    ["Places voulues", d.emplacements_souhaites],
    ["Laissez-passer", String(d.laissez_passer)],
    ["TVA", d.tva],
    ["Remarque", d.remarque],
    ["Note du comité", d.note],
    ["Priorité", `${priorite.libelle}. ${priorite.detail}`],
    ["Reçue le", d.recue_le && quand(d.recue_le)],
    ["Paiement demandé", demandeeLe(d) && `Le ${jour(demandeeLe(d))}`],
    ["Payé le", d.paye_le && jour(d.paye_le)],
  ].filter(([, v]) => v).flatMap(([titre, v]) => [el("dt", { textContent: titre }), el("dd", {}, v)]));
  // Avec le Google Sheet, « Payé » vient de l'argent reçu, pas d'un choix à la main.
  for (const o of suivi.elements.statut.options) o.hidden = o.disabled = Boolean(sheet) && ["paye", "place"].includes(o.value) && d.statut !== o.value;
  for (const nom of ["situation", "statut", "montant", "note"]) suivi.elements[nom].value = d[nom] ?? "";
  $("#estime").textContent = detailTarif(d, placesDeDemande(d));
  $("[data-liberer]", fiche).hidden = !d.emplacement && !d.zone;
  $("[data-annuler-recu]", fiche).hidden = !d.note_page;
  $("[data-annuler-demande]", fiche).hidden = d.statut === "annule";
}
suivi.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(suivi));
  // Seuls les champs changés partent, pour ne pas écraser le travail d'un collègue.
  const valeurs = { ...v, montant: v.montant === "" ? null : Number(v.montant) };
  if (valeurs.statut === "paye" && ouverte.statut !== "paye") valeurs.paye_le = aujourdhui();
  const changements = Object.fromEntries(Object.entries(valeurs).filter(([nom, x]) => x !== (ouverte[nom] ?? (nom === "montant" ? null : ""))));
  if (!Object.keys(changements).length) return fiche.close();
  if (await agir($("[type=submit]", suivi), () => modifier(ouverte, changements), "Modification enregistrée")) $("details", fiche).open = false;
});
$("[data-liberer]").addEventListener("click", (e) => {
  if (demandeeLe(ouverte) && !confirm("Le paiement de cette place a déjà été demandé. Retirer la place quand même ?")) return;
  agir(e.target, () => modifier(ouverte, { zone: "", emplacement: "", contiguite_confirmee: false, montant: null, ...(ouverte.statut !== "incomplet" && { statut: "recu" }) }), "Place retirée");
});
$("[data-annuler-recu]").addEventListener("click", (e) => {
  if (confirm("Effacer le dernier paiement noté par le comité pour cette demande ?")) agir(e.target, () => serveur.annulerRecu(ouverte.numero), "Paiement effacé");
});
$("[data-annuler-demande]").addEventListener("click", (e) => {
  if (confirm(`Annuler la demande de ${nomDe(ouverte)} ? Sa place redevient libre. Vous pourrez la rétablir.`)) agir(e.target, () => modifier(ouverte, { statut: "annule" }), "Demande annulée");
});
$("[data-supprimer]").addEventListener("click", async (e) => {
  if (!confirm(`Effacer pour toujours la demande ${ouverte.numero} de ${nomDe(ouverte)} ? Pour un désistement, choisissez plutôt « Annuler la demande ».`)) return;
  if (await agir(e.target, () => serveur.supprimer(ouverte.numero), "Demande effacée")) fiche.close();
});
$("[data-pdf]").addEventListener("click", (e) => agir(e.target, async () => {
  const { remplirPdf } = await import("./pdf-stand.js");
  telecharger(await remplirPdf(ouverte, pdf[ouverte.langue]));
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
  texte: `Bonjour ${d.prenom},\n\nNous avons bien reçu votre paiement pour la Brocante de Temploux. Votre place est réservée : zone ${d.zone}, emplacement ${d.emplacement}.\n\nÀ bientôt,\nLe comité de la Brocante de Temploux`,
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
    : serveur.modifier(numero, { statut: "paye", paye_le: date }), "Paiement enregistré")) recu.close();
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
  ["Zones voulues", 14, (d) => d.circuits], ["Zone", 7, (d) => d.zone], ["Emplacement", 13, (d) => d.emplacement],
  ["Laissez-passer", 14, (d) => d.laissez_passer], ["Estimation (€)", 14, (d) => estimer(d, placesDeDemande(d)), "#,##0.00"], ["Montant (€)", 12, (d) => d.montant, "#,##0.00"], ["Reçu (€)", 12, (d) => d.recu, "#,##0.00"], ["Communication", 22, (d) => communication(d.numero)],
  ["Paiement demandé le", 19, (d) => demandeeLe(d) && new Date(demandeeLe(d)), "dd/mm/yyyy"], ["Payé le", 12, (d) => d.paye_le && new Date(d.paye_le), "dd/mm/yyyy"],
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

// ---------- Affichage ----------
const VUES = ["a-faire", "demandes", "places", "paiements"];
function afficherVue(nom) {
  const vue = VUES.includes(nom) ? nom : VUES[0];
  for (const section of $$("[data-page]")) section.hidden = section.dataset.page !== vue;
  for (const lien of $$("[data-vue]")) {
    if (lien.dataset.vue === vue) lien.setAttribute("aria-current", "page");
    else lien.removeAttribute("aria-current");
  }
  history.replaceState(null, "", `#${vue}`);
}
function afficher() {
  const annees = [...new Set([edition, ...demandes.map((d) => d.edition)])].sort((a, b) => b - a);
  const choix = $('.comite-outils [name="edition"]');
  const avant = choix.value || String(edition);
  choix.replaceChildren(...annees.map((a) => new Option(a, a, false, String(a) === avant)));
  $("[data-compte-absent]").hidden = !sheet || sheet.compte_valable;
  afficherAFaire();
  afficherListe();
  afficherPlaces();
  afficherPaiements();
  if (fiche.open) ouverte ? afficherFiche() : fiche.close();
}
async function charger() {
  $("[data-chargement]").hidden = false;
  erreur.textContent = "";
  try {
    recevoir(await serveur.ouvrir());
    for (const f of $$(".connexion")) f.hidden = true;
    contenu.hidden = $("[data-outils]").hidden = false;
    afficherVue(location.hash.slice(1));
  } catch (e) {
    if (e.code === 401) deconnecter(lireSession() ? "Votre session est terminée. Reconnectez-vous." : "");
    else {
      erreur.textContent = `La liste ne s'est pas chargée. ${e.message}`;
      $("[data-outils]").hidden = false;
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
  recevoir({ demandes: [], emplacements: [] });
  for (const d of $$("dialog[open]")) d.close();
  // Rien de personnel ne reste dans la page.
  for (const bloc of [$("dl", fiche), $("h2", fiche), $("[data-sous-titre]"), $("[data-suite-fiche]"), $("[data-recu-qui]"), $("[data-courrier-a]"), $("[data-courrier-objet]"), $(".comite-message"), $("[data-bilan]")]) bloc.replaceChildren();
  $(".apercu-mail").srcdoc = "";
  suivi.reset();
  envoi = null;
  contenu.hidden = $("[data-outils]").hidden = $(".nouveau-mot-de-passe").hidden = true;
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
for (const b of $$("[data-etape]")) b.addEventListener("click", () => { etapeChoisie = b.dataset.etape; visibles = 10; afficherAFaire(); });
$("[data-suite]").addEventListener("click", () => { visibles += 20; afficherAFaire(); });
for (const outils of $$(".comite-outils")) outils.addEventListener("input", afficherListe);
$('[name="etape"]').append(...Object.entries(ETAPES).map(([code, titre]) => new Option(titre, code)));
$("[data-actualiser]").addEventListener("click", (e) => agir(e.target, async () => { await charger(); return false; }));
$("[data-quitter]").addEventListener("click", () => deconnecter());
for (const b of $$("[data-ferme]")) b.addEventListener("click", () => b.closest("dialog").close());
$("[data-exporter]").addEventListener("click", async () => {
  erreur.textContent = "";
  try { await exporter(); } catch (e) { console.error(e); erreur.textContent = "Le fichier Excel n'a pas pu être créé. Rechargez la page et réessayez."; }
});
$("[data-choisir-demande]").addEventListener("change", (e) => choisirDemande(e.target.value));
$("[data-confirmer-contiguite]").addEventListener("change", afficherPlaces);
$("[data-valider-attribution]").addEventListener("click", async (e) => {
  const d = parNumero(demandeChoisie), places = [...choisis].map((code) => emplacements.find((p) => p.code.toUpperCase() === code));
  if (await agir(e.currentTarget, () => attribuer(d, places), `${places.map((p) => p.code).join(", ")} : attribué à ${nomDe(d)}`)) {
    etapeChoisie = "placer";
    afficherAFaire();
    afficherPlaces();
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
