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

// ---------- Calculs ----------
const estimer = (d) => prix[d.jours === "deux_jours" ? "deux_jours" : "un_jour"] * d.facade * d.profondeur;
const prioriteInfo = (d) => {
  const date = d.recue_le ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(d.recue_le)) : "";
  const annee = Number(d.edition || edition);
  const avantFinMars = date && date <= `${annee}-03-31`;
  const depuis15Avril = date && date >= `${annee}-04-15`;
  if (avantFinMars && d.situation === "riverain") return { rang: 1, libelle: "P1 · riverain (demande reçue avant le 31 mars)" };
  if (avantFinMars && d.situation === "ancien") return { rang: 2, libelle: "P2 · garde sa place (demande reçue avant le 31 mars)" };
  if (depuis15Avril && d.situation === "ancien_change") return { rang: 3, libelle: "P3 · ancien qui change/modifie sa place" };
  if (depuis15Avril && d.situation === "nouveau" && d.jours === "deux_jours") return { rang: 4, libelle: "P4 · nouveau, deux jours" };
  if (depuis15Avril && d.situation === "nouveau" && d.jours !== "deux_jours") return { rang: 5, libelle: "P5 · nouveau, un jour" };
  return { rang: 99, libelle: "Priorité non définie par les règles fournies pour cette date/catégorie · validation comité requise" };
};
const priorite = (d) => prioriteInfo(d).rang;
const emplacementAttribue = (d) => Boolean(String(d.zone ?? "").trim() && String(d.emplacement ?? "").trim());
const emplacementsDe = (d) => String(d.emplacement ?? "").split(/[,;]+/).map((code) => code.trim().toUpperCase()).filter(Boolean);
const zonesDemandees = (d) => String(d.circuits ?? "").toUpperCase().match(/[A-Z]/g) ?? [];
const emplacementsSouhaites = (d) => String(d.emplacements_souhaites ?? "").split(/[,;]+/).map((code) => code.trim().toUpperCase()).filter(Boolean);
const correspondanceEmplacements = (d) => { const souhaites = emplacementsSouhaites(d); const places = emplacementsDe(d); return souhaites.length && places.length ? places.filter((code) => souhaites.includes(code)).length : 0; };
const preteAPayer = (d) => ["recu", "incomplet"].includes(d.statut) && emplacementAttribue(d) && montantValable(d.montant);
const euros = (n) => enEuros(n, "fr");
const metres = (n) => new Intl.NumberFormat("fr-BE").format(n);
const jourCourt = (d) => new Intl.DateTimeFormat("fr-BE").format(new Date(`${d}T12:00`));
const paye = (d) => d.paye_le ? `Payé le ${jourCourt(d.paye_le)}` : d.paiement_demande_le ? `Demandé le ${jourCourt(d.paiement_demande_le)}` : "";
const quand = (d) => new Intl.DateTimeFormat("fr-BE", { dateStyle: "long", timeStyle: "short" }).format(new Date(d));
const simple = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// ---------- Liste ----------
const filtre = (nom) => $(`.comite-outils [name="${nom}"]`).value;
function choisies() {
  // La communication d'un virement se cherche avec ou sans ses signes : +++261/2270/00155+++ ou 261227000185.
  const mots = simple(filtre("cherche").replace(/[+*]{3}|(?<=\d)\/(?=\d)/g, "")).split(/\s+/).filter(Boolean);
  const attribution = filtre("attribution");
  const parDate = (a, b) => new Date(a.recue_le) - new Date(b.recue_le);
  const ordres = {
    priorite: (a, b) => priorite(a) - priorite(b) || parDate(a, b),
    date: (a, b) => parDate(b, a),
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

function afficherEmplacements() {
  const select = $("#demande-a-attribuer");
  if (!select) return;
  const actif = demandes.filter((d) => d.statut !== "annule").sort((a, b) => priorite(a) - priorite(b) || new Date(a.recue_le) - new Date(b.recue_le));
  const avant = demandeChoisie || select.value;
  select.replaceChildren(new Option("Choisir une demande…", ""));
  for (const d of actif) {
    const option = new Option(`${d.numero} · ${d.prenom} ${d.nom}${emplacementAttribue(d) ? ` · ${d.zone}-${d.emplacement}` : ""}`, d.numero);
    select.add(option);
  }
  select.value = actif.some((d) => d.numero === avant) ? avant : "";
  demandeChoisie = select.value;
  const demande = actif.find((d) => d.numero === demandeChoisie);
  const suggestions = demande ? recommanderEmplacements(demande, emplacements, demandes) : [];
  $("[data-recommandations]").textContent = suggestions.length
    ? `Suggestions : ${suggestions.slice(0, 3).map((s) => `${s.code} (${s.raison}, ${euros(s.prix)})`).join(" · ")}`
    : demande ? "Aucune place disponible ne correspond exactement aux dimensions. Vérifiez la carte et proposez une autre solution." : "";
  const groupe = $(".attribution-emplacements");
  groupe.replaceChildren();
  const ns = "http://www.w3.org/2000/svg";
  for (const place of emplacements) {
    const occupant = actif.find((d) => emplacementsDe(d).includes(place.code));
    const repere = document.createElementNS(ns, "g");
    repere.classList.add("emplacement-repere", occupant ? "occupe" : "libre");
    if (suggestions.some((s) => s.code === place.code)) repere.classList.add("recommande");
    if (occupant && emplacementsSouhaites(occupant).includes(place.code)) repere.classList.add("correspond");
    repere.dataset.emplacement = place.code;
    const x = place.x ?? (place.longitude - 4.749) * 70833;
    const y = place.y ?? (50.4835 - place.latitude) * 111200;
    repere.setAttribute("transform", `translate(${Math.round(x)} ${Math.round(y)})`);
    repere.setAttribute("role", "button");
    repere.setAttribute("tabindex", "0");
    repere.setAttribute("aria-label", occupant ? `${place.code}, ${place.rue} ${place.adresse}, ${euros(place.prix)}, attribué à ${occupant.prenom} ${occupant.nom}. Ouvrir la demande.` : `${place.code}, ${place.rue} ${place.adresse}, ${euros(place.prix)}, libre. Cliquer pour attribuer la demande choisie.`);
    const rond = document.createElementNS(ns, "circle");
    rond.setAttribute("r", "27");
    const texte = document.createElementNS(ns, "text");
    texte.setAttribute("dy", ".35em");
    texte.textContent = place.code;
    repere.append(rond, texte);
    if (occupant) {
      const nom = document.createElementNS(ns, "title");
      nom.textContent = `${occupant.prenom} ${occupant.nom}`;
      repere.append(nom);
    }
    groupe.append(repere);
  }
  const etat = $("[data-attribution-etat]");
  if (demandeChoisie) {
    const d = actif.find((x) => x.numero === demandeChoisie);
    etat.textContent = `Demande choisie : ${d.prenom} ${d.nom}. Cliquez sur un repère libre.`;
  } else etat.textContent = r.serveur
    ? "Choisissez une demande. Les places sont fictives et leur attribution sera enregistrée dans Baserow."
    : "Choisissez une demande pour commencer.";
}
function afficherPaiements() {
  const corps = $("[data-paiements]");
  if (!corps) return;
  const lignes = demandes.filter((d) => ["a_payer", "paye", "place"].includes(d.statut) || (emplacementAttribue(d) && ["recu", "incomplet"].includes(d.statut)));
  corps.replaceChildren(...lignes.map((d) => {
    const tr = document.createElement("tr");
    const action = Object.assign(document.createElement("button"), { type: "button", className: "bouton petit", textContent: d.statut === "paye" || d.statut === "place" ? "Confirmer / renvoyer" : d.statut === "a_payer" ? "Ouvrir l’appel de paiement" : "Vérifier avant paiement" });
    action.addEventListener("click", () => ouvrir(d));
    const cellules = [d.numero, `${d.prenom} ${d.nom}`, d.montant == null ? `À calculer · ${euros(estimer(d))}` : euros(d.montant), [d.zone, d.emplacement].filter(Boolean).join(" · ") || "Aucun emplacement", d.statut === "paye" ? `Reçu le ${d.paye_le || "date non renseignée"}` : r.statuts[d.statut]];
    for (const valeur of cellules) { const td = document.createElement("td"); td.textContent = valeur; tr.append(td); }
    const td = document.createElement("td"); td.append(action); tr.append(td);
    return tr;
  }));
}

function afficherInventaire() {
  const corps = $("[data-inventaire]");
  if (!corps) return;
  const codesOccupes = new Set(demandes.filter((d) => d.statut !== "annule").flatMap(emplacementsDe));
  corps.replaceChildren(...emplacements.map((p) => { const tr = document.createElement("tr"); const vals = [p.code, p.zone, `${p.rue} ${p.adresse}`, `${p.largeur} × ${p.profondeur} m`, p.description || "Description non renseignée", codesOccupes.has(String(p.code).toUpperCase()) ? "Attribué" : "Libre", p.demo ? "Démo" : "À confirmer"]; for (const v of vals) { const td = document.createElement("td"); td.textContent = v; tr.append(td); } return tr; }));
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
    const statut = Object.assign(document.createElement("span"), { className: `pastille pastille-${d.statut}`, textContent: r.statuts[d.statut] });
    const cases = [bouton, `${d.nom} ${d.prenom}`, r.types[d.situation].titre, prioriteInfo(d).libelle, r.jours[d.jours], `${metres(d.facade)} × ${metres(d.profondeur)} m`,
      d.circuits, emplacementAttribue(d) ? `${d.zone}, ${d.emplacement}${correspondanceEmplacements(d) ? " ✓ demandé" : ""}` : "À attribuer", emplacementsSouhaites(d).join(", ") || "Aucun", d.montant == null ? `≈ ${euros(estimer(d))}` : euros(d.montant), statut, paye(d)];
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
  afficherEmplacements();
  $("h2", suivi).textContent = `${d.numero}, ${d.prenom} ${d.nom}`;
  const lien = (href, textContent) => Object.assign(document.createElement("a"), { href, textContent });
  const lignes = [
    ["Reçue le", quand(d.recue_le)],
    ["Priorité", prioriteInfo(d).libelle],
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
  $(".estime", suivi).textContent = `Estimation avec les prix du site : ${euros(estimer(d))}`;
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
  ["Statut", 12, (d) => r.statuts[d.statut]], ["Type", 21, (d) => r.types[d.situation].titre], ["Priorité", 9, priorite],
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
    const propositions = calculerPropositions(demandes, emplacements, prioriteInfo, recommanderEmplacements);
    if (!propositions.length) { cible.textContent = "Aucune demande sans emplacement à traiter."; return; }
    const table = document.createElement("table");
    table.className = "placement-tableau";
    const thead = document.createElement("thead");
    const trh = document.createElement("tr");
    for (const titre of ["Demande", "Priorité", "Proposition", "Critères respectés", "Critères non respectés / à vérifier", "Montant", "Validation"]) {
      const th = document.createElement("th"); th.textContent = titre; trh.append(th);
    }
    thead.append(trh); table.append(thead);
    const tbody = document.createElement("tbody");
    for (const p of propositions) {
      const tr = document.createElement("tr");
      const nombreRespectes = p.criteres?.filter((critere) => critere.respecte).length ?? 0;
      const totalCriteres = p.criteres?.length ?? 0;
      const valeurs = [
        `${p.demande.numero} · ${p.demande.prenom} ${p.demande.nom}`,
        p.priorite,
        p.place ? `${p.place.code} · ${p.place.rue} ${p.place.adresse} · Zone ${p.place.zone}` : (p.erreur || "Aucune place disponible"),
        totalCriteres ? `${nombreRespectes}/${totalCriteres} (${p.taux}%) · ${p.criteres.filter((x) => x.respecte).map((x) => x.libelle).join("; ") || "aucun"}` : "Aucun critère applicable",
        p.criteres?.filter((x) => !x.respecte).map((x) => x.libelle).join("; ") || "Aucun écart identifié",
        p.place ? euros(p.montant) : "—",
      ];
      for (const valeur of valeurs) { const td = document.createElement("td"); td.textContent = valeur; tr.append(td); }
      const td = document.createElement("td");
      const valider = Object.assign(document.createElement("button"), { type: "button", className: "bouton petit", textContent: "Valider cette proposition", disabled: !p.place });
      valider.addEventListener("click", async () => {
        valider.disabled = true;
        try {
          const changes = { zone: p.place.zone, emplacement: p.place.code, montant: p.montant };
          await serveur.modifier(p.demande.numero, changes);
          Object.assign(p.demande, changes);
          await charger();
          await calculerPlacements();
        } catch (e) { valider.disabled = false; cible.textContent = `Validation impossible : ${e.message}`; }
      });
      td.append(valider); tr.append(td); tbody.append(tr);
    }
    table.append(tbody); cible.replaceChildren(table);
  } catch (e) { cible.textContent = `Le calcul n’a pas abouti : ${e.message}`; }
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
$("#demande-a-attribuer").addEventListener("change", (e) => {
  demandeChoisie = e.target.value;
  afficherEmplacements();
});
$(".attribution-emplacements").addEventListener("click", async (e) => {
  const repere = e.target.closest("[data-emplacement]");
  if (!repere) return;
  const place = emplacements.find((x) => x.code === repere.dataset.emplacement);
  const occupant = demandes.find((d) => emplacementsDe(d).includes(place.code));
  if (occupant) { ouvrir(occupant); return; }
  const demande = demandes.find((d) => d.numero === demandeChoisie && d.statut !== "annule");
  if (!demande) {
    $("[data-attribution-etat]").textContent = "Choisissez d’abord une demande dans la liste.";
    $("#demande-a-attribuer").focus();
    return;
  }
  const etat = $("[data-attribution-etat]");
  etat.textContent = `Attribution de ${place.code} à ${demande.prenom} ${demande.nom}…`;
  try {
    const codes = [...new Set([...emplacementsDe(demande), place.code])];
    const zones = [...new Set(codes.map((code) => emplacements.find((x) => x.code === code)?.zone).filter(Boolean))];
    const montant = codes.reduce((somme, code) => somme + (emplacements.find((x) => x.code === code)?.prix ?? 0), 0) || estimer(demande);
    const changements = { zone: zones.join(", "), emplacement: codes.join(", "), montant };
    await serveur.modifier(demande.numero, changements);
    Object.assign(demande, changements);
    afficher();
    etat.textContent = `${place.code} attribué à ${demande.prenom} ${demande.nom}.`;
  } catch (erreur) {
    etat.textContent = `L’attribution n’a pas été enregistrée. ${erreur.message}`;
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
  if (valeurs.jours !== "deux_jours" && valeurs.zone && valeurs.zone !== "J") {
    $(".erreur", suivi).textContent = "Une réservation d’un jour doit être placée dans le circuit J.";
    return suivi.elements.zone.focus();
  }
  if (valeurs.statut === "a_payer" && !emplacementAttribue(valeurs)) {
    $(".erreur", suivi).textContent = "Attribuez une zone et un code emplacement avant de passer la demande à « À payer ».";
    return (suivi.elements.zone.value ? suivi.elements.emplacement : suivi.elements.zone).focus();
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
