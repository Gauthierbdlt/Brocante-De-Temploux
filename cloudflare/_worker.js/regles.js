// Les règles du comité : priorités, états des places, prix et doublons. Le même calcul pour le serveur et pour la page
// du comité (ce fichier est copié dans style/ à la publication). Aucun affichage et aucun appel ici.
export const estChapiteau = (place) => /chapiteau/i.test(place?.circuit ?? "");
const simple = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9@.]+/g, " ").trim();
const arrondi = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------- Demandes ----------
/** « riverain », « ancien » (garde sa place), « ancien_change » ou « nouveau ». */
export const genreDe = (d) => d.riverain ? "riverain" : !d.present ? "nouveau" : d.meme_place && !d.changer_taille ? "ancien" : "ancien_change";
export const PRIORITES = {
  riverain: { rang: 1, titre: "Riverain" }, ancien: { rang: 2, titre: "Ancien, même place" },
  ancien_change: { rang: 3, titre: "Ancien, place à changer" }, nouveau: { rang: 4, titre: "Nouveau" },
};
export const prioriteDe = (d) => PRIORITES[genreDe(d)];

// ---------- Places ----------
/** Une adresse calculée par la page « Adresses sur la carte » : son lien a la forme que seule cette page écrit. Les autres ont été écrites à la main. */
export const adresseCalculee = (p) => Boolean(p.adresse) && /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=-?\d+\.\d+,-?\d+\.\d+$/.test(p.carte ?? "");
/** Le lien Google Maps d'une place, ou rien s'il n'est pas utilisable. */
export const lienCarte = (p) => { try { const u = new URL(p.carte?.trim()); return u.protocol === "https:" ? u.href : ""; } catch { return ""; } };
export const JOURS = ["samedi", "dimanche"];
export const joursPris = (duree) => duree === "samedi" || duree === "dimanche" ? [duree] : JOURS;
/** Qui occupe chaque place, par jour : Map(id de la place → { samedi, dimanche }), pour une édition. */
export function occupations(reservations, edition, sauf = null) {
  const prises = new Map();
  prises.connues = new Set(); // les places que le site a déjà données : lui seul écrit leur état dans Baserow
  for (const r of reservations) {
    for (const place of r.emplacements) prises.connues.add(place);
    if (r.statut === "annulee" || r.edition !== edition || r.id === sauf) continue;
    for (const place of r.emplacements) {
      const jours = prises.get(place) ?? {};
      for (const jour of joursPris(r.duree)) jours[jour] ??= r;
      prises.set(place, jours);
    }
  }
  return prises;
}
export const ETATS = {
  libre: "Libre", proposee: "Proposée", reservee: "Réservée", a_payer: "À payer", payee: "Payée", bloquee: "Pas disponible",
};
/** La place existe-t-elle cette année ? Cela ne dépend pas des réservations. */
const disponible = (place) => !["indisponible", "commercial"].includes(place.statut) && place.longueur > 0 && place.profondeur > 0 && Boolean(place.circuit);
/** Une place marquée à la main dans Baserow, sans réservation ici : son état ce jour-là, ou « ». */
const noteDe = (place, prises, jour) => !prises.connues?.has(place.id) && place[jour] && place[jour] !== "libre" ? place[jour] : "";
const ETAT_DE = { a_placer: "reservee", proposee: "proposee", confirmee: "reservee", a_payer: "a_payer", payee: "payee" };
/** L'état d'une place, pour les deux jours ou un seul : { etat, titre, par } où « par » est la liste des réservations qui l'occupent. */
export function etatDe(place, prises, vus = JOURS) {
  const jours = prises.get(place.id) ?? {};
  const par = [...new Set(vus.map((j) => jours[j]).filter(Boolean))];
  const notes = vus.map((j) => noteDe(place, prises, j)), note = notes.find(Boolean);
  if (!par.length && note) return { etat: note, titre: `${ETATS[note]}, noté dans Baserow${notes.every(Boolean) ? "" : ` pour le ${vus[notes.findIndex(Boolean)]}`}`, par };
  if (!par.length) return disponible(place) ? { etat: "libre", titre: ETATS.libre, par } : { etat: "bloquee", titre: place.statut === "commercial" ? "Commercial" : ETATS.bloquee, par };
  // Deux exposants, un par jour : l'état le moins avancé demande encore du travail.
  const etats = par.map((r) => ETAT_DE[r.statut] ?? "reservee");
  const etat = ["proposee", "reservee", "a_payer", "payee"].find((e) => etats.includes(e));
  const libre = vus.find((j) => !jours[j]);
  return { etat, titre: `${ETATS[etat]}${libre ? `, libre le ${libre}` : ""}${disponible(place) ? "" : ", mais pas disponible cette année"}`, par, libre };
}
/** L'état de chaque jour, à écrire dans Baserow. */
export const etatsParJour = (id, prises) => Object.fromEntries(JOURS.map((j) => [j, ETAT_DE[prises.get(id)?.[j]?.statut] ?? "libre"]));
/** Ce qui interdit de donner cette place pour ces jours, ou « ». */
export function refusPlace(place, duree, prises) {
  if (!place) return "Cette place n'existe pas";
  const jours = prises.get(place.id) ?? {};
  const prise = joursPris(duree).find((j) => jours[j]);
  if (prise) return `La place ${place.numero} est déjà prise${duree === "deux_jours" && !JOURS.every((j) => jours[j]) ? ` le ${prise}` : ""}`;
  if (joursPris(duree).some((j) => noteDe(place, prises, j))) return `La place ${place.numero} est marquée comme prise dans Baserow, sans réservation ici`;
  if (!disponible(place)) return `La place ${place.numero} n'est pas disponible cette année`;
  if (place.jours === "deux_jours" && duree !== "deux_jours") return `La place ${place.numero} ne se loue que pour les deux jours`;
  return "";
}
/** Ce que le comité doit savoir, sans que cela l'empêche de choisir. */
export function conseilPlace(place, duree) {
  if (place.jours === "samedi" && duree !== "samedi") return `La place ${place.numero} est notée « samedi seulement »`;
  if (estChapiteau(place)) return duree === "dimanche" ? "Aucun prix n'existe sous chapiteau pour le dimanche seul : écrivez le prix vous-même" : "";
  return "";
}
/** Un seul jour hors du circuit J : possible au cas par cas, si le comité le valide. Le chapiteau a son propre prix d'un jour. */
export const jourAValider = (places, duree) => duree !== "deux_jours" && places.some((p) => p.circuit !== "J" && !estChapiteau(p));
/** Le prix d'une place, tel que le tableau Emplacements le calcule. Sous chapiteau, il n'en existe pas pour le dimanche seul. */
const prixDe = (p, duree) => duree === "deux_jours" ? p.prix_2_jours : estChapiteau(p) && duree === "dimanche" ? null : p.prix_1_jour;
/** Longueur, surface et prix de plusieurs places. « prix » vaut null si celui d'une place manque. */
export function totaux(places, duree, reduction = 0) {
  let longueur = 0, surface = 0, prix = 0;
  for (const p of places) {
    longueur += p.longueur ?? 0;
    surface += (p.longueur ?? 0) * (p.profondeur ?? 0);
    prix += prixDe(p, duree) || NaN;
  }
  prix *= 1 - Math.min(100, Math.max(0, reduction || 0)) / 100;
  return { longueur: arrondi(longueur), surface: arrondi(surface), prix: places.length && prix > 0 ? arrondi(prix) : null };
}

