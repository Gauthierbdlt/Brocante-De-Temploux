// Page comite.html : la connexion, le menu et les données. Chaque partie de la page a son fichier :
// comite-suivi (le tableau), comite-colonnes (les colonnes), comite-glisser, comite-tiroir et comite-fiche (le panneau de droite), comite-demandes, comite-reservations, comite-places (le plan), comite-place (une place), comite-brocanteurs, comite-paiements, comite-emails, comite-benevoles, comite-regles, comite-commande (la recherche et le clavier).
// Les règles (états, priorités, prix, doublons) sont dans regles.js, le même fichier que sur le serveur.
import { ouvrirBenevoles } from "./comite-benevoles.js";
import { ouvrirBrocanteurs } from "./comite-brocanteurs.js";
import { CTRL_K, ouvrirCommande } from "./comite-commande.js";
import { ajouterDemande, ouvrirDemandes } from "./comite-demandes.js";
import { ouvrirEmails } from "./comite-emails.js";
import { $, $$, el, exporter, fenetre, jourCourt, ligne, moment, pluriel, simple } from "./comite-outils.js";
import { noteEnAttente } from "./comite-fiche.js";
import { ouvrirPaiements } from "./comite-paiements.js";
import { ouvrirPlace } from "./comite-place.js";
import { ouvrirPlaces } from "./comite-places.js";
import { ouvrirRegles } from "./comite-regles.js";
import { ouvrirReservations } from "./comite-reservations.js";
import { ouvrirSuivi } from "./comite-suivi.js";
import { ouvrirTiroir } from "./comite-tiroir.js";
import { ouvrirExemples } from "./exemples.js";
import { ENVOIS } from "./modeles-courrier.js";
import { communication } from "./paiement.js";
import { occupations } from "./regles.js";
import { ouvrirServeur } from "./reservations-serveur.js";

const { adresse, reglages, edition: courante, samedi } = JSON.parse($("#reglages").textContent);
// « comite.html?essai » montre la page avec des personnes inventées, sans toucher aux vraies données.
const essai = !adresse || new URLSearchParams(location.search).has("essai");
const serveur = ouvrirServeur((!essai && adresse) || ouvrirExemples(reglages, courante, samedi));
const contenu = $(".comite-contenu"), erreur = $(".comite-erreur");
const SESSION = "comite-jeton";
const TABLEAUX = ["emplacements", "brocanteurs", "demandes", "reservations", "benevoles", "taches", "courriers", "modeles", "releves"];

const donnees = Object.fromEntries(TABLEAUX.map((t) => [t, []]));
let version = 0, edition = courante, vue = "", vues = {};

