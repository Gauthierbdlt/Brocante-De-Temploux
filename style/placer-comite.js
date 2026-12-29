// Propose une zone à chaque demande : les règles du comité d'abord, puis les zones souhaitées.
import { empechement, estChapiteau, libres } from "./zones.js";

/** Les zones où cette demande peut aller, la meilleure d'abord. */
export function zonesPossibles(demande, zones, demandes, souhaitees) {
  const rang = (z) => { const i = souhaitees.indexOf(z.zone); return i < 0 ? souhaitees.length : i; };
  const collectionneur = ["collections", "les_deux"].includes(demande.genre);
  return zones.filter((z) => !empechement(demande, z, 1, demandes))
    .map((z) => ({ ...z, libres: libres(z, demandes, demande.jours, demande.numero), souhaitee: souhaitees.includes(z.zone) }))
    .sort((a, b) => rang(a) - rang(b) || (collectionneur ? Number(estChapiteau(b)) - Number(estChapiteau(a)) : 0) || a.zone.localeCompare(b.zone));
}

/** Une zone par demande à placer. Chaque proposition retire une place : la dernière n'est jamais proposée à deux exposants. */
export function proposer(demandes, zones, aPlacer, souhaitees) {
  const planning = demandes.filter((d) => !aPlacer.includes(d));
  return new Map(aPlacer.map((d) => {
    const zone = zonesPossibles(d, zones, planning, souhaitees(d))[0] ?? null;
    if (zone) planning.push({ ...d, zone: zone.zone, emplacement: "1 place" });
    return [d.numero, zone];
  }));
}
