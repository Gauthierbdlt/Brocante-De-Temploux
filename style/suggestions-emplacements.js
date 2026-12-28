// Classe les emplacements avec des règles lisibles : emplacement demandé, zone demandée, puis surface la plus proche.
const liste = (texte) => String(texte ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);
const zones = (texte) => liste(texte).filter((v) => /^[A-Z]$/.test(v));
const codes = (texte) => liste(texte);

export function recommanderEmplacements(demande, emplacements, demandes) {
  const codesOccupes = new Set(demandes.filter((d) => d.numero !== demande.numero && d.statut !== "annule")
    .flatMap((d) => codes(d.emplacement)));
  const zonesDemandees = zones(demande.circuits);
  const emplacementsDemandes = codes(demande.emplacements_souhaites);
  return emplacements.filter((p) => p.actif !== false && !codesOccupes.has(String(p.code).toUpperCase()))
    .map((p) => {
      const code = String(p.code).toUpperCase();
      const correspondAuCode = emplacementsDemandes.includes(code);
      const correspondALaZone = zonesDemandees.includes(String(p.zone).toUpperCase());
      return { ...p, correspondAuCode, correspondALaZone,
        raison: correspondAuCode ? "emplacement demandé" : correspondALaZone ? "zone demandée" : "emplacement libre compatible" };
    })
    .filter((p) => Number(p.largeur) >= Number(demande.facade)
      && Number(p.profondeur) >= Number(demande.profondeur)
      && (demande.jours === "deux_jours" || String(p.zone).toUpperCase() === "J"))
    .sort((a, b) => Number(b.correspondAuCode) - Number(a.correspondAuCode)
      || Number(b.correspondALaZone) - Number(a.correspondALaZone)
      || (Number(a.largeur) - Number(demande.facade)) - (Number(b.largeur) - Number(demande.facade))
      || (Number(a.profondeur) - Number(demande.profondeur)) - (Number(b.profondeur) - Number(demande.profondeur))
      || String(a.code).localeCompare(String(b.code)));
}
