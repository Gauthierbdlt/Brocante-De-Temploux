// Freine les envois en rafale. Compte à part dans chaque centre de Cloudflare : c'est un frein, pas un mur.
const essais = new Map(); // gardé en mémoire tant que Cloudflare laisse tourner le programme

export async function sousLaLimite(quoi, maximum) {
  const heure = Math.floor(Date.now() / 3_600_000);
  for (const [nom, e] of essais) if (e.heure !== heure) essais.delete(nom);
  const nombre = (essais.get(quoi)?.nombre ?? 0) + 1;
  essais.set(quoi, { heure, nombre });
  return nombre <= maximum;
}
