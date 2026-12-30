// Les zones de la page d'essai. Les rues sont vraies, les nombres de places sont inventés.
// Avec le Google Sheet, les rues et les nombres viennent de l'onglet Paramètres.
const rue = { type: "Circuit" }, chapiteau = { type: "Chapiteau" };
export const zonesExemples = [
  { ...rue, zone: "A", rue: "Rue Arsène Grosjean", places: 12 },
  { ...rue, zone: "B", rue: "Route de Spy", places: 10 },
  { ...rue, zone: "C", rue: "Rue Saint-Fargeau Ponthierry", places: 14 },
  { ...rue, zone: "D", rue: "Rue Lieutenant-Colonel Maniette", places: 16 },
  { ...rue, zone: "E", rue: "Rue Lieutenant-Colonel Maniette, fin de la rue", places: 6 },
  { ...rue, zone: "F", rue: "Rue Visart de Bocarmé", places: 8 },
  { ...rue, zone: "G", rue: "Rue Saint-Antoine", places: 2 },
  { ...rue, zone: "H", rue: "Rue Sainte-Wivinne", places: 5 },
  { ...rue, zone: "I", rue: "Rue de Geugnet", places: 9 },
  { ...rue, zone: "J", rue: "Route de Spy", places: 7 },
  { ...rue, zone: "M", rue: "Rue Commandant Materne", places: 8 },
  { ...chapiteau, zone: "CH", rue: "Chapiteau, place Jacques Madelin", places: 6 },
];