// ---------- Données ----------
function noter({ maj = {}, efface = {} }) {
  version++;
  for (const [nom, lignes] of Object.entries(maj)) for (const l of lignes) {
    const rang = donnees[nom].findIndex((x) => x.id === l.id);
    if (rang < 0) donnees[nom].push(l); else donnees[nom][rang] = l;
  }
  for (const [nom, ids] of Object.entries(efface)) donnees[nom] = donnees[nom].filter((l) => !ids.includes(l.id));
}
/** Le compte, les prix, les règles et les profils vérifiés, tels qu'ils sont dans Baserow. */
function noterReglages({ paiement, tarifs, regles, differents }) { Object.assign(reglages.paiement, paiement); Object.assign(c, { tarifs, regles, differents }); }
async function charger() {
  const [actuels, ...listes] = await Promise.all([serveur.reglages(), ...TABLEAUX.map((t) => serveur.liste(t))]);
  noterReglages(actuels);
  TABLEAUX.forEach((t, i) => { donnees[t] = listes[i]; });
  version++;
}
/** Ce que toutes les parties de la page partagent. */
const c = {
  serveur, donnees, reglages, erreur, essai,
  /** La place choisie sur le plan pour une personne, en attendant sa fiche : { demande, reservation, place }. */
  placePour: null,
  get edition() { return edition; },
  /** Change à chaque écriture : ce qui est gardé en mémoire d'une version à l'autre est périmé. */
  get version() { return version; },
  trouver: (tableau, id) => donnees[tableau].find((l) => l.id === id),
  prises: (sauf) => occupations(donnees.reservations, edition, sauf),
  reservationsDe: (brocanteur) => donnees.reservations.filter((r) => r.brocanteur.includes(brocanteur.id)).sort((a, b) => b.edition - a.edition),
  placesDe: (r) => r.emplacements.map((id) => c.trouver("emplacements", id)).filter(Boolean),
  aller: (ou) => { if (location.hash.slice(1) === ou) afficher(); else location.hash = ou; },
  afficher: () => afficher(),
  /** Bloque le bouton, fait l'action, met la page à jour. L'erreur s'affiche là où la personne regarde. */
  async agir(b, action, message) {
    const texte = b.textContent, ici = $(".erreur", b.closest("dialog, .fiche-suite, .fiche-notes, .fiche-autres, .comite-fiche, .comite-emails") ?? document.createElement("p")) ?? erreur;
    ici.textContent = "";
    $(".comite-message").hidden = true;
    b.disabled = true;
    b.textContent = "Un instant…";
    try {
      const reponse = await action();
      if (reponse?.maj || reponse?.efface) noter(reponse);
      afficher();
      if (message) dire(message);
      return true;
    } catch (e) {
      if (e.code === 401) { for (const d of $$("dialog[open]")) d.close(); quitter("Votre session est terminée. Reconnectez-vous : la dernière action n'est pas enregistrée."); } else {
        if (!e.code) console.error(e);
        ici.textContent = e.code ? `Cela n'a pas marché. ${e.message}.`.replace(/\.\.$/, ".") : "Le serveur ne répond pas. Vérifiez votre connexion et réessayez.";
        ici.scrollIntoView({ block: "center" });
      }
      return false;
    } finally { b.disabled = false; b.textContent = texte; }
  },
  noter, noterReglages, charger, dire,
  async exporter(b, ...quoi) {
    erreur.textContent = "";
    b.disabled = true;
    try { await exporter(...quoi); } catch (e) { console.error(e); erreur.textContent = "Le fichier Excel n'a pas pu être créé. Rechargez la page et réessayez."; }
    b.disabled = false;
  },
  /** Ce qui a été fait sur une fiche, demandé seulement quand on l'ouvre. */
  historique(references, titre = "Historique") {
    const ul = el("ul", { className: "comite-documents" });
    const d = el("details", { className: "comite-modifier" }, el("summary", {}, titre), ul);
    d.addEventListener("toggle", async () => {
      if (!d.open || ul.childElementCount) return;
      try {
        const lignes = await serveur.historique([references].flat());
        ul.replaceChildren(...lignes.map((h) => el("li", {}, h.quoi, el("small", {}, `${moment(h.quand)}, ${h.qui}`))));
        if (!lignes.length) ul.append(el("li", {}, "Rien pour l'instant."));
      } catch (e) { ul.replaceChildren(el("li", {}, `L'historique ne s'ouvre pas. ${e.message}`)); }
    });
    return d;
  },
  /** Montre l'e-mail avant l'envoi. « preparer » demande l'aperçu, « envoyer » fait partir. */
  courrier({ titre, champs = [], preparer, envoyer, message, oui = "Envoyer" }) {
    const cadre = el("iframe", { className: "apercu-mail", title: "Aperçu de l'e-mail", sandbox: "" }), a = el("dd"), objet = el("dd");
    const d = fenetre({ titre, champs, oui, contenu: [el("p", { className: "aide" }, "Rien ne part avant que vous cliquiez sur le bouton du bas.")], envoyer: (v, b) => c.agir(b, () => envoyer(v), message) });
    $(".erreur", d).before(el("dl", {}, el("dt", {}, "À"), a, el("dt", {}, "Objet"), objet), cadre);
    const montrer = async () => {
      const v = Object.fromEntries(new FormData($("form", d)));
      try {
        const mail = await preparer(v);
        a.textContent = mail.a || "Pas d'adresse e-mail"; objet.textContent = mail.objet; cadre.srcdoc = mail.message; $(".erreur", d).textContent = "";
      } catch (e) { $(".erreur", d).textContent = e.message; }
    };
    for (const ch of champs) $("form", d).elements[ch.nom].addEventListener("change", montrer);
    montrer();
    return d;
  },
};

