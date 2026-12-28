// Produit une proposition par demande, dans l’ordre comité (priorité, puis arrivée).
export function calculerPropositions(demandes, emplacements, priorite, recommander) {
  const actifs = demandes.filter((d) => d.statut !== "annule");
  const ordre = [...actifs].sort((a, b) => priorite(a) - priorite(b) || new Date(a.recue_le) - new Date(b.recue_le));
  const dejaPlaces = (d) => String(d.emplacement ?? "").trim();
  const aTraiter = ordre.filter((d) => !dejaPlaces(d));
  const planning = [...actifs];
  const resultats = [];
  for (const demande of aTraiter) {
    const places = recommander(demande, emplacements, planning);
    const place = places[0] ?? null;
    if (!place) {
      resultats.push({ demande, place: null, satisfaction: 0, explication: "Aucune place libre ne respecte les dimensions demandées." });
      continue;
    }
    const souhaitees = String(demande.emplacements_souhaites ?? "").split(/[,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
    const zones = String(demande.circuits ?? "").toUpperCase().match(/[A-Z]/g) ?? [];
    const codeOk = souhaitees.includes(String(place.code).toUpperCase());
    const zoneOk = zones.includes(String(place.zone).toUpperCase());
    const tailleOk = Number(place.largeur) >= Number(demande.facade) && Number(place.profondeur) >= Number(demande.profondeur);
    const satisfaction = codeOk && zoneOk ? 100 : codeOk ? 90 : zoneOk ? 80 : 60;
    const points = [];
    if (codeOk) points.push("code précis demandé respecté");
    else if (souhaitees.length) points.push(`code demandé non disponible (${souhaitees.join(", ")})`);
    if (zoneOk) points.push(`zone préférée ${place.zone} respectée`);
    else if (zones.length) points.push(`zone ${place.zone} proposée hors préférences (${zones.join(", ")})`);
    points.push(tailleOk ? "largeur et profondeur suffisantes" : "dimensions à vérifier");
    points.push(`prix calculé : ${Number(place.prix).toFixed(2)} €`);
    resultats.push({ demande, place, satisfaction, explication: points.join(" · ") });
    planning.push({ ...demande, zone: place.zone, emplacement: place.code, statut: "a_payer" });
  }
  return resultats;
}
