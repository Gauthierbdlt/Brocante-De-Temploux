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
      resultats.push({ demande, place: null, satisfaction: 0, respectes: [], nonRespectes: ["Aucune place libre ne respecte les dimensions demandées."], explication: "Aucune proposition disponible." });
      continue;
    }
    const souhaitees = String(demande.emplacements_souhaites ?? "").split(/[,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
    const zones = String(demande.circuits ?? "").toUpperCase().match(/[A-Z]/g) ?? [];
    const codeOk = souhaitees.includes(String(place.code).toUpperCase());
    const zoneOk = zones.includes(String(place.zone).toUpperCase());
    const tailleOk = Number(place.largeur) >= Number(demande.facade) && Number(place.profondeur) >= Number(demande.profondeur);
    const satisfaction = codeOk && zoneOk ? 100 : codeOk ? 90 : zoneOk ? 80 : 60;
    const respectes = [], nonRespectes = [];
    if (codeOk) respectes.push(`Emplacement demandé ${place.code}`); else if (souhaitees.length) nonRespectes.push(`Codes demandés : ${souhaitees.join(", ")} (indisponibles)`);
    if (zoneOk) respectes.push(`Zone préférée ${place.zone}`); else if (zones.length) nonRespectes.push(`Zone proposée ${place.zone}, hors zones demandées ${zones.join(", ")}`);
    if (tailleOk) respectes.push("Largeur et profondeur demandées"); else nonRespectes.push("Dimensions insuffisantes");
    if (demande.jours !== "deux_jours" && place.zone !== "J") nonRespectes.push("Règle d’un jour : placement dans le circuit J");
    if (demande.jours !== "deux_jours" && place.zone === "J") respectes.push("Règle d’un jour : circuit J");
    resultats.push({ demande, place, satisfaction, respectes, nonRespectes, explication: [...respectes, ...nonRespectes].join(" · ") });
    planning.push({ ...demande, zone: place.zone, emplacement: place.code, statut: "a_payer" });
  }
  return resultats;
}
