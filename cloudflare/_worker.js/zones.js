// Les zones et leurs places : le même calcul pour le serveur et pour la page du comité (copié dans style/ à la publication).
// Une zone : { zone: "A", rue, type: "Circuit" ou "Chapiteau", places: nombre, ou null si le comité ne l'a pas encore rempli }.
// Une demande placée a une « zone » et un « emplacement » comme « 1 place » ou « 2 places ».
// Un ancien code comme « A-07 » reste valable et compte pour une place.
const codes = (texte) => String(texte ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);

/** Google Sheet : les zones viennent de Paramètres. Baserow, ou un ancien script : chaque emplacement actif compte pour une place. */
export function lireZones({ zones, emplacements = [] }) {
  if (zones) return zones;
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
/** Le nombre de places d'une demande : 0 tant qu'elle n'est pas placée. */
export function placesDe(d) {
  if (!codes(d.zone).length) return 0;
  const nombre = /^\s*(\d+)(\s*places?)?\s*$/i.exec(d.emplacement ?? "");
  return nombre ? Number(nombre[1]) : new Set(codes(d.emplacement)).size;
}
/** Les places prises dans une zone, le jour le plus chargé : une place peut servir le samedi à l'un et le dimanche à l'autre. */
export function prises(zone, demandes, jours = "deux_jours", sauf = null) {
  const ici = demandes.filter((d) => d.statut !== "annule" && d.numero !== sauf && codes(d.zone)[0] === zone.zone);
  const le = (jour) => ici.filter((d) => d.jours !== (jour === "samedi" ? "dimanche" : "samedi")).reduce((n, d) => n + placesDe(d), 0);
  return jours === "deux_jours" ? Math.max(le("samedi"), le("dimanche")) : le(jours);
}
/** Infini si le nombre de places de la zone n'est pas encore rempli. */
export const libres = (zone, demandes, jours, sauf) => zone.places == null ? Infinity : zone.places - prises(zone, demandes, jours, sauf);

/** Ce qui empêche de donner « nombre » places de cette zone à cette demande, ou « » si tout va bien. */
export function empechement(d, zone, nombre, demandes) {
  if (!zone) return "Cette zone n'existe pas dans la liste des zones";
  if (!(nombre >= 1)) return "Indiquez au moins une place";
  if (estChapiteau(zone)) {
    if (!["collections", "les_deux"].includes(d.genre)) return "Le chapiteau est réservé aux collectionneurs";
    if (d.jours === "dimanche") return "Sous chapiteau, aucun prix n'existe pour le dimanche seul";
  } else if (d.jours !== "deux_jours" && zone.zone !== "J") return "Un stand d'un seul jour va dans la zone J";
  const reste = libres(zone, demandes, d.jours, d.numero);
  if (reste >= nombre) return "";
  return reste > 0 ? `Il reste ${enPlaces(reste)} dans la zone ${zone.zone}, et il en faut ${nombre}` : `La zone ${zone.zone} est complète`;
}
