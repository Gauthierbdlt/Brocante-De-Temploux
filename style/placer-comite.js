// Propose une zone et, avec la liste officielle, des places précises : les règles du comité d'abord, puis les zones souhaitées.
import { empechement, enPlaces, estChapiteau, libres, occupants, refusPlace } from "./zones.js";

const DE_SUITE = 12; // au-delà, c'est au comité de composer le stand
const rangDe = (code) => { const [, n = "0", suffixe = ""] = /(\d+)(.*)$/.exec(code) ?? []; return [Number(n), suffixe]; };
export const parNumeroDePlace = (a, b) => { const [n, s] = rangDe(a.code), [m, t] = rangDe(b.code); return n - m || s.localeCompare(t); };
/** Un côté de la rue a les numéros impairs, l'autre les numéros pairs. Chaque chapiteau est à part. */
export const cotesDe = (zone) => {
  const cotes = new Map();
  for (const p of [...zone.liste].sort(parNumeroDePlace)) {
    const nom = p.groupe || (rangDe(p.code)[0] % 2 ? "Côté impair" : "Côté pair");
    cotes.set(nom, [...(cotes.get(nom) ?? []), p]);
  }
  return [...cotes].map(([nom, places]) => ({ nom, places })).sort((a, b) => b.nom.localeCompare(a.nom)).reverse();
};
const longueur = (places) => places.reduce((t, p) => t + p.facade, 0);

/** La plus petite place assez longue, sinon le moins possible de places qui se suivent du même côté. Des numéros, ou aucun. */
export function choisirPlaces(d, zone, demandes) {
  const besoin = Number(d.facade) || 0, fond = estChapiteau(zone) ? 0 : Number(d.profondeur) || 0;
  const qui = occupants(zone, demandes, d.jours, d.numero);
  const bonne = (p) => !p.aVerifier && !refusPlace(d, zone, p, qui);
  const essais = [];
  for (const { places } of cotesDe(zone)) {
    places.forEach((_, debut) => {
      const suite = [];
      for (let i = debut; i < places.length && suite.length < DE_SUITE && bonne(places[i]); i++) {
        suite.push(places[i]);
        if (longueur(suite) >= besoin - 1e-6) { essais.push(suite); return; }
      }
    });
  }
  const tropCourt = (s) => Number(s.some((p) => p.profondeur < fond - 1e-6));
  const surface = (s) => s.reduce((t, p) => t + p.facade * p.profondeur, 0);
  essais.sort((a, b) => tropCourt(a) - tropCourt(b) || a.length - b.length || longueur(a) - longueur(b) || surface(a) - surface(b));
  return essais[0]?.map((p) => p.code) ?? [];
}

/** Les zones où cette demande peut aller avec toutes ses places, la meilleure d'abord. « choix » : les numéros, ou le nombre de places. */
export function zonesPossibles(demande, zones, demandes, souhaitees, nombre) {
  const rang = (z) => { const i = souhaitees.indexOf(z.zone); return i < 0 ? souhaitees.length : i; };
  const collectionneur = ["collections", "les_deux"].includes(demande.genre), unJour = demande.jours !== "deux_jours";
  return zones.map((z) => ({ ...z, choix: z.liste ? choisirPlaces(demande, z, demandes) : nombre }))
    .filter((z) => !empechement(demande, z, z.choix, demandes))
    .map((z) => ({ ...z, libres: libres(z, demandes, demande.jours, demande.numero), souhaitee: souhaitees.includes(z.zone) }))
    .sort((a, b) => rang(a) - rang(b) || (collectionneur ? Number(estChapiteau(b)) - Number(estChapiteau(a)) : 0)
      || (unJour ? Number(b.zone === "J") - Number(a.zone === "J") : 0) || a.zone.localeCompare(b.zone));
}
export const enEmplacement = (choix) => Array.isArray(choix) ? choix.join(", ") : enPlaces(choix);

/** Une zone par demande à placer. Chaque proposition retire ses places : la dernière n'est jamais proposée à deux exposants. */
export function proposer(demandes, zones, aPlacer, souhaitees, combien) {
  const planning = demandes.filter((d) => !aPlacer.includes(d));
  return new Map(aPlacer.map((d) => {
    const zone = zonesPossibles(d, zones, planning, souhaitees(d), combien(d))[0] ?? null;
    if (zone) planning.push({ ...d, zone: zone.zone, emplacement: enEmplacement(zone.choix) });
    return [d.numero, zone];
  }));
}
