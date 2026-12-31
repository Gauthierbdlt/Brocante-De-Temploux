// Les zones et leurs places : le même calcul pour le serveur et pour la page du comité (copié dans style/ à la publication).
// Une zone : { zone: "A", rue, type: "Circuit" ou "Chapiteau", places: nombre, ou null si le comité ne l'a pas encore rempli }.
// Avec la liste officielle du comité, une zone a aussi une « liste » : les vraies places, avec leur numéro, leur taille et leurs règles.
// Une demande placée a une « zone » et un « emplacement » : les numéros (« A018, A020 »), ou sans liste un nombre (« 2 places »).
const codes = (texte) => String(texte ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);

/** Certaines places ne se louent que pour les deux jours, ou que le samedi : la remarque de la liste officielle le dit. */
const REGLES = [[/(\bRES\.?\s+EXPOSANTS?\s+)?\b(2|DEUX)\s*JOURS\b/i, "deux_jours"], [/\bSAM(EDI)?\.?\s+SEULEMENT\b/i, "samedi"]];
/** Le script envoie chaque place en court : [numéro, façade, profondeur, remarque, 1 si elle est disponible, chapiteau]. */
function lirePlace([code, facade, profondeur, remarque = "", actif = 1, groupe = ""]) {
  const [forme, regle] = REGLES.find(([r]) => r.test(remarque)) ?? [];
  // Une autre remarque (un nom, une sortie de garage…) : seul le comité peut décider de donner cette place.
  return { code: String(code), facade, profondeur, remarque, actif: Boolean(actif), groupe, regle: regle ?? "", aVerifier: Boolean((forme ? remarque.replace(forme, "") : remarque).trim()) };
}
/** Google Sheet : les zones viennent de Paramètres. Baserow, ou un ancien script : chaque emplacement actif compte pour une place. */
export function lireZones({ zones, emplacements = [] }) {
  if (zones) return zones.map((z) => Array.isArray(z.liste?.[0]) ? { ...z, liste: z.liste.map(lirePlace) } : z);
  const trouvees = {};
  for (const p of emplacements) {
    if (p.actif === false) continue;
    const z = String(p.zone).trim().toUpperCase();
    trouvees[z] ??= { zone: z, rue: String(p.rue ?? "").replace(/\s+\d+\s*\w?$/, ""), type: p.type || "Circuit", places: 0 };
    trouvees[z].places++;
  }
  return Object.values(trouvees).sort((a, b) => a.zone.localeCompare(b.zone));
}
/** Combien de places prend un stand, d'après sa façade. La façade d'une place se règle dans Paramètres (2 m si elle manque). */
export const placesPour = (d, metresParPlace) => Math.max(1, Math.ceil((Number(d.facade) || 0) / (Number(metresParPlace) || 2) - 1e-6));
export const enPlaces = (n) => `${n} place${n > 1 ? "s" : ""}`;
export const estChapiteau = (zone) => String(zone?.type).toLowerCase() === "chapiteau";
export const zoneDe = (d, zones) => zones.find((z) => z.zone === codes(d.zone)[0]) ?? null;
/** Les vraies places d'une demande, ou aucune si un de ses numéros n'est pas dans la liste de la zone. */
export function numerosDe(d, zone) {
  const siens = [...new Set(codes(d.emplacement))].map((c) => zone?.liste?.find((p) => p.code === c));
  return siens.every(Boolean) ? siens : [];
}
/** Le nombre de places d'une demande : 0 tant qu'elle n'est pas placée. */
export function placesDe(d) {
  if (!codes(d.zone).length) return 0;
  const nombre = /^\s*(\d{1,3})(\s*places?)?\s*$/i.exec(d.emplacement ?? "");
  return nombre ? Number(nombre[1]) : new Set(codes(d.emplacement)).size;
}
/** Les places prises dans une zone, le jour le plus chargé : une place peut servir le samedi à l'un et le dimanche à l'autre. */
export function prises(zone, demandes, jours = "deux_jours", sauf = null) {
  const ici = demandes.filter((d) => d.statut !== "annule" && d.numero !== sauf && codes(d.zone)[0] === zone.zone);
  const le = (jour) => ici.filter((d) => d.jours !== (jour === "samedi" ? "dimanche" : "samedi")).reduce((n, d) => n + placesDe(d), 0);
  return jours === "deux_jours" ? Math.max(le("samedi"), le("dimanche")) : le(jours);
}
const memeJour = (a, b) => a === b || a === "deux_jours" || b === "deux_jours";
/** Qui occupe chaque place, pour ces jours : numéro → demandes. */
export function occupants(zone, demandes, jours = "deux_jours", sauf = null) {
  const qui = new Map();
  for (const d of demandes) {
    if (d.statut === "annule" || d.numero === sauf || codes(d.zone)[0] !== zone.zone || !memeJour(d.jours, jours)) continue;
    for (const c of codes(d.emplacement)) qui.set(c, [...(qui.get(c) ?? []), d]);
  }
  return qui;
}
/** Infini si le nombre de places de la zone n'est pas encore rempli. */
export function libres(zone, demandes, jours, sauf) {
  if (!zone.liste) return zone.places == null ? Infinity : zone.places - prises(zone, demandes, jours, sauf);
  const qui = occupants(zone, demandes, jours, sauf);
  return zone.liste.filter((p) => p.actif && !qui.has(p.code) && (!jours || !p.regle || p.regle === jours)).length;
}
const UN_JOUR = "Un stand d'un seul jour va dans la zone J";
const uniquementJ = (d, zone) => d.jours !== "deux_jours" && !estChapiteau(zone) && zone.zone !== "J";
/** Ce qui empêche de donner cette place précise, ou « ». « qui » vient de occupants(). */
export function refusPlace(d, zone, p, qui) {
  if (!p.actif) return `La place ${p.code} n'est pas disponible`;
  if (p.regle === "deux_jours" && d.jours !== "deux_jours") return `La place ${p.code} ne se loue que pour les deux jours`;
  if (p.regle === "samedi" && d.jours !== "samedi") return `La place ${p.code} ne se loue que le samedi`;
  if (uniquementJ(d, zone) && p.regle !== "samedi") return UN_JOUR;
  return qui.has(p.code) ? `La place ${p.code} est déjà prise` : "";
}