// ---------- Affichage ----------
let minuterie;
function dire(message) {
  const p = $(".comite-message");
  p.textContent = message;
  p.hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { p.hidden = true; }, 6000);
}
/** Ces fiches s'ouvrent dans le panneau de droite, par-dessus la page où l'on est. */
const FICHES = ["demandes", "reservations", "emplacements"];
let hauteur = [0, 0], retour = "suivi", derniere = "", tiroir = null; // où en était la liste du suivi, où revient « Fermer », la dernière fiche, le panneau
/** L'adresse dit quoi montrer : #suivi, ou #reservations/12 pour une fiche. */
function afficher() {
  if (contenu.hidden) return;
  const [nom, id] = location.hash.slice(1).split("/"), fiche = FICHES.includes(nom) && Number(id) > 0;
  const avant = vue, suivi = page("suivi"), ouverte = !$("[data-tiroir]").hidden;
  if (avant === "suivi") hauteur = [suivi.scrollTop, scrollY];
  // Une fiche garde la page d'où l'on vient. Seul un profil de brocanteur doit se rouvrir à la fermeture.
  if (!avant && nom === "emplacements") retour = nom;
  if (!fiche) retour = nom === "brocanteurs" && id ? `${nom}/${id}` : vues[nom] ? nom : "suivi";
  const [fond, idFond] = fiche ? retour.split("/") : [retour.split("/")[0], id];
  vue = fond;
  for (const p of $$("[data-page]")) p.hidden = p.dataset.page !== vue;
  for (const a of $$("[data-vue]")) if (a.dataset.vue === vue) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  const annees = [...new Set([courante, ...donnees.reservations.map((r) => r.edition), ...donnees.demandes.map((d) => d.edition)])].filter(Boolean).sort((a, b) => b - a);
  $("[data-edition]").replaceChildren(...annees.map((n) => new Option(`Édition ${n}`, n, false, n === edition)));
  vues[vue].afficher(idFond ? Number(idFond) : null);
  contenu.classList.toggle("fiche-ouverte", Boolean(idFond));
  // Le suivi et le plan se serrent pour rester lisibles à côté de la fiche ; les autres pages passent dessous.
  contenu.classList.toggle("cote-a-cote", fiche && ["suivi", "emplacements"].includes(vue));
  contenu.classList.toggle("etroit", fiche && nom === "emplacements");
  if (fiche) tiroir.afficher(nom, Number(id)); else tiroir.cacher();
  for (const e of $$(".ouverte", contenu)) e.classList.remove("ouverte");
  // Dans la page : la ligne ouverte, et en bleu les places de la personne ou la place ouverte.
  const places = !fiche ? [] : nom === "emplacements" ? [Number(id)] : nom === "reservations" ? c.trouver(nom, Number(id))?.emplacements ?? [] : [];
  const dessines = fiche ? [$(`[data-fiche="${nom}/${id}"]`, suivi), ...(vue === "emplacements" ? places.map((n) => $(`.comite-stand[href="#emplacements/${n}"]`, page(vue))) : [])].filter(Boolean) : [];
  for (const e of dessines) e.classList.add("ouverte");
  if (derniere !== `${nom}/${id}`) dessines.at(-1)?.scrollIntoView({ block: "nearest" });
  if (!fiche && ouverte && derniere) $(vue === "emplacements" ? `.comite-stand[href="#${derniere}"]` : `[data-fiche="${derniere}"] .qui a`, page(vue))?.focus({ preventScroll: true });
  derniere = fiche ? `${nom}/${id}` : "";
  if (vue === "suivi" && avant !== vue) { suivi.scrollTop = hauteur[0]; scrollTo(0, hauteur[1]); }
}

