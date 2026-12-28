// Classe les emplacements avec des règles lisibles : disponibilité, durée/type, dimensions, préférences.
const liste = (texte) => String(texte ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);
const zones = (texte) => liste(texte).filter((v) => /^[A-Z]$/.test(v));
const codes = (texte) => liste(texte);
const typePlace = (place) => String(place.type || "Circuit").toLowerCase() === "chapiteau" ? "Chapiteau" : "Circuit";
const collectionneur = (demande) => ["collections", "les_deux"].includes(demande.genre);

export function recommanderEmplacements(demande, emplacements, demandes) {
  const codesOccupes = new Set(demandes.filter((d) => d.numero !== demande.numero && d.statut !== "annule")
    .flatMap((d) => codes(d.emplacement)));
  const zonesDemandees = zones(demande.circuits);
  const emplacementsDemandes = codes(demande.emplacements_souhaites);
  return emplacements.filter((p) => p.actif !== false && !codesOccupes.has(String(p.code).toUpperCase()))
    .map((p) => {
      const code = String(p.code).toUpperCase();
      const type = typePlace(p);
      const correspondAuCode = emplacementsDemandes.includes(code);
      const correspondALaZone = zonesDemandees.includes(String(p.zone).toUpperCase());
      return { ...p, type, correspondAuCode, correspondALaZone,
        raison: correspondAuCode ? "emplacement demandé" : correspondALaZone ? "zone demandée"
          : type === "Chapiteau" ? "chapiteau réservé aux collectionneurs" : "emplacement libre compatible" };
    })
    .filter((p) => {
      const chapiteau = p.type === "Chapiteau";
      const typeAutorise = !chapiteau || collectionneur(demande);
      const jourAutorise = demande.jours === "deux_jours"
        || (chapiteau ? demande.jours === "samedi" : String(p.zone).toUpperCase() === "J");
      const dimensionsOk = Number(p.largeur) >= Number(demande.facade)
        && (chapiteau || Number(p.profondeur) >= Number(demande.profondeur));
      return typeAutorise && jourAutorise && dimensionsOk;
    })
    .sort((a, b) => Number(b.correspondAuCode) - Number(a.correspondAuCode)
      || Number(b.correspondALaZone) - Number(a.correspondALaZone)
      || Number(b.type === "Chapiteau" && collectionneur(demande)) - Number(a.type === "Chapiteau" && collectionneur(demande))
      || (Number(a.largeur) - Number(demande.facade)) - (Number(b.largeur) - Number(demande.facade))
      || (Number(a.profondeur) - Number(demande.profondeur)) - (Number(b.profondeur) - Number(demande.profondeur))
      || String(a.code).localeCompare(String(b.code)));
}
