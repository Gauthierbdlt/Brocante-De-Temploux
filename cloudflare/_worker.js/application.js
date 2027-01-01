// L'application du comité : reçoit les demandes de stand, suit les réservations, les places et les brocanteurs.
// Les adresses et les réponses sont décrites dans RESERVATIONS.md. Rien ici ne connaît Baserow ni l'hébergeur : « base » vient
// de base.js, ou de style/exemples.js pour la page d'essai.
import { creerAgenda, installeVendredi, lienGoogle } from "./agenda.js";
import { creerConfirmation } from "./confirmation.js";
import { ouvrirCourrier } from "./courrier.js";
import { AU_COMITE, AVEC_DONNEES, exemple, MODELES, PHOTO_VALABLE } from "./modeles-courrier.js";
import { COMPTE_ESSAI, compteValable, estCompteEssai, montantValable, presenterCompte } from "./paiement.js";
import { CHAMPS_PROFIL, etatsParJour, JOURS, occupations, jourAValider, refusPlace, semblables, totaux } from "./regles.js";
import { Refus } from "./refus.js";
import { choix as titres, coteDe } from "./tableaux.js";

const CORPS_MAX = 2_000_000;
const DELAI_CORRECTION = 48 * 3600 * 1000; // Baserow ne garde que le jour de la demande, pas l'heure
const DEMANDES_PAR_HEURE = 150; // au-delà, c'est sans doute un robot