/** Tant qu'un e-mail est en route, le suivi regarde chaque minute s'il est parti. */
setInterval(async () => {
  if (contenu.hidden || document.hidden || !donnees.courriers.some((m) => ["a_envoyer", "en_cours"].includes(m.statut) && Date.now() - Date.parse(m.cree_le) < 36e5)) return;
  try {
    donnees.courriers = await serveur.liste("courriers");
    version++;
    if (vue === "suivi" && !$("dialog[open]") && !noteEnAttente() && !document.activeElement?.matches("input, textarea, select, .comite-suivi *, .comite-colonnes *, [data-tiroir] *")) afficher();
  } catch { /* la prochaine action dira ce qui ne va pas */ }
}, 6e4);

// ---------- Connexion ----------
const connexion = $("[data-connexion]"), route = $("[data-installation]");
function quitter(message = "") {
  sessionStorage.removeItem(SESSION);
  serveur.reprendre("");
  for (const t of TABLEAUX) donnees[t] = []; // rien de personnel ne reste dans la page
  $(".comite").classList.remove("ouvert");
  contenu.hidden = true;
  if (message) sessionStorage.setItem("comite-message", message);
  location.reload();
}
async function entrer() {
  const attente = $("[data-chargement]");
  attente.hidden = false;
  try {
    await charger();
    connexion.hidden = route.hidden = true;
    contenu.hidden = false;
    $(".comite").classList.add("ouvert");
    afficher();
  } catch (e) {
    if (e.code === 401) { sessionStorage.removeItem(SESSION); connexion.hidden = false; } else { erreur.textContent = `La page ne s'est pas ouverte. ${e.message}`; $("[data-reessayer]").hidden = false; }
  }
  attente.hidden = true;
}
const soumettre = (f, action) => f.addEventListener("submit", async (e) => {
  e.preventDefault();
  const b = $("[type=submit]", f), texte = b.textContent;
  b.disabled = true; b.textContent = "Un instant…"; erreur.textContent = "";
  try { await action(f.elements); } catch (x) { erreur.textContent = x.code ? x.message : "Le serveur ne répond pas. Vérifiez votre connexion et réessayez."; }
  b.disabled = false; b.textContent = b.dataset.texte ?? texte;
});
soumettre(connexion, async ({ email, mot_de_passe: secret }) => {
  sessionStorage.setItem(SESSION, await serveur.connecter(email.value.trim(), secret.value));
  secret.value = "";
  await entrer();
});
/** Une case qui écrit son état dans « choix[cle] ». */
function caseA(choix, cle, titre, cochee) {
  choix[cle] = cochee;
  return el("label", { className: "comite-radio" }, el("input", { type: "checkbox", checked: cochee, onchange: (e) => { choix[cle] = e.target.checked; } }), el("span", {}, titre));
}
/** L'adresse et le nom que l'exposant voit. « choix.boite() » donne ce qu'il faut changer dans Baserow, ou rien. */
function choixExpediteur(choix, actuel) {
  const champ = (cle, titre, valeur, aide, plus) => el("div", { className: "champ" }, el("label", { htmlFor: `boite-${cle}` }, titre), el("input", { id: `boite-${cle}`, type: "text", value: valeur, ...plus }), aide && el("p", { className: "aide" }, aide));
  const champs = el("div", { hidden: !actuel },
    champ("nom", "Nom que l'exposant voit", actuel?.nom || "Reservation Brocante de Temploux"),
    champ("adresse", "Adresse", actuel?.adresse || reglages.site.adresse_reservation, "", { type: "email" }),
    champ("secret", "Mot de passe de cette boîte mail", "", actuel ? "Laissez vide pour garder celui d'avant." : "Celui de la boîte, pas celui de Baserow. Baserow le garde, le site ne le garde pas.", { type: "password", autocomplete: "off" }),
    champ("serveur", "Serveur d'envoi", actuel?.serveur || "mail.infomaniak.com", "Ne changez rien si la boîte est chez Infomaniak."),
    champ("identifiant", "Identifiant, seulement s'il n'est pas l'adresse", actuel && actuel.identifiant !== actuel.adresse ? actuel.identifiant : ""));
  const autre = caseA(choix, "autreBoite", "Choisir l'adresse et le nom de l'expéditeur", Boolean(actuel));
  autre.addEventListener("change", () => { champs.hidden = !choix.autreBoite; });
  choix.boite = () => {
    const v = (cle) => $(`#boite-${cle}`, champs).value;
    if (!choix.autreBoite) return actuel ? { serveurBaserow: true } : undefined;
    return { nom: v("nom"), adresse: v("adresse"), serveur: v("serveur"), identifiant: v("identifiant"), motDePasse: v("secret") };
  };
  return el("div", { className: "comite-expediteur" }, el("p", {}, el("strong", {}, "Expéditeur : "), actuel ? `${actuel.nom}, ${actuel.adresse}` : "la boîte réglée sur le serveur Baserow"), autre, champs);
}
/** Ajoute ce qui manque dans Baserow, après l'avoir montré : le premier clic donne la liste, le second ajoute. */
function ouvrirPreparation(etat) {
  let vu = false;
  return async (bouton, email, secret, choix) => {
    if (!vu) {
      etat.textContent = "Je compare avec Baserow…";
      const { fait, autres, envois, actifs = [], anciens = [], attente = [], expediteur } = await serveur.installer(email, secret, { apercu: true });
      // Une ligne par tableau : ses colonnes sont réunies.
      const parTableau = {};
      for (const f of fait) { const [nom, quoi] = f.split(" : "); (parTableau[nom] ??= []).push(quoi?.replace(/^colonne /, "")); }
      const lignes = Object.entries(parTableau).map(([nom, quoi]) => quoi[0] ? `${nom} : ${quoi.join(", ")}` : nom);
      etat.replaceChildren(...[
        el("p", {}, fait.length ? "Voici ce qui manque dans Baserow. Rien n'est encore ajouté, et vos données ne changeront pas." : "Il ne manque rien dans les tableaux."),
        lignes.length && el("ul", { className: "comite-manque" }, ...lignes.map((f) => el("li", {}, f))),
        choix && autres.length && el("fieldset", { className: "comite-reglages" }, el("legend", {}, "Anciens workflows à arrêter"), el("p", { className: "aide" }, "Ils sont actifs dans Baserow et refont ce que le site fait déjà : un second e-mail part, ou un profil réuni revient en double. Ils restent dans Baserow, où vous pouvez les relancer."),
          autres.map((w) => caseA(choix.arreter, w.id, w.nom, true))),
        choix && el("fieldset", { className: "comite-reglages" }, el("legend", {}, "E-mails qui partent"), el("p", { className: "aide" }, "Chaque e-mail a son workflow « VF » dans Baserow. Une case cochée envoie de vrais e-mails."),
          Object.entries(ENVOIS).map(([genre, nom]) => caseA(choix.envois, genre, `${nom} (${actifs.includes(genre) ? "déjà actif" : "pas encore actif"})`, envois[genre])),
          choixExpediteur(choix, expediteur),
          el("p", { className: "aide" }, `L'avis au comité part à ${reglages.site.adresse_reservation}.`),
          anciens.length > 0 && el("p", { className: "aide" }, `${pluriel(anciens.length, "ancien workflow du site s'arrête", "anciens workflows du site s'arrêtent")} en même temps, pour que rien ne parte deux fois.`),
          attente.length ? el("div", {}, el("p", { className: "comite-souci" }, `${pluriel(attente.length, "e-mail attend", "e-mails attendent")} :`), el("ul", {}, attente.map((m) => el("li", {}, `${ENVOIS[m.genre]?.slice(6) ?? m.genre} : ${m.a}`))), caseA(choix, "jeter", "Ne pas envoyer ces e-mails en attente", attente.some((m) => !actifs.includes(m.genre))), el("p", { className: "aide" }, "Si elle n'est pas cochée, ils partent pour de vrai.")) : el("p", {}, "Aucun e-mail n'attend."))].filter(Boolean));
      if (choix) choix.attente = attente.map((m) => m.id);
      vu = true;
      bouton.dataset.texte = choix ? "Enregistrer" : fait.length ? "Ajouter ce qui manque" : "Continuer";
      return null;
    }
    const boite = choix?.boite(), faits = [];
    for (let tour = 1; tour <= 30; tour++) {
      const bilan = await serveur.installer(email, secret, choix && { envois: choix.envois, arreter: Object.keys(choix.arreter).filter((id) => choix.arreter[id]).map(Number), annuler: choix.jeter ? choix.attente : [], expediteur: boite && { ...boite, faits } });
      faits.splice(0, faits.length, ...bilan.faits ?? []);
      etat.textContent = `Étape ${tour}. ${bilan.fait.at(-1) ?? ""}`;
      if (bilan.fini) return bilan;
    }
    throw Object.assign(new Error("La préparation ne se termine pas. Réessayez."), { code: 500 });
  };
}
const preparer = ouvrirPreparation($("[data-installation-etat]"));
soumettre(route, async ({ email, mot_de_passe: secret }) => {
  if (!await preparer($("[type=submit]", route), email.value.trim(), secret.value)) return;
  sessionStorage.setItem(SESSION, await serveur.connecter(email.value.trim(), secret.value));
  secret.value = "";
  await entrer();
  dire("Baserow est prêt.");
});
$("[data-activer]").addEventListener("click", () => {
  const etat = el("div", { role: "status" }), suite = ouvrirPreparation(etat), choix = { envois: {}, arreter: {} };
  const f = fenetre({
    titre: "Préparer Baserow, régler les e-mails", oui: "Voir les réglages",
    contenu: [el("p", {}, "La page compare vos tableaux avec ce dont elle a besoin, et montre ce qui manque avant de l'ajouter. Vos données ne changent pas."), etat],
    champs: [{ nom: "email", titre: "E-mail d'un administrateur Baserow", type: "email", required: true, autocomplete: "username" }, { nom: "secret", titre: "Mot de passe Baserow", type: "password", required: true, autocomplete: "current-password" }],
    async envoyer(v, b) {
      let bilan = null;
      const reussi = await c.agir(b, async () => { bilan = await suite(b, v.email, v.secret, choix); });
      if (b.dataset.texte) b.textContent = b.dataset.texte;
      if (bilan) { const n = Object.values(bilan.envois).filter(Boolean).length; dire(n ? `Réglages enregistrés : ${pluriel(n, "type d'e-mail actif", "types d'e-mails actifs")}.` : "Réglages enregistrés. Aucun e-mail ne part."); }
      return reussi && Boolean(bilan);
    },
  });
  if (essai) { $(".boutons", f).remove(); $(".erreur", f).textContent = "Dans la version d'essai, il n'y a rien à préparer."; }
});
for (const b of $$("[data-ferme]")) b.addEventListener("click", () => b.closest("dialog").close());
for (const b of $$("[data-actualiser]")) b.addEventListener("click", () => contenu.hidden ? location.reload() : c.agir(b, charger, "À jour."));
$("[data-quitter]").addEventListener("click", () => quitter());
$("[data-edition]").addEventListener("change", (e) => { edition = Number(e.target.value); c.aller(vue); });
addEventListener("hashchange", () => { for (const d of $$("dialog[open]")) d.close(); afficher(); });