/** Ce qui empêche de donner ces places à cette demande, ou « ». « choix » : un nombre de places, ou des numéros si la zone a sa liste. */
export function empechement(d, zone, choix, demandes) {
  if (!zone) return "Cette zone n'existe pas dans la liste des zones";
  if (estChapiteau(zone)) {
    if (!["collections", "les_deux"].includes(d.genre)) return "Le chapiteau est réservé aux collectionneurs";
    if (d.jours === "dimanche") return "Sous chapiteau, aucun prix n'existe pour le dimanche seul";
  } else if (!zone.liste && uniquementJ(d, zone)) return UN_JOUR;
  if (zone.liste) {
    if (!Array.isArray(choix) || !choix.length) return "Choisissez le numéro de la place";
    const qui = occupants(zone, demandes, d.jours, d.numero);
    for (const code of choix) {
      const p = zone.liste.find((x) => x.code === code);
      const refus = p ? refusPlace(d, zone, p, qui) : `La place ${code} n'existe pas dans la zone ${zone.zone}`;
      if (refus) return refus;
    }
    return "";
  }
  const nombre = choix;
  if (!(nombre >= 1)) return "Indiquez au moins une place";
  const reste = libres(zone, demandes, d.jours, d.numero);
  if (reste >= nombre) return "";
  return reste > 0 ? `Il reste ${enPlaces(reste)} dans la zone ${zone.zone}, et il en faut ${nombre}` : `La zone ${zone.zone} est complète`;
}
/** Les numéros écrits dans une demande, pour empechement(). */
export const choixDe = (d, zone) => zone?.liste ? [...new Set(codes(d.emplacement))] : placesDe(d);