// ---------- Ce que chaque champ accepte ----------
const refuser = (nom) => { throw new Refus(400, `Réponse incorrecte : ${nom}`); };
const texte = (maximum, obligatoire = false) => (v, nom) => {
  const t = String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  return t.length > maximum || (obligatoire && !t) ? refuser(nom) : t;
};
const choix = (...possibles) => (v, nom) => possibles.includes(v) ? v : refuser(nom);
const parmi = (tableau, champ, vide = false) => choix(...Object.keys(titres(tableau, champ)), ...(vide ? [""] : []));
const nombre = (minimum, maximum) => (v, nom) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return n >= minimum && n <= maximum ? n : refuser(nom);
};
const vide = (regle, sinon = null) => (v, nom) => v === null || v === undefined || v === "" ? sinon : regle(v, nom);
const entier = (minimum, maximum) => (v, nom) => { const n = nombre(minimum, maximum)(v, nom); return Number.isInteger(n) ? n : refuser(nom); };
const booleen = (v, nom) => typeof v === "boolean" ? v : refuser(nom);
const email = (v, nom) => {
  const t = String(v ?? "").trim();
  return t.length <= 200 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(t) ? t : refuser(nom);
};
const date = (v, nom) => {
  const t = String(v);
  return /^20\d\d-\d\d-\d\d$/.test(t) && new Date(`${t}T00:00:00Z`).toJSON()?.startsWith(t) ? t : refuser(nom);
};
const heure = (v, nom) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : refuser(nom);
const id = (v, nom = "identifiant") => Number.isInteger(v) && v > 0 ? v : refuser(nom);
const ids = (maximum) => (v, nom) => Array.isArray(v) && v.length <= maximum ? [...new Set(v.map((x) => id(x, nom)))] : refuser(nom);
const lienWeb = (v, nom) => { const t = texte(300)(v, nom); return !t || /^https:\/\//.test(t) ? t : refuser(nom); };

const numeroTelephone = (obligatoire) => (v, nom) => {
  const t = texte(30, obligatoire)(v, nom), chiffres = t.replace(/\D/g, "").length;
  return t && (chiffres < 8 || chiffres > 15) ? refuser(nom) : t;
};
const PERSONNE = {
  nom: texte(80, true), prenom: texte(80, true), rue: texte(150, true), code_postal: texte(12, true), localite: texte(80, true),
  email, telephone: numeroTelephone(true), societe: texte(120), tva: texte(30),
};
const SOUHAIT = {
  marchandises: texte(1000, true), present: booleen, meme_place: booleen, places_precedentes: texte(200), changer_taille: booleen, circuit: texte(80),
  longueur: vide(nombre(1, 200)), profondeur: vide(nombre(0.5, 10)), duree: parmi("demandes", "duree"), remarques: texte(1000),
};
const DEMANDE = { edition: entier(2026, 2100), langue: choix("fr", "en", "nl"), ...PERSONNE, ...SOUHAIT };
// À une permanence, une personne peut ne pas avoir d'e-mail, ou ne pas connaître tous les détails.
const PERSONNE_COMITE = {
  ...PERSONNE, prenom: texte(80), rue: texte(150), code_postal: texte(12), localite: texte(80), telephone: numeroTelephone(false), email: vide(email, ""),
  pays: texte(60), riverain: booleen, langue: choix("fr", "en", "nl"),
};
const TABLEAUX_COMITE = {
  demandes: { ...PERSONNE_COMITE, ...SOUHAIT, marchandises: texte(1000), edition: entier(2026, 2100), note: texte(2000), statut: parmi("demandes", "statut") },
  brocanteurs: { ...PERSONNE_COMITE, reduction: vide(nombre(0, 100)), remarques: texte(2000) },
  emplacements: {
    numero: texte(20, true), circuit: parmi("emplacements", "circuit"), longueur: nombre(0, 99), profondeur: nombre(0, 99), adresse: texte(200),
    statut: parmi("emplacements", "statut"), remarques: texte(2000), carte: lienWeb,
  },
  reservations: {
    emplacements: ids(60), duree: parmi("reservations", "duree"), prix: vide(nombre(0, 99999.99)), statut: parmi("reservations", "statut"),
    montant_paye: vide(nombre(0, 99999.99)), paye_le: vide(date), mode_paiement: parmi("reservations", "mode_paiement", true), commentaires: texte(2000),
  },
  benevoles: {
    prenom: texte(80), nom: texte(80, true), email: vide(email, ""), gsm: texte(30), disponible: parmi("benevoles", "disponible", true),
    statut: parmi("benevoles", "statut"), souhait: texte(500), note: texte(1000), edition: entier(2026, 2100),
  },
  taches: {
    titre: texte(100, true), jour: vide(date), debut: vide(heure, ""), fin: vide(heure, ""), lieu: texte(100), besoin: entier(1, 200), responsable: texte(100),
    detail: texte(1000), inscrits: ids(200), edition: entier(2026, 2100),
  },
};
const TARIFS = Object.fromEntries(["un_jour", "deux_jours", "chapiteau_un_jour", "chapiteau_deux_jours"].map((n) => [n, nombre(0.01, 999)]));
const LISTES = ["emplacements", "brocanteurs", "demandes", "reservations", "benevoles", "taches", "modeles"];
const NOMS = { emplacements: "Emplacement", brocanteurs: "Brocanteur", demandes: "Demande", reservations: "Réservation", benevoles: "Bénévole", taches: "Tâche", releves: "Paiement" };
const MOUVEMENT = { recu_le: date, montant: nombre(0.01, 99999.99), payeur: texte(150), communication: texte(500) }, MOUVEMENTS_MAX = 2000;
const LANGUES = ["fr", "en", "nl"], PHOTO_MAX = 1_500_000;
const MODELE = { photo: (v, nom) => { const t = texte(300)(v, nom); return PHOTO_VALABLE.test(t) ? t : refuser(nom); }, ...Object.fromEntries(LANGUES.flatMap((l) => [[`titre_${l}`, texte(150, l === "fr")], [`objet_${l}`, texte(200, l === "fr")], [`texte_${l}`, texte(6000, l === "fr")]])) };
/** Le samedi de la brocante : le troisième week-end d'août. Il sert à retrouver les jours d'une édition passée. */
const samediDe = (annee) => Date.UTC(annee, 7, 21 - (new Date(Date.UTC(annee, 7, 15)).getUTCDay() + 7) % 7);
const lire = (regles, corps) => Object.fromEntries(Object.entries(regles).map(([nom, regle]) => [nom, regle(corps[nom], nom)]));
const lirePresents = (regles, corps) => Object.fromEntries(Object.entries(corps).map(([nom, v]) => [nom, Object.hasOwn(regles, nom) ? regles[nom](v, nom) : refuser(nom)]));

// ---------- Outils ----------
const ENTETES = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE",
  "Cache-Control": "no-store",
};
export const repondre = (corps, status = 200) => Response.json(corps, { status, headers: ENTETES });
async function empreinte(t) {
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  return [...octets].map((o) => o.toString(16).padStart(2, "0")).join("");
}
export async function lireCorps(req) {
  const brut = await req.text();
  if (brut.length > CORPS_MAX) throw new Refus(413, "Envoi trop lourd");
  try {
    const corps = JSON.parse(brut);
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch { /* réponse ci-dessous */ }
  throw new Refus(400, "Envoi illisible");
}
// La page de l'exposant garde un secret : lui seul peut corriger sa demande.
async function lireReference(corps) {
  if (typeof corps.reference !== "string" || !/^[\w-]{32,64}$/.test(corps.reference)) throw new Refus(400, "Référence absente");
  return await empreinte(corps.reference);
}
const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
const trouvee = (ligne, nom) => { if (!ligne) throw new Refus(404, `${NOMS[nom] ?? "Ligne"} introuvable. Actualisez la page`); return ligne; };
/** Les réponses qui n'ont plus de sens sont vidées : un nouvel exposant n'a pas d'ancienne place. */
function ranger(d) {
  const meme = d.present && d.meme_place, change = !meme || d.changer_taille;
  return { ...d, meme_place: meme, places_precedentes: d.present ? d.places_precedentes : "", changer_taille: meme && d.changer_taille,
    circuit: change ? d.circuit : "", longueur: change ? d.longueur : null, profondeur: change ? d.profondeur : null };
}

/** Baserow garde le numéro de TVA comme un nombre : celui d'un autre pays va dans les remarques. */
function rangerTva(v, avant = "") {
  if (!v.tva || /^(BE)?[\s.\d-]*$/i.test(v.tva)) return v;
  return { ...v, tva: "", remarques: [v.remarques ?? avant, `N° TVA étranger : ${v.tva}`].filter(Boolean).join("\n") };
}

/** « reglages » vient de reglages.js, fabriqué à la publication à partir de reglages/*.yml. « publierPrix » met les prix sur le site public ; l'essai n'en a pas. */
export function ouvrirApplication({ base, reglages, publierPrix }) {
  const courrier = ouvrirCourrier(reglages);

  const cacher = ({ reference, ...ligne }) => ligne;
  const lister = async (nom) => (await base.lister(nom)).map(cacher);
  /** Une phrase dans l'historique. Une panne ici ne bloque pas le travail. */
  const noter = (quoi, qui, numero = "") => base.creer("historique", { quoi: quoi.slice(0, 250), qui, numero, quand: new Date().toISOString() }).catch((e) => console.error(e));

  async function limiter(req, quoi, maximum) {
    const ip = req.headers.get("CF-Connecting-IP") ?? req.headers.get("X-Forwarded-For") ?? "";
    if (!await base.sousLaLimite(`${quoi}:${await empreinte(ip)}`, maximum)) throw new Refus(429, "Trop d'essais, réessayez dans une heure");
  }
  /**
   * Ajoute l'e-mail à la liste que Baserow envoie : un workflow par type d'e-mail. L'avis au comité n'a pas de statut : il ne part
   * que si son workflow est actif, et les anciens avis ne partent pas d'un coup le jour où on l'active.
   * Répond la ligne ajoutée, sans le message : la page du comité montre tout de suite que l'e-mail est en route.
   */
  /** Gmail réunit les e-mails qui ont le même objet et replie derrière « ••• » ce qui se répète. Chaque objet est donc unique : « … (2) » au second envoi. */
  async function objetUnique(objet) {
    for (let n = 1; ; n++) {
      const voulu = n === 1 ? objet : `${objet} (${n})`;
      if (n > 9 || !await base.trouver("courriers", "objet", voulu)) return voulu;
    }
  }
  async function poster(genre, contexte) {
    const mail = courrier.composer(genre, await base.lister("modeles"), contexte);
    if (!mail.a) throw new Refus(409, "Cette personne n'a pas d'adresse e-mail");
    const { message, ...ligne } = await base.creer("courriers", { ...mail, objet: await objetUnique(mail.objet), genre, numero: (contexte.reservation ?? contexte.demande).numero, statut: genre === AU_COMITE ? "" : "a_envoyer", cree_le: new Date().toISOString() });
    return ligne;
  }

  // ---------- Règles et prix ----------
  /** Les réglages écrits par le comité : { compte, beneficiaire, regles }. Vide si le tableau n'existe pas encore. */
  const reglagesDuComite = async () => Object.fromEntries((await base.lister("reglages").catch((e) => { if (e.code === 409) return []; throw e; })).map((l) => [l.cle, String(l.valeur ?? "").trim()]));
  const nu = (compte) => String(compte ?? "").replace(/\s/g, "").toUpperCase();
  const refuse = (compte) => reglages.paiement.provisoire && nu(compte) === nu(reglages.paiement.compte); // le compte d'attente n'est jamais celui de la brocante
  /** Le compte où les exposants paient : celui du comité, sinon celui de reglages/paiement.yml. « provisoire » : personne ne peut payer. */
  async function paiementActuel(ecrits) {
    const { compte = "", beneficiaire = "" } = ecrits ?? await reglagesDuComite(), base = reglages.paiement;
    if (estCompteEssai(compte)) return { ...base, compte: COMPTE_ESSAI, beneficiaire: beneficiaire || base.beneficiaire, essai: true, provisoire: false };
    if (compteValable(compte) && !refuse(compte)) return { ...base, compte: presenterCompte(compte), beneficiaire: beneficiaire || base.beneficiaire, essai: false, provisoire: false };
    return base.provisoire ? { ...base, compte: "" } : base;
  }
  async function lireReglages() {
    const ecrits = await reglagesDuComite(), [{ compte, beneficiaire, provisoire, essai }, tarifs] = await Promise.all([paiementActuel(ecrits), base.tarifs()]);
    return { paiement: { compte, beneficiaire, provisoire: Boolean(provisoire), essai }, tarifs, regles: ecrits.regles ?? "", differents: lirePaires(ecrits.differents), carte: lireCarte(ecrits.carte), edition_prete: Number(ecrits.edition) || null };
  }
  /** Ce que le comité a pointé sur la carte : { A: { pair: [x, y], reperes: { A001: [x, y] } } }, en mètres sur le plan. */
  const lireCarte = (t) => { try { return JSON.parse(t || "{}"); } catch { return {}; } };
  /** Une zone à la fois : deux personnes peuvent travailler sur deux zones. */
  async function noterCarte(corps) {
    const zone = parmi("emplacements", "circuit")(corps.zone, "zone"), point = (p) => Array.isArray(p) && p.length === 2 ? p.map((n) => Math.round(nombre(-5000, 5000)(n, "point") * 10) / 10) : refuser("point");
    const reperes = Object.entries(corps.reperes ?? {});
    if (reperes.length > 400) refuser("reperes");
    const carte = lireCarte((await reglagesDuComite()).carte);
    carte[zone] = { pair: corps.pair ? point(corps.pair) : null, reperes: Object.fromEntries(reperes.map(([n, p]) => [texte(20, true)(n, "place"), point(p)])) };
    await ecrireReglage("carte", JSON.stringify(carte));
    return await lireReglages();
  }
  const lirePaires = (t = "") => t.match(/\d+-\d+/g) ?? [];
  /** Deux profils qui se ressemblent sont deux personnes : la paire quitte les doublons possibles, pour tout le comité. « differents: false » l'y remet. */
  async function noterDifferents(corps, qui) {
    const [a, b] = [id(corps.a), id(corps.b)].sort((x, y) => x - y), paire = `${a}-${b}`;
    if (a === b) throw new Refus(400, "Il faut deux profils");
    const profils = await Promise.all([a, b].map(async (n) => trouvee(await base.lire("brocanteurs", n), "brocanteurs")));
    const autres = lirePaires((await reglagesDuComite()).differents).filter((p) => p !== paire), oui = corps.differents !== false;
    await ecrireReglage("differents", [...autres, ...(oui ? [paire] : [])].join(", "));
    await Promise.all(profils.map((p, i) => noter(oui ? `Vérifié : ce n'est pas la même personne que ${profils[1 - i].nom_complet}` : `Remis dans les doublons possibles avec ${profils[1 - i].nom_complet}`, qui, `profil ${p.id}`)));
    return await lireReglages();
  }
  async function ecrireReglage(cle, valeur) {
    const avant = await base.trouver("reglages", "cle", cle), valeurs = { valeur, change_le: new Date().toISOString() };
    return avant ? await base.modifier("reglages", avant.id, valeurs) : await base.creer("reglages", { cle, ...valeurs });
  }
  /** Un mot de passe refusé ne ferme pas la page : la session, elle, est bonne. */
  const avecMotDePasse = async (action) => { try { return await action(); } catch (e) { if (e.code === 401) throw new Refus(403, "Baserow n'a pas reconnu votre mot de passe"); throw e; } };
  /** « quoi » : regles, compte, tarifs, differents ou carte. Le compte et les prix demandent le mot de passe de la personne connectée. */
  async function changerReglages(req, quoi, qui) {
    const corps = await lireCorps(req);
    if (quoi === "differents") return await noterDifferents(corps, qui);
    if (quoi === "carte") return await noterCarte(corps);
    if (quoi === "regles") {
      await ecrireReglage("regles", texte(20000, true)(corps.regles, "règles"));
      await noter("Règles du comité changées", qui);
      return await lireReglages();
    }
    await limiter(req, "connexion", 20);
    const motDePasse = String(corps.mot_de_passe ?? "");
    if (quoi === "compte") {
      const compte = estCompteEssai(String(corps.compte ?? "")) ? COMPTE_ESSAI : String(corps.compte ?? ""), beneficiaire = texte(70, true)(corps.beneficiaire, "bénéficiaire");
      if (compte !== COMPTE_ESSAI && !compteValable(compte)) throw new Refus(400, `Ce numéro de compte n'est pas correct. Recopiez-le depuis un relevé de la banque, ou écrivez ${COMPTE_ESSAI} pour un essai`);
      if (refuse(compte)) throw new Refus(409, "C'est le compte provisoire, pas celui de la brocante");
      await avecMotDePasse(() => base.connecter(qui, motDePasse));
      const avant = await paiementActuel();
      // Le bénéficiaire d'abord : s'il manque, l'ancien compte reste complet.
      await ecrireReglage("beneficiaire", beneficiaire);
      await ecrireReglage("compte", presenterCompte(compte));
      const fin = (c) => c ? `…${nu(c).slice(-4)}` : "aucun";
      await noter(`Compte de la brocante changé : ${fin(avant.compte)} → ${fin(compte)}, ${beneficiaire}`, qui);
      return await lireReglages();
    }
    const tarifs = lire(TARIFS, corps), avant = await base.tarifs();
    await avecMotDePasse(() => base.changerTarifs(qui, motDePasse, tarifs));
    const changes = Object.keys(tarifs).filter((t) => avant?.[t] !== tarifs[t]);
    if (changes.length) await noter(`Prix changés. ${changes.map((t) => `${t.replaceAll("_", " ")} : ${avant?.[t] ?? "?"} → ${tarifs[t]} €`).join(" ; ")}`, qui);
    // Le même prix pour les visiteurs. « site: false » : administration.html publie elle-même. Une panne ici n'annule pas Baserow : la page propose de recommencer.
    let site = "";
    if (publierPrix && corps.site !== false) try { await publierPrix(tarifs); } catch (e) { console.error(e); site = e instanceof Refus ? e.message : "GitHub ne répond pas"; }
    return { ...await lireReglages(), site };
  }

  // ---------- Les textes des e-mails ----------
  function lireModele(genre, corps) {
    const valeurs = lire(MODELE, corps);
    if (AVEC_DONNEES.includes(genre) && LANGUES.some((l) => valeurs[`texte_${l}`] && !valeurs[`texte_${l}`].includes("{donnees}"))) throw new Refus(400, "Gardez {donnees} dans le texte : sans lui, l'exposant ne voit ni le montant ni le compte");
    return valeurs;
  }
  async function changerModele(genre, corps, qui) {
    const valeurs = lireModele(genre, corps), avant = (await base.lister("modeles")).find((m) => m.cle === genre);
    const faite = avant ? await base.modifier("modeles", avant.id, valeurs) : await base.creer("modeles", { cle: genre, quand: MODELES[genre].quand, ...valeurs });
    if (faite.titre_fr !== valeurs.titre_fr) throw new Refus(409, "Il manque des colonnes dans « Modèles d'e-mails ». Cliquez d'abord sur « Préparer Baserow », puis « Enregistrer »");
    await noter(`Texte de l'e-mail changé : ${MODELES[genre].titre.fr}`, qui);
    return { maj: { modeles: [faite] } };
  }
  /** Un vrai e-mail, avec une personne inventée, à l'adresse demandée. Il passe par le même workflow que les autres. */
  async function essayer(genre, corps, qui) {
    const a = email(corps.a, "e-mail"), langue = choix(...LANGUES)(corps.langue, "langue"), contexte = { ...exemple(genre, reglages.edition), paiement: await paiementActuel(), confirmation: await lienConfirmation(ESSAI) };
    (contexte.brocanteur ?? contexte.demande).langue = langue;
    const mail = courrier.composer(genre, [{ cle: genre, ...lireModele(genre, corps) }], contexte);
    const { message, ...ligne } = await base.creer("courriers", { ...mail, a, objet: `${mail.objet} (essai de ${new Date().toLocaleTimeString("fr-BE", { timeZone: "Europe/Brussels" })})`, genre, numero: "Essai", statut: genre === AU_COMITE ? "" : "a_envoyer", cree_le: new Date().toISOString() });
    await noter(`E-mail d'essai : ${MODELES[genre].titre.fr}`, qui);
    return { maj: { courriers: [ligne] } };
  }
  /** Une photo déjà réduite par la page, en JPEG. */
  async function deposerPhoto(req) {
    const photo = await req.arrayBuffer(), debut = new Uint8Array(photo);
    if (photo.byteLength > PHOTO_MAX) throw new Refus(413, "Cette photo est trop lourde");
    if (debut[0] !== 0xff || debut[1] !== 0xd8) throw new Refus(400, "Ce fichier n'est pas une photo");
    return { adresse: await base.deposer(photo, "photo-e-mail.jpg") };
  }

  // ---------- Références ----------
  // Celles du comité : 2027-01-31_Nom_Prénom pour une demande, Nom_Prénom_e-mail pour un profil. Baserow les écrit lui-même.
  // La réservation reprend la référence de sa demande. Deux demandes le même jour : la seconde réservation finit par _2.
  async function referenceLibre(reference) {
    for (let n = 1; ; n++) {
      const essai = n === 1 ? reference : `${reference}_${n}`;
      if (!await base.trouver("reservations", "numero", essai)) return essai;
    }
  }
  /** Une réservation écrite à la main dans Baserow n'a pas toujours de référence : on lui en donne une. */
  async function nommer(r) {
    if (r.numero) return r;
    const [demande, profil] = await Promise.all([r.demande[0] ? base.lire("demandes", r.demande[0]) : null, r.brocanteur[0] ? base.lire("brocanteurs", r.brocanteur[0]) : null]);
    return await base.modifier("reservations", r.id, { numero: await referenceLibre(demande?.numero || [aujourdhui(), profil?.nom, profil?.prenom].filter(Boolean).join("_")) });
  }
  /** Un nom ou un e-mail corrigé change la référence : l'historique suit. */
  async function suivre(avant, apres) {
    if (!avant || avant === apres) return;
    try {
      const lignes = (await base.lister("historique", { recentes: true })).filter((h) => h.numero === avant).map((h) => ({ id: h.id, numero: apres }));
      if (lignes.length) await base.enregistrer("historique", lignes);
    } catch (e) { console.error(e); }
  }
  /** Écrit dans Baserow l'état de ces places, jour par jour. Seulement pour l'édition en préparation. */
  async function reporter(ids, edition) {
    if (!ids.length || edition !== reglages.edition) return {};
    try {
      const prises = occupations(await base.lister("reservations"), edition);
      return { emplacements: await base.enregistrer("emplacements", [...new Set(ids)].map((place) => ({ id: place, ...etatsParJour(place, prises) }))) };
    } catch (e) { console.error(e); return {}; } // la réservation est enregistrée : elle seule compte
  }

  // ---------- Changer d'année ----------
  /** L'état des places dans Baserow redevient celui de l'édition en préparation. Les réservations des autres années ne bougent pas, et une place notée à la main non plus. */
  async function ouvrirEdition(qui) {
    const edition = reglages.edition, [places, reservations] = await Promise.all([base.lister("emplacements"), base.lister("reservations")]), prises = occupations(reservations, edition);
    const aChanger = places.filter((p) => prises.connues.has(p.id)).map((p) => ({ id: p.id, avant: p, ...etatsParJour(p.id, prises) })).filter((l) => JOURS.some((j) => l[j] !== (l.avant[j] || "libre")));
    const faites = aChanger.length ? await base.enregistrer("emplacements", aChanger.map(({ avant, ...l }) => l)) : [];
    const nouvelle = Number((await reglagesDuComite()).edition) !== edition;
    if (nouvelle) { await ecrireReglage("edition", String(edition)); await noter(`Édition ${edition} préparée`, qui); }
    return { maj: { emplacements: faites }, edition_prete: edition };
  }
  /** Recopie les bénévoles et les tâches d'une année passée. Ce qui est déjà dans l'édition en préparation n'est pas ajouté deux fois, et l'année passée reste telle quelle. */
  async function reprendreEquipe(corps, qui) {
    const edition = reglages.edition, de = entier(2026, 2100)(corps.de, "année");
    if (de >= edition) refuser("année");
    const [benevoles, taches] = await Promise.all([base.lister("benevoles"), base.lister("taches")]), de_la = (annee) => (l) => l.edition === annee;
    const cle = (...mots) => mots.join("|").toLowerCase(), ecart = Date.parse(reglages.samedi) - samediDe(de);
    const quiEst = (b) => cle(b.nom, b.prenom, b.email), laquelle = (t) => cle(t.titre, t.jour ?? "", t.debut);
    const connus = new Set(benevoles.filter(de_la(edition)).map(quiEst)), connues = new Set(taches.filter(de_la(edition)).map(laquelle));
    const gens = benevoles.filter(de_la(de)).filter((b) => b.statut !== "absent" && !connus.has(quiEst(b)) && connus.add(quiEst(b))).map(({ nom, prenom, email: adresse, gsm, disponible, souhait, note }) => ({ nom, prenom, email: adresse, gsm, disponible, souhait, note, statut: "nouveau", edition }));
    const travaux = taches.filter(de_la(de)).map(({ titre, jour, debut, fin, lieu, besoin, responsable, detail }) => ({ titre, jour: jour && new Date(Date.parse(jour) + ecart).toISOString().slice(0, 10), debut, fin, lieu, besoin, responsable, detail, inscrits: [], edition })).filter((t) => !connues.has(laquelle(t)));
    const maj = { benevoles: gens.length ? await base.creerPlusieurs("benevoles", gens) : [], taches: travaux.length ? await base.creerPlusieurs("taches", travaux) : [] };
    if (gens.length || travaux.length) await noter(`Équipe de ${de} reprise pour ${edition} : ${gens.length} bénévole(s), ${travaux.length} tâche(s)`, qui);
    return { maj };
  }

  // ---------- Exposants ----------
  const creerDemande = (demande) => base.creer("demandes", { ...demande, statut: "nouvelle", recue_le: new Date().toISOString() });
  async function recevoir(req) {
    await limiter(req, "demande", 20);
    if (!await base.sousLaLimite("demandes", DEMANDES_PAR_HEURE)) throw new Refus(429, "Trop de demandes en ce moment, réessayez dans une heure");
    const corps = await lireCorps(req);
    const reference = await lireReference(corps);
    if (corps.engagement !== true) throw new Refus(400, "Il faut accepter le règlement de la brocante");
    const demande = ranger(rangerTva(lire(DEMANDE, corps)));
    // Un habitant de Temploux passe en premier. Le comité peut corriger.
    demande.riverain = demande.code_postal.replace(/\D/g, "") === "5020" && /temploux/i.test(demande.localite);
    demande.pays = /^\d{4}$/.test(demande.code_postal) && demande.langue === "fr" ? "Belgique" : "";

    // Même page, réponses corrigées : la demande garde son numéro tant que le comité ne l'a pas traitée.
    const deja = await base.trouver("demandes", "reference", reference);
    if (deja && (deja.statut !== "nouvelle" || Date.now() - Date.parse(deja.recue_le) > DELAI_CORRECTION)) throw new Refus(409, "Cette demande est déjà en traitement");
    const faite = deja ? await base.modifier("demandes", deja.id, demande) : await creerDemande({ ...demande, reference, origine: "site" }).catch(async (e) => {
      const autre = e.code === 409 && await base.trouver("demandes", "reference", reference); // la même page a envoyé deux fois
      if (autre) return autre;
      throw e;
    });
    // Si un e-mail ne part pas, la demande est quand même enregistrée.
    const envois = await Promise.allSettled([poster("demande_recue", { demande: faite }), poster("nouvelle_demande", { demande: faite })]);
    for (const e of envois) if (e.reason) console.error(e.reason);
    return repondre({ numero: faite.numero, confirmation: envois[0].status === "fulfilled" }, deja ? 200 : 201);
  }
  async function inscrireBenevole(req) {
    await limiter(req, "benevole", 10);
    const corps = await lireCorps(req), regles = TABLEAUX_COMITE.benevoles;
    const reference = await lireReference(corps);
    const benevole = { prenom: "", ...lire({ nom: regles.nom, email, gsm: regles.gsm, disponible: regles.disponible, souhait: regles.souhait }, corps), statut: "nouveau", edition: reglages.edition };
    const deja = await base.trouver("benevoles", "reference", reference);
    if (!deja) await base.creer("benevoles", { ...benevole, reference });
    return repondre({ recu: true }, 201);
  }

  // ---------- Comité : une demande devient une réservation ----------
  async function traiter(corps, demande, qui) {
    if ((await base.lister("reservations")).some((r) => r.demande.includes(demande.id))) throw new Refus(409, "Cette demande a déjà une réservation. Actualisez la page");
    let brocanteur;
    if (corps.brocanteur) {
      brocanteur = trouvee(await base.lire("brocanteurs", id(corps.brocanteur)), "brocanteurs");
      // Le comité a coché les données à mettre à jour.
      const champs = (Array.isArray(corps.champs) ? corps.champs : []).filter((c) => Object.hasOwn(CHAMPS_PROFIL, c) && demande[c]);
      const changements = Object.fromEntries(champs.map((c) => [c, demande[c]]));
      if (demande.riverain && !brocanteur.riverain) changements.riverain = true;
      if (Object.keys(changements).length) brocanteur = await base.modifier("brocanteurs", brocanteur.id, profil({ ...brocanteur, ...changements }, changements));
    } else {
      const doubles = semblables({ ...demande, id: undefined }, await base.lister("brocanteurs")).filter((x) => x.sur);
      if (doubles.length && corps.malgre_doublon !== true) throw new Refus(409, `Cette personne a sans doute déjà un profil : ${doubles[0].brocanteur.nom_complet}`);
      const champs = Object.fromEntries([...Object.keys(CHAMPS_PROFIL), "riverain", "langue"].map((c) => [c, demande[c]]));
      brocanteur = await base.creer("brocanteurs", profil(champs, champs));
    }
    const reservation = await base.creer("reservations", {
      numero: await referenceLibre(demande.numero), statut: "a_placer", edition: demande.edition, brocanteur: [brocanteur.id], demande: [demande.id], emplacements: [], duree: demande.duree || "deux_jours", creee_le: new Date().toISOString(),
    });
    const faite = await base.modifier("demandes", demande.id, { statut: "en_cours", brocanteur: [brocanteur.id], copie: "copie" });
    await noter(`Demande traitée, profil ${corps.brocanteur ? "existant" : "créé"} : ${brocanteur.nom_complet}`, qui, demande.numero);
    return { maj: { brocanteurs: [brocanteur], reservations: [reservation], demandes: [cacher(faite)] } };
  }
  const profil = (entier, changements) => ({ ...changements, nom_complet: `${entier.nom} ${entier.prenom}`.trim() });

  // ---------- Comité : la réservation ----------
  async function changerReservation(brute, changements, qui, jourValide = false) {
    let valide = false;
    const r = await nommer(brute);
    const brocanteur = r.brocanteur[0] ? await base.lire("brocanteurs", r.brocanteur[0]) : null;
    const finale = { ...r, ...changements };
    if (changements.emplacements || changements.duree || (r.statut === "annulee" && changements.statut)) {
      const [places, reservations] = await Promise.all([base.lister("emplacements"), base.lister("reservations")]);
      const prises = occupations(reservations, r.edition, r.id);
      const siennes = finale.emplacements.map((p) => places.find((x) => x.id === p));
      if (finale.statut !== "annulee") {
        // Une place déjà donnée peut être devenue « pas disponible » : seules les nouvelles sont refusées pour cela.
        const refus = siennes.map((p) => refusPlace(p && r.emplacements.includes(p.id) ? { ...p, statut: "disponible" } : p, finale.duree, prises)).find(Boolean);
        if (refus) throw new Refus(409, refus);
        valide = Boolean(changements.emplacements || changements.duree) && jourAValider(siennes, finale.duree);
        if (valide && !jourValide) throw new Refus(409, "Un seul jour hors du circuit J : le comité doit d'abord le valider");
      }
      const calcul = totaux(siennes.filter(Boolean), finale.duree, brocanteur?.reduction);
      Object.assign(changements, { longueur: calcul.longueur, surface: calcul.surface, ...(!Object.hasOwn(changements, "prix") && { prix: calcul.prix }) });
      // Sans place, la réservation revient au début.
      if (!finale.emplacements.length && !["annulee", "a_placer"].includes(finale.statut)) changements.statut = "a_placer";
    }
    if (Object.hasOwn(changements, "montant_paye") && !changements.statut) {
      const prix = Object.hasOwn(changements, "prix") ? changements.prix : r.prix;
      if (changements.montant_paye > 0 && changements.montant_paye >= prix) changements.statut = "payee";
      else if (r.statut === "payee") changements.statut = r.paiement_demande_le ? "a_payer" : "confirmee";
    }
    const statut = changements.statut;
    if (statut && !["a_placer", "annulee"].includes(statut) && !finale.emplacements.length) throw new Refus(409, "Choisissez d'abord une place");
    if (statut === "confirmee" && !r.confirmee_le) changements.confirmee_le = aujourdhui();
    const faite = await base.modifier("reservations", r.id, changements);
    const touchees = changements.emplacements || changements.duree || changements.statut ? [...r.emplacements, ...faite.emplacements] : [];
    const maj = { reservations: [faite], ...await reporter(touchees, r.edition) };
    // La demande est traitée dès que la place est confirmée, et revient en traitement si on recommence.
    const suite = { a_placer: "en_cours", proposee: "en_cours", confirmee: "traitee", a_payer: "traitee", payee: "traitee", annulee: "traitee" }[statut];
    if (suite && r.demande[0]) {
      const demande = await base.modifier("demandes", r.demande[0], { statut: suite });
      if (demande) maj.demandes = [cacher(demande)];
    }
    const quoi = [
      changements.emplacements && (changements.emplacements.length ? `${changements.emplacements.length} place(s) donnée(s)` : "Places retirées"),
      valide && "Un seul jour hors du circuit J, validé",
      statut && `Statut : ${titres("reservations", "statut")[statut]}`, changements.montant_paye != null && `Payé : ${changements.montant_paye} €${changements.mode_paiement ? `, ${titres("reservations", "mode_paiement")[changements.mode_paiement].toLowerCase()}` : ""}`,
      Object.hasOwn(changements, "prix") && !changements.emplacements && `Prix : ${changements.prix ?? "à fixer"}`,
    ].filter(Boolean);
    if (quoi.length) await noter(quoi.join(", "), qui, r.numero);
    // Paiement complet : la confirmation part toute seule. Si elle échoue, le paiement reste noté.
    if (statut === "payee" && r.statut !== "payee" && brocanteur?.email) {
      try { maj.courriers = [await poster("paiement_recu", await contexteDe(faite))]; await noter("E-mail : paiement reçu", qui, r.numero); } catch (e) { console.error(e); }
    }
    return { maj };
  }
  async function contexteDe(r, limite = "") {
    const [brocanteur, demande, places] = await Promise.all([base.lire("brocanteurs", r.brocanteur[0]), r.demande[0] ? base.lire("demandes", r.demande[0]) : null, r.emplacements.length > 8 ? base.lister("emplacements") : Promise.all(r.emplacements.map((p) => base.lire("emplacements", p)))]);
    return { reservation: r, demande, brocanteur: trouvee(brocanteur, "brocanteurs"), places: r.emplacements.map((p) => places.find((x) => x?.id === p)).filter(Boolean), date: limite, confirmation: await lienConfirmation(r.id) };
  }

  // ---------- La confirmation en PDF ----------
  const ESSAI = 999999; // la réservation inventée des e-mails d'essai (modeles-courrier.js, exemple)
  /** Un lien par réservation. La signature empêche d'ouvrir celle d'un autre en changeant le numéro. */
  async function lienConfirmation(id) { return `${reglages.site.adresse}api/reservations/confirmations/${id}/${await base.signer(`confirmation:${id}`)}`; }
  /** L'exposant l'ouvre depuis son e-mail, sans se connecter. « forme » : rien pour le PDF, agenda, google ou google-vendredi pour le calendrier. On y lit toujours les informations du moment. */
  async function telechargerConfirmation(req, numero, signature, forme) {
    const dire = (code, phrase) => new Response(`${phrase} ${reglages.site.adresse_reservation}`, { status: code, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    try { await limiter(req, "confirmation", 60); } catch { return dire(429, "Trop d'essais, réessayez dans une heure. Too many attempts, try again in an hour. Te veel pogingen, probeer het over een uur opnieuw."); }
    const perime = () => dire(404, "Ce lien ne donne plus de confirmation. Écrivez-nous. This link no longer works, please write to us. Deze link werkt niet meer, schrijf ons.\n");
    if (!/^\d{1,12}$/.test(numero) || signature !== await base.signer(`confirmation:${numero}`)) return perime();
    const r = Number(numero) === ESSAI ? null : await base.lire("reservations", Number(numero));
    if (Number(numero) !== ESSAI && (r?.statut !== "payee" || !r.emplacements.length || !r.brocanteur.length)) return perime();
    const contexte = r ? await contexteDe(r) : { ...exemple("paiement_recu", reglages.edition), confirmation: await lienConfirmation(ESSAI) };
    if (forme && contexte.reservation.edition !== reglages.edition) return perime(); // les dates connues sont celles de la prochaine édition
    const vendredi = forme === "google-vendredi" && installeVendredi(contexte.reservation.duree, reglages);
    if (forme === "google" || vendredi) return new Response(null, { status: 302, headers: { Location: lienGoogle(contexte, reglages, contexte.confirmation, vendredi), "Cache-Control": "no-store" } });
    if (forme === "agenda") return new Response(creerAgenda(contexte, reglages, contexte.confirmation), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="brocante-de-temploux.ics"', "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
    if (forme) return perime();
    const { nom, contenu } = creerConfirmation(contexte, reglages);
    return new Response(contenu, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  }

  // Les e-mails d'une réservation, et le statut qu'ils donnent. Attribuer une place n'en envoie aucun : le comité décide quand demander le paiement.
  const APRES = {
    paiement: { statut: "a_payer", depuis: ["confirmee", "a_payer"] }, rappel: { statut: "a_payer", depuis: ["a_payer"] }, paiement_recu: { statut: "payee", depuis: ["payee"] },
  };
  async function ecrire(corps, brute, qui) {
    const r = await nommer(brute);
    const genre = choix(...Object.keys(APRES))(corps.genre, "e-mail"), { statut, depuis } = APRES[genre];
    if (!depuis.includes(r.statut)) throw new Refus(409, `Cet e-mail ne convient pas à une réservation « ${titres("reservations", "statut")[r.statut]} »`);
    if (!r.emplacements.length) throw new Refus(409, "Choisissez d'abord une place");
    const demandeDate = genre !== "paiement_recu";
    const limite = demandeDate ? date(corps.date, "date limite") : "";
    const paiement = await paiementActuel();
    if (demandeDate && corps.apercu !== true && paiement.provisoire) throw new Refus(409, "Le compte de la brocante n'est pas encore indiqué. Écrivez-le d'abord dans « Règles et prix »");
    if (demandeDate && limite < aujourdhui()) throw new Refus(400, "La date limite est déjà passée");
    if (demandeDate && !montantValable((r.prix ?? 0) - (r.montant_paye || 0))) throw new Refus(409, "Il n'y a pas de montant à payer");
    const contexte = { ...await contexteDe(r, limite), paiement };
    if (corps.apercu === true) return courrier.composer(genre, await base.lister("modeles"), contexte);
    const ligne = await poster(genre, contexte);
    const { maj } = await changerReservation(r, {
      statut, ...(limite && { reponse_avant: limite }), ...(genre === "paiement" && { paiement_demande_le: aujourdhui() }),
    }, qui);
    await noter(`E-mail : ${genre.replace("_", " ")}`, qui, r.numero);
    return { maj: { ...maj, courriers: [ligne] } };
  }
  async function refuserDemande(corps, d, qui) {
    if (corps.apercu === true) return courrier.composer("refus", await base.lister("modeles"), { demande: d });
    if (d.statut !== "nouvelle") throw new Refus(409, "Cette demande est déjà en traitement");
    const courriers = corps.sans_mail === true ? [] : [await poster("refus", { demande: d })];
    const faite = await base.modifier("demandes", d.id, { statut: "refusee", copie: "ignore" });
    await noter("Demande refusée", qui, d.numero);
    return { maj: { demandes: [cacher(faite)], courriers } };
  }

  // ---------- Comité : les fiches ----------
  async function refuserNumero(numero) {
    if (await base.trouver("emplacements", "numero", numero)) throw new Refus(409, `La place ${numero} existe déjà`);
  }
  async function creer(nom, corps, qui) {
    const valeurs = rangerTva(lire(TABLEAUX_COMITE[nom], { ...(nom === "demandes" && { statut: "nouvelle", note: "" }), edition: reglages.edition, ...corps }));
    if (nom === "demandes") {
      const demande = await creerDemande({ ...ranger(valeurs), origine: "permanence" });
      const courriers = demande.email && corps.prevenir === true ? [await poster("demande_recue", { demande })] : [];
      await noter("Demande ajoutée par le comité", qui, demande.numero);
      return { maj: { demandes: [cacher(demande)], courriers } };
    }
    if (nom === "brocanteurs") {
      const doubles = semblables({ ...valeurs, id: undefined }, await base.lister("brocanteurs")).filter((x) => x.sur);
      if (doubles.length && corps.malgre_doublon !== true) throw new Refus(409, `Cette personne a sans doute déjà un profil : ${doubles[0].brocanteur.nom_complet}`);
      Object.assign(valeurs, profil(valeurs, valeurs));
    }
    if (nom === "emplacements") { await refuserNumero(valeurs.numero); valeurs.cote = coteDe(valeurs.numero) || "impair"; }
    const ligne = await base.creer(nom, valeurs);
    await noter(`${NOMS[nom]} ajouté : ${valeurs.numero ?? valeurs.nom_complet ?? valeurs.titre ?? valeurs.nom}`, qui, ligne.numero ?? ligne.ref ?? "");
    return { maj: { [nom]: [cacher(ligne)] } };
  }
  async function modifier(nom, ligne, { jour_valide: jourValide, ...corps }, qui) {
    const changements = rangerTva(lirePresents(TABLEAUX_COMITE[nom], corps), ligne.remarques);
    if (!Object.keys(changements).length) throw new Refus(400, "Rien à modifier");
    if (nom === "reservations") return await changerReservation(ligne, changements, qui, jourValide === true);
    if (nom === "brocanteurs") Object.assign(changements, profil({ ...ligne, ...changements }, changements));
    if (nom === "demandes") {
      const { numero, ...rangee } = ranger({ ...ligne, ...changements });
      for (const champ of Object.keys(SOUHAIT)) if (rangee[champ] !== ligne[champ]) changements[champ] = rangee[champ];
      // Baserow range ces trois réponses dans des colonnes qui dépendent l'une de l'autre.
      if (["present", "meme_place", "changer_taille"].some((c) => c in changements)) for (const c of ["present", "meme_place", "changer_taille"]) changements[c] = rangee[c];
    }
    if (nom === "emplacements" && changements.numero && changements.numero !== ligne.numero) { await refuserNumero(changements.numero); changements.cote = coteDe(changements.numero) || ligne.cote; }
    const faite = trouvee(await base.modifier(nom, ligne.id, changements), nom);
    const maj = { [nom]: [cacher(faite)] };
    if (nom === "brocanteurs") await suivre(ligne.ref, faite.ref);
    if (nom === "demandes") await suivre(ligne.numero, faite.numero);
    if (nom !== "taches" && nom !== "benevoles") {
      const quoi = Object.keys(changements).filter((c) => c !== "nom_complet" && String(changements[c] ?? "") !== String(ligne[c] ?? "")).map((c) => `${c} : ${String(ligne[c] || "vide").slice(0, 60)} → ${String(changements[c] || "vide").slice(0, 60)}`);
      if (quoi.length) await noter(`${NOMS[nom]} modifié. ${quoi.join(" ; ")}`, qui, faite.numero ?? faite.ref);
    }
    return { maj };
  }
  /** Les adresses calculées sur la carte. « avant » est l'adresse que la personne a vue : une place changée entre-temps n'est pas touchée. */
  async function ecrireAdresses(corps, qui) {
    const recues = Array.isArray(corps.places) ? corps.places : [];
    if (!recues.length || recues.length > 400) refuser("places");
    const actuelles = new Map((await base.lister("emplacements")).map((p) => [p.id, p])), regles = TABLEAUX_COMITE.emplacements;
    const bonnes = recues.map((l) => ({ id: id(l.id), adresse: regles.adresse(l.adresse, "adresse"), carte: regles.carte(l.carte, "carte"), avant: String(l.avant ?? "") })).filter((l) => (actuelles.get(l.id)?.adresse ?? null) === l.avant);
    const faites = bonnes.length ? await base.enregistrer("emplacements", bonnes.map(({ avant, ...l }) => l)) : [];
    if (faites.length) await noter(`Adresse écrite pour ${faites.length} place(s), de ${faites[0].numero} à ${faites.at(-1).numero}, d'après la carte`, qui);
    return { maj: { emplacements: faites } };
  }
  async function supprimer(nom, ligne, qui) {
    const maj = {};
    if (nom === "reservations" && ligne.montant_paye > 0) throw new Refus(409, "Cette réservation contient un paiement. Annulez-la plutôt");
    if (["demandes", "brocanteurs", "emplacements"].includes(nom)) {
      const champ = { demandes: "demande", brocanteurs: "brocanteur", emplacements: "emplacements" }[nom];
      const liees = (await base.lister("reservations")).filter((r) => r[champ].includes(ligne.id));
      if (liees.length) throw new Refus(409, `Impossible : ${liees.length > 1 ? `${liees.length} réservations utilisent` : `la réservation ${liees[0].numero} utilise`} cette fiche`);
    }
    await base.supprimer(nom, ligne.id);
    if (nom === "reservations") Object.assign(maj, await reporter(ligne.emplacements, ligne.edition));
    if (nom === "reservations" && ligne.demande[0]) {
      const demande = await base.modifier("demandes", ligne.demande[0], { statut: "nouvelle" });
      if (demande) maj.demandes = [cacher(demande)];
    }
    if (nom === "benevoles") maj.taches = (await base.lister("taches")).map((t) => ({ ...t, inscrits: t.inscrits.filter((b) => b !== ligne.id) }));
    await noter(`${NOMS[nom]} effacé : ${ligne.numero ?? ligne.nom_complet ?? ligne.titre ?? ligne.nom}`, qui, ligne.numero ?? "");
    return { maj, efface: { [nom]: [ligne.id] } };
  }
  /**
   * Deux profils de la même personne. « garde » est l'ancien : il reste, avec les réservations et les demandes des deux.
   * « choix » dit, pour chaque information, laquelle garder : ancien, nouveau, ou les deux pour les remarques.
   */
  async function fusionner(corps, garde, qui) {
    const autre = trouvee(await base.lire("brocanteurs", id(corps.avec)), "brocanteurs");
    if (autre.id === garde.id) throw new Refus(400, "C'est le même profil");
    const choisis = corps.choix ?? {}, possibles = [...Object.keys(CHAMPS_PROFIL), "riverain", "langue", "reduction", "remarques"], valeurs = {};
    for (const [champ, lequel] of Object.entries(choisis)) {
      if (!possibles.includes(champ) || !["ancien", "nouveau", "deux"].includes(lequel) || (lequel === "deux" && champ !== "remarques")) refuser(champ);
      if (lequel === "nouveau") valeurs[champ] = autre[champ];
      if (lequel === "deux") valeurs[champ] = [garde[champ], autre[champ]].filter(Boolean).join("\n");
    }
    // D'abord ce qui est lié au profil qui part : si une étape rate, rien n'est perdu et on peut recommencer.
    const maj = {};
    for (const nom of ["reservations", "demandes"]) {
      const siennes = (await base.lister(nom)).filter((l) => l.brocanteur.includes(autre.id)).map((l) => ({ id: l.id, brocanteur: [garde.id] }));
      if (siennes.length) maj[nom] = (await base.enregistrer(nom, siennes)).map(cacher);
    }
    const faite = await base.modifier("brocanteurs", garde.id, profil({ ...garde, ...valeurs }, valeurs));
    await base.supprimer("brocanteurs", autre.id);
    await suivre(autre.ref, faite.ref);
    await suivre(garde.ref, faite.ref);
    await noter(`Profils réunis : ${autre.ref} dans ${garde.ref}`, qui, faite.ref);
    return { maj: { ...maj, brocanteurs: [faite] }, efface: { brocanteurs: [autre.id] } };
  }

  // ---------- Le relevé de la banque ----------
  /**
   * Ajoute l'argent reçu qui n'est pas encore connu. La référence vient du contenu de la ligne : un relevé importé deux fois, ou qui recouvre
   * le précédent, n'ajoute rien, et une ligne retirée ne revient pas. Deux virements identiques le même jour portent un numéro d'ordre.
   */
  async function importerReleve(corps, qui) {
    if (!Array.isArray(corps.lignes) || !corps.lignes.length || corps.lignes.length > MOUVEMENTS_MAX) throw new Refus(400, `Un relevé contient de 1 à ${MOUVEMENTS_MAX} paiements`);
    const vus = new Map(), lignes = [];
    for (const l of corps.lignes) {
      const m = lire(MOUVEMENT, l && typeof l === "object" ? l : {});
      const cle = [m.recu_le, m.montant.toFixed(2), ...[m.payeur, m.communication].map((t) => t.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, ""))].join("|");
      vus.set(cle, (vus.get(cle) ?? 0) + 1);
      lignes.push({ ...m, reference: await empreinte(`${cle}|${vus.get(cle)}`) });
    }
    const connues = new Set((await base.lister("releves")).map((m) => m.reference)), nouvelles = lignes.filter((l) => !connues.has(l.reference));
    const faites = nouvelles.length ? await base.creerPlusieurs("releves", nouvelles.map((l) => ({ ...l, statut: "a_valider", importe_le: new Date().toISOString() }))) : [];
    await noter(`Relevé de la banque importé : ${faites.length} nouveau(x), ${lignes.length - faites.length} déjà connu(s)`, qui);
    return { maj: { releves: faites.map(cacher) }, connus: lignes.length - faites.length };
  }
  const euro = (n) => Math.round(n * 100) / 100;
  /** Le comité dit pour qui est un paiement. C'est seulement ici que l'argent compte, et que la confirmation part. */
  async function validerMouvement(corps, m, qui) {
    if (m.statut !== "a_valider") throw new Refus(409, "Ce paiement est déjà traité. Actualisez la page");
    const r = await nommer(trouvee(await base.lire("reservations", id(corps.reservation, "réservation")), "reservations"));
    if (r.statut === "annulee") throw new Refus(409, "Cette réservation est annulée");
    if (!r.emplacements.length || r.prix == null) throw new Refus(409, "Cette personne n'a pas encore de place avec un prix");
    // La ligne d'abord : si la suite rate, on la remet, et le paiement ne peut pas compter deux fois.
    const faite = await base.modifier("releves", m.id, { statut: "valide", reservation: r.id, pour: r.numero });
    try {
      const { maj } = await changerReservation(r, { montant_paye: euro((r.montant_paye || 0) + m.montant), paye_le: m.recu_le, mode_paiement: r.montant_paye > 0 && ["cash", "mixte"].includes(r.mode_paiement) ? "mixte" : "virement" }, qui);
      return { maj: { ...maj, releves: [cacher(faite)] } };
    } catch (e) { await base.modifier("releves", m.id, { statut: "a_valider", reservation: null, pour: "" }); throw e; }
  }
  /** Remet un paiement validé ou retiré dans la liste. S'il comptait, son montant est enlevé de la réservation. */
  async function remettreMouvement(corps, m, qui) {
    if (m.statut === "a_valider") throw new Refus(409, "Ce paiement est déjà dans la liste");
    const r = m.statut === "valide" && m.reservation ? await base.lire("reservations", m.reservation) : null, maj = {};
    if (r) {
      const reste = Math.max(0, euro((r.montant_paye || 0) - m.montant));
      Object.assign(maj, (await changerReservation(r, { montant_paye: reste, ...(!reste && { paye_le: null, mode_paiement: "" }), ...(reste && r.mode_paiement === "mixte" && { mode_paiement: "cash" }) }, qui)).maj);
    }
    return { maj: { ...maj, releves: [cacher(await base.modifier("releves", m.id, { statut: "a_valider", reservation: null, pour: "" }))] } };
  }
  async function retirerMouvement(corps, m, qui) {
    if (m.statut !== "a_valider") throw new Refus(409, "Ce paiement est déjà traité. Actualisez la page");
    await noter(`Paiement retiré de la liste : ${m.montant} €, ${m.payeur || "sans nom"}`, qui);
    return { maj: { releves: [cacher(await base.modifier("releves", m.id, { statut: "retire" }))] } };
  }

  return async function router(req, chemin) {
    const [, quoi, numero, action, forme] = chemin.split("/");
    const appel = `${req.method} ${quoi}`;
    if (!numero) {
      if (appel === "POST demandes" && !req.headers.get("authorization")) return await recevoir(req);
      if (appel === "POST benevoles" && !req.headers.get("authorization")) return await inscrireBenevole(req);
      if (appel === "GET acces") return repondre({ prete: await base.prete() });
      // La page de paiement, ouverte par les exposants, demande où payer.
      if (appel === "GET compte") { const { compte, beneficiaire, provisoire, essai } = await paiementActuel(); return repondre(provisoire ? { ouvert: false } : { ouvert: true, compte, beneficiaire, essai: Boolean(essai) }); }
      if (appel === "POST connexion") {
        await limiter(req, "connexion", 20);
        const corps = await lireCorps(req);
        return repondre({ jeton: await base.connecter(String(corps.email ?? ""), String(corps.mot_de_passe ?? "")) });
      }
    }

    if (appel === "GET confirmations" && numero) return await telechargerConfirmation(req, numero, action, forme);

    // À partir d'ici, réservé au comité.
    const qui = await base.jetonValable(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
    if (!qui) throw new Refus(401, "Connectez-vous");
    if (appel === "GET liste" && LISTES.includes(numero)) return repondre(await lister(numero));
    if (appel === "GET liste" && numero === "releves") return repondre(await lister("releves").catch((e) => { if (e.code === 409) return []; throw e; }));
    if (appel === "POST releves" && !numero) return repondre(await importerReleve(await lireCorps(req), qui), 201);
    if (appel === "POST releves" && /^\d{1,12}$/.test(numero)) {
      const agir = { valider: validerMouvement, retirer: retirerMouvement, remettre: remettreMouvement }[action];
      if (!agir) throw new Refus(404, "Adresse inconnue");
      return repondre(await agir(await lireCorps(req), trouvee(await base.lire("releves", Number(numero)), "releves"), qui));
    }
    if (appel === "GET reglages" && !numero) return repondre(await lireReglages());
    if (appel === "PATCH reglages" && ["regles", "compte", "tarifs", "differents", "carte"].includes(numero) && !action) return repondre(await changerReglages(req, numero, qui));
    if (appel === "GET historique" && numero) {
      const references = decodeURIComponent(numero).split("|");
      return repondre((await base.lister("historique", { recentes: true })).filter((h) => references.includes(h.numero)).reverse());
    }
    if (appel === "GET courriers") return repondre((await base.lister("courriers", { sauf: "message", recentes: true })).map(({ message, ...c }) => c));
    if (appel === "POST courriers" && /^\d{1,12}$/.test(numero ?? "") && action === "renvoyer") {
      const { message, ...c } = trouvee(await base.modifier("courriers", Number(numero), { statut: "a_envoyer", cree_le: new Date().toISOString() }), "courriers");
      return repondre({ maj: { courriers: [c] } });
    }
    if (appel === "POST photos" && !numero) return repondre(await deposerPhoto(req), 201);
    if (quoi === "modeles" && Object.hasOwn(MODELES, numero ?? "")) {
      if (req.method === "PATCH" && !action) return repondre(await changerModele(numero, await lireCorps(req), qui));
      if (req.method === "POST" && action === "essai") return repondre(await essayer(numero, await lireCorps(req), qui));
    }
    if (appel === "POST edition" && !numero) return repondre(await ouvrirEdition(qui));
    if (appel === "POST benevoles" && numero === "reprendre") return repondre(await reprendreEquipe(await lireCorps(req), qui), 201);
    if (appel === "POST emplacements" && numero === "adresses") return repondre(await ecrireAdresses(await lireCorps(req), qui));
    if (!Object.hasOwn(TABLEAUX_COMITE, quoi)) throw new Refus(404, "Adresse inconnue");
    if (!numero && req.method === "POST") return repondre(await creer(quoi, await lireCorps(req), qui), 201);
    if (!/^\d{1,12}$/.test(numero ?? "")) throw new Refus(404, "Adresse inconnue");
    const ligne = trouvee(await base.lire(quoi, Number(numero)), quoi);
    const faire = { "demandes traiter": traiter, "demandes refuser": refuserDemande, "reservations courrier": ecrire, "brocanteurs fusionner": fusionner }[`${quoi} ${action}`];
    if (req.method === "POST" && faire) return repondre(await faire(await lireCorps(req), ligne, qui));
    if (action) throw new Refus(404, "Adresse inconnue");
    if (req.method === "PATCH") return repondre(await modifier(quoi, ligne, await lireCorps(req), qui));
    if (req.method === "DELETE") return repondre(await supprimer(quoi, ligne, qui));
    throw new Refus(404, "Adresse inconnue");
  };
}

/** Répond toujours en JSON, avec un message lisible en cas de refus. */
export async function repondreAvec(req, ouvrir) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: ENTETES });
  try {
    return await ouvrir();
  } catch (erreur) {
    if (erreur instanceof Refus) return repondre({ erreur: erreur.message }, erreur.code);
    console.error(erreur);
    return repondre({ erreur: "Le serveur a rencontré un problème" }, 500);
  }
}
