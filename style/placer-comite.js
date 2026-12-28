// Propositions explicables : disponibilité, règles du type d’emplacement, préférences et tarif officiel.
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
        erreur: "Aucune place individuelle libre ne respecte les règles de type, de durée et de dimensions. Les réservations d’un jour en circuit vont en J ; le chapiteau est réservé aux collectionneurs et son tarif d’un jour est publié pour le samedi. Un regroupement contigu reste à vérifier manuellement." });
      continue;
    }
    const codesDemandes = liste(demande.emplacements_souhaites);
    const zonesDemandees = zones(demande.circuits);
    const criteres = [];
    const ajouter = (libelle, respecte) => criteres.push({ libelle, respecte });
    const chapiteau = place.type === "Chapiteau";
    if (chapiteau) {
      ajouter("Chapiteau réservé aux collectionneurs", ["collections", "les_deux"].includes(demande.genre));
      ajouter("Mètres de table : " + place.largeur + " disponibles pour " + demande.facade + " demandés", Number(place.largeur) >= Number(demande.facade));
      if (demande.jours !== "deux_jours") ajouter("Tarif chapiteau d’un jour publié pour le samedi", demande.jours === "samedi");
    } else {
      ajouter("Largeur : " + place.largeur + " m disponible pour " + demande.facade + " m demandés", Number(place.largeur) >= Number(demande.facade));
      ajouter("Profondeur : " + place.profondeur + " m disponible pour " + demande.profondeur + " m demandés", Number(place.profondeur) >= Number(demande.profondeur));
      if (demande.jours !== "deux_jours") ajouter("Réservation d’un jour : circuit J", String(place.zone).toUpperCase() === "J");
    }
    if (zonesDemandees.length) ajouter("Zone souhaitée : " + zonesDemandees.join(", "), zonesDemandees.includes(String(place.zone).toUpperCase()));
    if (codesDemandes.length) ajouter("Emplacement(s) souhaité(s) : " + codesDemandes.join(", "), codesDemandes.includes(String(place.code).toUpperCase()));
    const montant = estimer(demande, [place]);
    resultats.push({ demande, place, priorite: priorite.libelle, prioriteDetail: priorite.detail, criteres, montant,
      erreur: montant == null ? "Estimation impossible : durée et tarif publiés incompatibles ou dimensions manquantes." : "" });
    planning.push({ ...demande, zone: place.zone, emplacement: place.code, statut: "a_payer" });
  }
  return resultats;
}
