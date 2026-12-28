// Classe les emplacements libres avec des critères lisibles et modifiables par le comité.
export function recommanderEmplacements(demande, emplacements, demandes) {
  const codesOccupes = new Set(demandes.filter((d) => d.numero !== demande.numero && d.statut !== "annule")
    .flatMap((d) => String(d.emplacement ?? "").split(/[,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean)));
  const zones = String(demande.circuits ?? "").toUpperCase().match(/[A-Z]/g) ?? [];
  const souhaites = String(demande.emplacements_souhaites ?? "").split(/[,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean);
  return emplacements.filter((p) => p.actif !== false && !codesOccupes.has(String(p.code).toUpperCase()))
    .map((p) => {
      const place = String(p.code).toUpperCase();
      const specifique = souhaites.includes(place);
      const zone = zones.includes(String(p.zone).toUpperCase());
      const profondeurOk = Number(p.profondeur) >= Number(demande.profondeur);
      const largeurOk = Number(p.largeur) >= Number(demande.facade);
      let score = (specifique ? 1000 : 0) + (zone ? 250 : 0) + (profondeurOk ? 100 : -500) + (largeurOk ? 100 : -500);
      const raison = specifique ? "emplacement demandé" : zone ? "zone préférée" : "place disponible";
      return { ...p, score, raison };
    })
    .filter((p) => Number(p.profondeur) >= Number(demande.profondeur) && Number(p.largeur) >= Number(demande.facade) && (demande.jours === "deux_jours" || String(p.zone).toUpperCase() === "J"))
    .sort((a, b) => b.score - a.score || (Number(a.largeur) - Number(demande.facade)) - (Number(b.largeur) - Number(demande.facade)) || String(a.code).localeCompare(String(b.code)));
}