// ---------- Les parties de la page ----------
const page = (nom) => $(`[data-page="${nom}"]`);
const equipe = ouvrirBenevoles({
  $, $$, el, ligne, agir: c.agir, simple, samedi, jour: jourCourt, pluriel, erreur,
  exporter: (...quoi) => exporter(...quoi),
  serveur: {
    tache: ({ id, ...v }) => id ? serveur.modifier("taches", id, v) : serveur.creer("taches", v), effacerTache: (id) => serveur.supprimer("taches", id),
    benevole: ({ id, ...v }) => id ? serveur.modifier("benevoles", id, v) : serveur.creer("benevoles", v), effacerBenevole: (id) => serveur.supprimer("benevoles", id),
  },
  donnees: () => ({ benevoles: donnees.benevoles, taches: donnees.taches.map((t) => ({ ...t, jour: t.jour ?? "" })).sort((a, b) => (a.jour || "9").localeCompare(b.jour || "9") || a.debut.localeCompare(b.debut)) }),
});
const demandes = ouvrirDemandes(c), reservations = ouvrirReservations(c);
vues = {
  suivi: ouvrirSuivi(c, page("suivi"), {
    manqueBenevoles: () => equipe.manque(), montrer: (liste, onglet) => { vues[liste].montrer(onglet); c.aller(liste); },
    demanderPaiement: (r) => reservations.demanderPaiement(r),
    exports: { demandes: (...q) => demandes.exporter(...q), reservations: (...q) => reservations.exporter(...q), communication: (r) => r ? `${communication(r)} ${communication(r).replace(/\D/g, "")}` : "" },
  }),
  emplacements: ouvrirPlaces(c, page("emplacements")),
  brocanteurs: ouvrirBrocanteurs(c, page("brocanteurs")),
  paiements: ouvrirPaiements(c, page("paiements")),
  emails: ouvrirEmails(c, page("emails")),
  benevoles: equipe,
  regles: ouvrirRegles(c, page("regles")),
};
tiroir = ouvrirTiroir(c, $("[data-tiroir]"), { fiches: { demandes: demandes.rendre, reservations: reservations.rendre, emplacements: ouvrirPlace(c, { fermer: () => c.aller(retour) }) }, ordre: () => vues.suivi.ordre(), fermer: () => c.aller(retour) });

