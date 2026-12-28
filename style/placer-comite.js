// Règles transparentes : contraintes d’abord, préférences ensuite. Aucun taux de satisfaction inventé.
export function calculerPropositions(demandes, emplacements, prioriteInfo, recommander) {
  const actifs = demandes.filter((d) => d.statut !== "annule");
  const ordre = [...actifs].sort((a, b) => {
    const pa = prioriteInfo(a), pb = prioriteInfo(b);
    return pa.rang - pb.rang || new Date(a.recue_le) - new Date(b.recue_le);
  });
  const aTraiter = ordre.filter((d) => !String(d.emplacement ?? "").trim());
  const planning = [...actifs], resultats = [];
  for (const demande of aTraiter) {
    const priorite = prioriteInfo(demande);
    const place = recommander(demande, emplacements, planning)[0] ?? null;
    if (!place) {
      resultats.push({ demande, place: null, priorite: priorite.libelle, criteres: [], taux: null,
        erreur: "Aucune place disponible ne satisfait les contraintes de dimensions et de jour." });
      continue;
    }
    const souhaitees = String(demande.emplacements_souhaites ?? "").split(/[,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
    const zones = String(demande.circuits ?? "").toUpperCase().match(/[A-Z]/g) ?? [];
    const criteres = [];
    const ajouter = (libelle, respecte) => criteres.push({ libelle, respecte });
    if (souhaitees.length) ajouter(`Code demandé : ${souhaitees.join(", ")}`, souhaitees.includes(String(place.code).toUpperCase()));
    if (zones.length) ajouter(`Zone demandée : ${zones.join(", ")}`, zones.includes(String(place.zone).toUpperCase()));
    ajouter(`Dimensions : ${demande.facade} × ${demande.profondeur} m`,
      Number(place.largeur) >= Number(demande.facade) && Number(place.profondeur) >= Number(demande.profondeur));
    if (demande.jours !== "deux_jours") ajouter("Règle d’un jour : circuit J", String(place.zone).toUpperCase() === "J");
    const taux = Math.round(100 * criteres.filter((c) => c.respecte).length / criteres.length);
    resultats.push({ demande, place, priorite: priorite.libelle, criteres, taux,
      montant: (demande.jours === "deux_jours" ? 9.5 : 5.5) * Number(demande.facade) * Number(demande.profondeur) });
    planning.push({ ...demande, zone: place.zone, emplacement: place.code, statut: "a_payer" });
  }
  return resultats;
}