/** Le prix d'une réservation d'après le tableau Emplacements, s'il n'est plus celui qui est noté. Rien dès que le paiement est demandé ou commencé. */
export function nouveauPrix(r, places, reduction) {
  if (r.statut !== "confirmee" || r.montant_paye > 0) return null;
  const { prix } = totaux(places, r.duree, reduction);
  return prix !== null && prix !== r.prix ? prix : null;
}

// ---------- Doublons ----------
/** Combien de lettres changent entre deux noms : « Dupont » et « Dupond » donnent 1. */
function ecart(a, b) {
  let avant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= b.length; j++) ligne[j] = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + (a[i - 1] !== b[j - 1]));
    avant = ligne;
  }
  return avant[b.length];
}
const proches = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && ecart(a, b) <= (Math.max(a.length, b.length) > 7 ? 2 : 1));
/** Compare deux personnes par leur nom, leur prénom et leur e-mail : { sur, pourquoi }, ou null. */
export function ressemblance(a, b) {
  const [na, pa, ea, nb, pb, eb] = [a.nom, a.prenom, a.email, b.nom, b.prenom, b.email].map(simple);
  const memeMail = ea && ea === eb;
  const memeNom = na && na === nb && pa === pb, inverse = na && pa && na === pb && pa === nb;
  if (memeNom || inverse) return { sur: true, pourquoi: memeMail ? "Même nom et même e-mail" : inverse ? "Nom et prénom inversés" : "Même nom et même prénom" };
  if (memeMail) return { sur: true, pourquoi: "Même e-mail, autre nom" };
  if (na && nb && pa && pb && proches(na, nb) && proches(pa, pb)) return { sur: false, pourquoi: "Nom presque pareil" };
  return null;
}
/** Les profils qui ressemblent à une personne, les plus sûrs d'abord. */
export const semblables = (personne, brocanteurs) => brocanteurs.filter((b) => b.id !== personne.id || personne.id === undefined)
  .map((b) => ({ brocanteur: b, ...ressemblance(personne, b) })).filter((x) => x.pourquoi).sort((a, b) => b.sur - a.sur);

export const CHAMPS_PROFIL = {
  nom: "Nom", prenom: "Prénom", rue: "Rue et numéro", code_postal: "Code postal", localite: "Localité", pays: "Pays",
  email: "E-mail", telephone: "Téléphone", societe: "Société", tva: "N° TVA",
};
/** Ce qui a changé entre un profil et une nouvelle demande. Une réponse vide n'efface jamais une donnée. */
export const misesAJour = (profil, demande) => Object.entries(CHAMPS_PROFIL)
  .filter(([champ]) => String(demande[champ] ?? "").trim() && String(demande[champ]).trim() !== String(profil[champ] ?? "").trim())
  .map(([champ, titre]) => ({ champ, titre, avant: profil[champ] ?? "", apres: String(demande[champ]).trim() }));
