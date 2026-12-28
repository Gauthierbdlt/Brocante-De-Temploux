// Propositions explicables : contraintes de placement, préférences, tarif calculé à partir des règles du site.
const liste = (texte) => String(texte ?? "").split(/[,;|]+/).map((v) => v.trim().toUpperCase()).filter(Boolean);
const zones = (texte) => liste(texte).filter((v) => /^[A-Z]$/.test(v));
const dateRecue = (demande) => { const valeur = Date.parse(demande.recue_le ?? ""); return Number.isFinite(valeur) ? valeur : Infinity; };

export function calculerPropositions(demandes, emplacements, prioriteInfo, recommander, estimer) {
  const actives = demandes.filter((d) => d.statut !== "annule");
  const ordre = [...actives].sort((a, b) => prioriteInfo(a).rang - prioriteInfo(b).rang
    || dateRecue(a) - dateRecue(b) || String(a.numero).localeCompare(String(b.numero)));
  const aTraiter = ordre.filter((d) => !String(d.emplacement ?? "").trim());
  const planning = [...actives];
  const resultats = [];
  for (const demande of aTraiter) {
    const priorite = prioriteInfo(demande);
    const place = recommander(demande, emplacements, planning)[0] ?? null;
    if (!place) {
      resultats.push({ demande, place: null, priorite: priorite.libelle, prioriteDetail: priorite.detail, criteres: [], montant: null,
        erreur: "Aucun emplacement libre ne respecte les dimensions et la règle du circuit J, lorsqu’elle s’applique. Vérifiez l’inventaire ; le calcul ne regroupe pas automatiquement deux adresses." });
      continue;
    }
    const codesDemandes = liste(demande.emplacements_souhaites);
    const zonesDemandees = zones(demande.circuits);
    const criteres = [];
    const ajouter = (libelle, respecte) => criteres.push({ libelle, respecte });
    ajouter("Largeur : " + place.largeur + " m disponible pour " + demande.facade + " m demandés", Number(place.largeur) >= Number(demande.facade));
    ajouter("Profondeur : " + place.profondeur + " m disponible pour " + demande.profondeur + " m demandés", Number(place.profondeur) >= Number(demande.profondeur));
    if (demande.jours !== "deux_jours") ajouter("Réservation d’un jour : circuit J", String(place.zone).toUpperCase() === "J");
    if (zonesDemandees.length) ajouter("Zone souhaitée : " + zonesDemandees.join(", "), zonesDemandees.includes(String(place.zone).toUpperCase()));
    if (codesDemandes.length) ajouter("Emplacement(s) souhaité(s) : " + codesDemandes.join(", "), codesDemandes.includes(String(place.code).toUpperCase()));
    const montant = estimer(demande);
    resultats.push({ demande, place, priorite: priorite.libelle, prioriteDetail: priorite.detail, criteres, montant,
      erreur: montant == null ? "Estimation impossible : vérifiez la durée et les dimensions de la demande." : "" });
    planning.push({ ...demande, zone: place.zone, emplacement: place.code, statut: "a_payer" });
  }
  return resultats;
}
