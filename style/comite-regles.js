// Les règles du comité : priorités, tarifs et étape de chaque demande. Aucun affichage ici : la page est dans comite.js.
import { euros as enEuros, montantValable } from "./paiement.js";

/** « emplacements » est une fonction, car la liste des places change pendant que la page est ouverte. */
export function ouvrirRegles({ reservations: r, prix, edition, emplacements }) {
  const typePlace = (place) => String(place?.type || "Circuit").toLowerCase() === "chapiteau" ? "Chapiteau" : "Circuit";
  const placesDeDemande = (d) => emplacementsDe(d).map((code) => emplacements().find((p) => String(p.code).toUpperCase() === code)).filter(Boolean);
  const tarifCircuit = (d) => Number(prix[d.jours === "deux_jours" ? "deux_jours" : "un_jour"]);
  const estimer = (d, places = []) => {
    const attribuees = Array.isArray(places) ? places : [places].filter(Boolean);
    const types = [...new Set(attribuees.map(typePlace))];
    if (types.length > 1) return null;
    const type = types[0] || "Circuit";
    const facade = Number(d.facade), profondeur = Number(d.profondeur);
    if (!(facade > 0) || !Number.isFinite(facade)) return null;
    let tarif, base;
    if (type === "Chapiteau") {
      tarif = d.jours === "deux_jours" ? Number(prix.chapiteau_deux_jours)
        : d.jours === "samedi" ? Number(prix.chapiteau_un_jour) : NaN;
      base = facade; // Les tarifs chapiteau sont facturés par mètre de table.
    } else {
      tarif = tarifCircuit(d);
      base = facade * profondeur;
    }
    if (!(tarif > 0) || !(base > 0) || !Number.isFinite(base * tarif)) return null;
    return Math.round((base * tarif + Number.EPSILON) * 100) / 100;
  };
  const detailTarif = (d, places = []) => {
    const attribuees = places.length ? places : placesDeDemande(d);
    const types = [...new Set(attribuees.map(typePlace))];
    if (types.length > 1) return "Tarif impossible à calculer : les emplacements mélangent circuit et chapiteau.";
    const type = types[0] || "Circuit";
    const total = estimer(d, attribuees);
    if (type === "Chapiteau") {
      if (d.jours === "dimanche") return "Chapiteau le dimanche : aucun tarif d’un jour n’est indiqué dans les règles. Montant à arbitrer.";
      const tarif = d.jours === "deux_jours" ? Number(prix.chapiteau_deux_jours) : Number(prix.chapiteau_un_jour);
      if (total == null) return "Estimation chapiteau impossible : vérifiez la durée et les mètres de table.";
      return "Chapiteau : " + metres(d.facade) + " m de table × " + formatNombre(tarif) + " €/m = " + euros(total) + ".";
    }
    const tarif = tarifCircuit(d), surface = Number(d.facade) * Number(d.profondeur);
    if (total == null) return "Estimation circuit impossible : vérifiez la durée et les dimensions.";
    return "Circuit : " + metres(d.facade) + " × " + metres(d.profondeur) + " m = " + formatNombre(surface) + " m² × " + formatNombre(tarif) + " €/m² = " + euros(total) + ".";
  };
  const prioriteInfo = (d) => {
    const instant = Date.parse(d.recue_le ?? "");
    const date = Number.isFinite(instant)
      ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(instant))
      : "";
    const annee = Number(d.edition || edition);
    const jusquau = r.priorites?.riverains_et_anciens_meme_place_jusquau || "03-31";
    const apartirdu = r.priorites?.anciens_change_et_nouveaux_apartirde || "04-15";
    const avantFinMars = Boolean(date && date <= annee + "-" + jusquau);
    const depuis15Avril = Boolean(date && date >= annee + "-" + apartirdu);
    const dateLisible = (moisJour) => {
      const [mois, jour] = moisJour.split("-").map(Number);
      return new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, mois - 1, jour, 12)));
    };
    const limiteAffichee = dateLisible(jusquau);
    const debutAffiche = dateLisible(apartirdu);
    const p1 = Number(r.types.riverain.priorite || 1);
    const p2 = Number(r.types.ancien.priorite || 2);
    const p3 = Number(r.types.ancien_change.priorite || 3);
    const p4 = Number(r.types.nouveau.priorite || 4);
    const p5 = Number(r.types.nouveau.priorite_un_jour || 5);
    if (avantFinMars && d.situation === "riverain") return { rang: p1, libelle: "P" + p1 + " · " + r.types.riverain.titre, detail: "Demande reçue au plus tard le " + limiteAffichee + "." };
    if (avantFinMars && d.situation === "ancien") return { rang: p2, libelle: "P" + p2 + " · " + r.types.ancien.titre, detail: "Demande reçue au plus tard le " + limiteAffichee + "." };
    if (depuis15Avril && d.situation === "ancien_change") return { rang: p3, libelle: "P" + p3 + " · " + r.types.ancien_change.titre, detail: "Demande reçue à partir du " + debutAffiche + "." };
    if (depuis15Avril && d.situation === "nouveau" && d.jours === "deux_jours") return { rang: p4, libelle: "P" + p4 + " · " + r.types.nouveau.titre + ", deux jours", detail: "Demande reçue à partir du " + debutAffiche + "." };
    if (depuis15Avril && d.situation === "nouveau" && d.jours !== "deux_jours") return { rang: p5, libelle: "P" + p5 + " · " + r.types.nouveau.titre + ", un jour", detail: "Demande reçue à partir du " + debutAffiche + "." };
    const raison = !date ? "Date de réception absente : priorité impossible à appliquer."
      : !avantFinMars && !depuis15Avril ? "La période du 1er au 14 avril n’a pas de priorité définie."
      : "Cette combinaison de date et de catégorie n’a pas de priorité définie.";
    return { rang: 99, libelle: "À arbitrer", detail: raison };
  };
  const priorite = (d) => prioriteInfo(d).rang;
  const dateRecue = (d) => { const t = Date.parse(d.recue_le ?? ""); return Number.isFinite(t) ? t : Infinity; };
  const comparerArrivee = (a, b) => dateRecue(a) - dateRecue(b) || String(a.numero).localeCompare(String(b.numero));
  const comparerPriorite = (a, b) => priorite(a) - priorite(b) || comparerArrivee(a, b);
  const emplacementAttribue = (d) => Boolean(String(d.zone ?? "").trim() && String(d.emplacement ?? "").trim());
  const listeCodes = (texte) => String(texte ?? "").split(/[,;|]+/).map((code) => code.trim().toUpperCase()).filter(Boolean);
  const emplacementsDe = (d) => listeCodes(d.emplacement);
  const zonesDemandees = (d) => listeCodes(d.circuits).filter((zone) => /^[A-Z]$/.test(zone));
  const emplacementsSouhaites = (d) => listeCodes(d.emplacements_souhaites);
  const euros = (n) => n == null || n === "" || !Number.isFinite(Number(n)) ? "À calculer" : enEuros(Number(n), "fr");
  const formatNombre = (n) => new Intl.NumberFormat("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
  const metres = (n) => new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 2 }).format(Number(n) || 0);
  const jourCourt = (d) => new Intl.DateTimeFormat("fr-BE").format(new Date(d + "T12:00"));
  const dateReceptionAffichee = (d) => Number.isFinite(dateRecue(d)) ? new Intl.DateTimeFormat("fr-BE", { dateStyle: "medium", timeZone: "Europe/Brussels" }).format(new Date(dateRecue(d))) : "date non renseignée";
  const quand = (d) => new Intl.DateTimeFormat("fr-BE", { dateStyle: "long", timeStyle: "short" }).format(new Date(d));
  const simple = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  /** Toutes les places notées existent dans l'inventaire, et la zone est connue. */
  const placee = (d) => emplacementAttribue(d) && placesDeDemande(d).length === emplacementsDe(d).length;
  // Avec le Google Sheet, l'argent reçu vient du Journal. Avec Baserow, le comité change le statut.
  const estPayee = (d) => d.paiement !== undefined ? ["Payé", "Trop payé"].includes(d.paiement) : ["paye", "place"].includes(d.statut) || Boolean(d.paye_le);
  const parti = (mail) => mail && !/Brouillon|Échec/.test(mail.mode) ? mail.le : null;
  const demandeeLe = (d) => parti(d.courriers?.demande) || d.paiement_demande_le || null;
  /** Où en est une demande : la seule question que la page pose pour savoir quoi proposer. */
  const etape = (d) => {
    if (d.statut === "annule") return "annulee";
    if (!placee(d)) return "placer";
    if (estPayee(d)) return (d.courriers ? parti(d.courriers.confirmation) : d.statut === "place") ? "fini" : "confirmer";
    return d.statut === "a_payer" && demandeeLe(d) && montantValable(d.montant) ? "attendre" : "demander";
  };

  return { typePlace, placesDeDemande, tarifCircuit, estimer, detailTarif, prioriteInfo, priorite, dateRecue, comparerArrivee, comparerPriorite, emplacementAttribue, listeCodes, emplacementsDe, zonesDemandees, emplacementsSouhaites, euros, formatNombre, metres, jourCourt, dateReceptionAffichee, quand, simple, placee, estPayee, parti, demandeeLe, etape };
}
