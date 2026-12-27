// Page comite.html : la liste des demandes de stand, leur suivi et l'export Excel.
import { ouvrirServeur } from "./reservations-serveur.js";
import { ouvrirExemples } from "./reservations-exemples.js";

const $ = (s, ou = document) => ou.querySelector(s);
const { reservations: r, prix, pdf, edition } = JSON.parse($("#reglages").textContent);
const serveur = r.serveur ? ouvrirServeur(r.serveur) : ouvrirExemples(edition);
const connexion = $(".connexion");
const liste = $(".tableau-demandes");
const erreur = $(".comite-erreur");
const fiche = $(".fiche-demande");
const suivi = $("form", fiche);
const SESSION = "comite-jeton";
let demandes = [];
let ouverte = null;

// ---------- Calculs ----------
const estimer = (d) => prix[d.jours === "deux_jours" ? "deux_jours" : "un_jour"] * d.facade * d.profondeur;
const priorite = (d) => {
  const type = r.types[d.situation];
  return (d.jours !== "deux_jours" && type.priorite_un_jour) || type.priorite;
};
const euros = (n) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(n);
const metres = (n) => new Intl.NumberFormat("fr-BE").format(n);
const quand = (d) => new Intl.DateTimeFormat("fr-BE", { dateStyle: "long", timeStyle: "short" }).format(new Date(d));
const simple = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// ---------- Liste ----------
const filtre = (nom) => $(`.comite-outils [name="${nom}"]`).value;
function choisies() {
  const mots = simple(filtre("cherche")).split(/\s+/).filter(Boolean);
  const parDate = (a, b) => new Date(a.recue_le) - new Date(b.recue_le);
  const ordres = {
    priorite: (a, b) => priorite(a) - priorite(b) || parDate(a, b),
    date: (a, b) => parDate(b, a),
    nom: (a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"),
  };
  return demandes.filter((d) => {
    const texte = simple([d.numero, d.prenom, d.nom, d.localite, d.email, d.gsm, d.zone, d.emplacement].join(" "));
    return mots.every((m) => texte.includes(m))
      && ["situation", "statut", "edition"].every((nom) => !filtre(nom) || String(d[nom]) === filtre(nom));
  }).sort(ordres[filtre("ordre")]);
}

function afficher() {
  const lignes = choisies().map((d) => {
    const tr = document.createElement("tr");
    const bouton = Object.assign(document.createElement("button"), { type: "button", textContent: d.numero });
    bouton.addEventListener("click", () => ouvrir(d));
    const statut = Object.assign(document.createElement("span"), { className: `pastille pastille-${d.statut}`, textContent: r.statuts[d.statut] });
    const cases = [bouton, `${d.nom} ${d.prenom}`, r.types[d.situation].titre, r.jours[d.jours], `${metres(d.facade)} × ${metres(d.profondeur)} m`,
      d.circuits, [d.zone, d.emplacement].filter(Boolean).join(", "), d.montant == null ? `≈ ${euros(estimer(d))}` : euros(d.montant), statut];
    tr.append(...cases.map((c) => { const td = document.createElement("td"); td.append(c); return td; }));
    return tr;
  });
  $("tbody", liste).replaceChildren(...lignes);
  $(".vide", liste).hidden = lignes.length > 0;
  $("[data-exporter]", liste).disabled = !lignes.length;
  $(".compte", liste).textContent = `${lignes.length} ${lignes.length > 1 ? "demandes" : "demande"}`;
}

async function charger() {
  try {
    demandes = await serveur.lister();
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
  liste.hidden = false;
  afficher();
}

function deconnecter(message = "") {
  sessionStorage.removeItem(SESSION);
  demandes = [];
  if (fiche.open) fiche.close();
  $("tbody", liste).replaceChildren();
  liste.hidden = true;
  connexion.hidden = false;
  erreur.textContent = message;
}

// ---------- Fiche d'une demande ----------
function ouvrir(d) {
  ouverte = d;
  $("h2", suivi).textContent = `${d.numero}, ${d.prenom} ${d.nom}`;
  const lien = (href, textContent) => Object.assign(document.createElement("a"), { href, textContent });
  const lignes = [
    ["Reçue le", quand(d.recue_le)],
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
  for (const nom of ["situation", "statut", "zone", "emplacement", "montant", "note"]) suivi.elements[nom].value = d[nom] ?? "";
  $(".estime", suivi).textContent = `Estimation avec les prix du site : ${euros(estimer(d))}`;
  $(".erreur", suivi).textContent = "";
  fiche.showModal();
  fiche.scrollTop = 0;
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
  ["Laissez-passer", 14, (d) => d.laissez_passer], ["Estimation (€)", 14, estimer, "#,##0.00"], ["Montant (€)", 12, (d) => d.montant, "#,##0.00"],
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

// ---------- Boutons ----------
$(".comite-outils").addEventListener("input", afficher);
$("[data-actualiser]").addEventListener("click", charger);
$("[data-quitter]").addEventListener("click", () => deconnecter());
$("[data-exporter]").addEventListener("click", async () => {
  erreur.textContent = "";
  try { await exporter(); } catch (e) { console.error(e); erreur.textContent = "Le fichier Excel n'a pas pu être créé. Rechargez la page et réessayez."; }
});
$("[data-ferme]", fiche).addEventListener("click", () => fiche.close());
$("[data-pdf]", fiche).addEventListener("click", (e) => agir(e.target, async () => {
  const { remplirPdf } = await import("./pdf-stand.js");
  const fichier = await remplirPdf(ouverte, pdf[ouverte.langue]);
  const lien = Object.assign(document.createElement("a"), { href: URL.createObjectURL(fichier), download: fichier.name });
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
}));
$("[data-supprimer]", fiche).addEventListener("click", (e) => {
  if (!confirm(`Effacer pour toujours la demande ${ouverte.numero} ? Pour un désistement, choisissez plutôt le statut « Annulé ».`)) return;
  agir(e.target, async () => { await serveur.supprimer(ouverte.numero); fiche.close(); await charger(); });
});
suivi.addEventListener("submit", (e) => {
  e.preventDefault();
  // Seuls les champs changés partent, pour ne pas écraser le travail d'un collègue.
  const valeurs = { ...Object.fromEntries(new FormData(suivi)), montant: suivi.elements.montant.value === "" ? null : Number(suivi.elements.montant.value) };
  const changements = Object.fromEntries(Object.entries(valeurs).filter(([nom, v]) => v !== ouverte[nom]));
  if (!Object.keys(changements).length) return fiche.close();
  agir($("[type=submit]", suivi), async () => { await serveur.modifier(ouverte.numero, changements); fiche.close(); await charger(); });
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

if (r.serveur) {
  $("[data-quitter]").hidden = false;
  const jeton = sessionStorage.getItem(SESSION);
  if (jeton) { serveur.reprendre(jeton); charger(); } else connexion.hidden = false;
} else charger();
