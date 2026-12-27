// Les calculs du paiement : communication structurée, compte et contenu du QR code.
// Rien ici ne dépend du serveur ni de la base : le numéro de demande et le montant suffisent.

/** 261227-001 donne +++261/2270/00155+++ : date, ordre du jour sur 4 chiffres, puis 2 chiffres de contrôle (modulo 97). */
export function communication(numero) {
  const [, jour, ordre] = /^(\d{6})-(\d{3,4})$/.exec(numero) ?? [];
  if (!jour) throw new Error(`Numéro de demande incorrect : ${numero}`);
  const base = jour + ordre.padStart(4, "0");
  const chiffres = base + String(Number(base) % 97 || 97).padStart(2, "0");
  return `+++${chiffres.slice(0, 3)}/${chiffres.slice(3, 7)}/${chiffres.slice(7)}+++`;
}

/** Vérifie les chiffres de contrôle d'un IBAN. */
export function compteValable(compte) {
  const iban = compte.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || (iban.startsWith("BE") && iban.length !== 16)) return false;
  const chiffres = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) => l.charCodeAt(0) - 55);
  return BigInt(chiffres) % 97n === 1n;
}
export const COMPTE_ESSAI = "BE00 0000 0000 0000";

/** Le texte du QR code de virement européen (norme EPC069-12, version 2, sans BIC). */
export const contenuQr = ({ compte, beneficiaire, montant, numero }) =>
  ["BCD", "002", "1", "SCT", "", beneficiaire.slice(0, 70), compte.replace(/\s/g, ""), `EUR${montant.toFixed(2)}`, "", "",
    communication(numero)].join("\n");

/** Le montant d'une demande, s'il peut être payé par virement. */
export const montantValable = (montant) => Number.isFinite(montant) && montant >= 0.01 && montant <= 99999.99;

/**
 * L'adresse de la page de paiement. Ce qui suit « # » reste dans le navigateur.
 * Le nom et le stand ne servent qu'au PDF. La formule « lien_paiement » de Baserow écrit la même adresse.
 */
export const lienPaiement = (page, { numero, montant, prenom, nom, facade, profondeur, jours, zone, emplacement }) =>
  `${page}#${new URLSearchParams({
    demande: numero, montant: montant.toFixed(2), nom: `${prenom} ${nom}`, facade, profondeur, jours, zone: zone ?? "", emplacement: emplacement ?? "",
  })}`;

export const euros = (n, langue) => new Intl.NumberFormat({ fr: "fr-BE", en: "en-GB", nl: "nl-BE" }[langue], { style: "currency", currency: "EUR" }).format(n);