const commande = ouvrirCommande(c, {
  texteDe: vues.suivi.texteDe,
  pages: $$("[data-vue]").map((a) => ({ titre: a.textContent.trim(), ou: a.dataset.vue })),
  actions: [{ titre: "Ajouter une demande", aussi: "nouvelle personne exposant", faire: () => ajouterDemande(c) }, { titre: "Envoyer les places et les paiements", aussi: "e-mail facture", ou: "paiements" }, { titre: "Importer le relevé de la banque", aussi: "csv virement", ou: "paiements" }],
});
$("[data-touche]").textContent = CTRL_K;
$("[data-chercher]").addEventListener("click", commande.demander);
$("[data-raccourcis]").addEventListener("click", commande.aider);

erreur.textContent = sessionStorage.getItem("comite-message") ?? "";
sessionStorage.removeItem("comite-message");
$("[data-quitter]").hidden = essai;
$("[data-avis-essai]").hidden = !essai;
try {
  if (essai || sessionStorage.getItem(SESSION)) { serveur.reprendre(sessionStorage.getItem(SESSION) ?? "essai"); await entrer(); }
  else (await serveur.prete() ? connexion : route).hidden = false;
} catch (e) {
  erreur.textContent = e.code ? e.message : "Le serveur ne répond pas. Vérifiez votre connexion et réessayez.";
  $("[data-reessayer]").hidden = false;
}
