// Les calculs du paiement : communication structurée, compte et contenu du QR code.
// Rien ici ne dépend du serveur ni de la base.

const controle = (base) => String(Number(base) % 97 || 97).padStart(2, "0");
const presenter = (chiffres) => `+++${chiffres.slice(0, 3)}/${chiffres.slice(3, 7)}/${chiffres.slice(7)}+++`;
/**
 * La communication structurée d'une réservation : l'année, le numéro de la ligne dans Baserow sur 6 chiffres, puis 2 chiffres
 * de contrôle. La référence du comité contient un nom, or une communication structurée n'accepte que des chiffres.
 * La réservation 42 de 2027 donne +++202/7000/042cc+++.
 */
export function communication({ edition, id }) {
  const base = `${edition}${String(id).padStart(6, "0")}`;
  if (!/^\d{10}$/.test(base)) throw new Error(`Réservation sans communication : ${base}`);
  return presenter(base + controle(base));
}
/** Celle qu'un lien de paiement contient, ou « ». Les liens d'avant 2027 donnaient un numéro comme 261227-001. */
export function lireCommunication(chiffres, ancienNumero = "") {
  const [, jour, ordre] = /^(\d{6})-(\d{3,4})$/.exec(ancienNumero) ?? [];
  if (jour) { const base = jour + ordre.padStart(4, "0"); return presenter(base + controle(base)); }
  return /^\d{12}$/.test(chiffres ?? "") && controle(chiffres.slice(0, 10)) === chiffres.slice(10) ? presenter(chiffres) : "";
}

/** « be68539007547034 » → « BE68 5390 0754 7034 » */
export const presenterCompte = (compte) => compte.replace(/\s/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
/** Vérifie les chiffres de contrôle d'un IBAN. */
export function compteValable(compte) {
  const iban = compte.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || (iban.startsWith("BE") && iban.length !== 16)) return false;
  const chiffres = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) => l.charCodeAt(0) - 55);
  return BigInt(chiffres) % 97n === 1n;
}
export const COMPTE_ESSAI = "BE00 0000 0000 0000";
/** Le compte d'essai du comité : rien que des zéros, avec « BE » ou « B ». Les banques le refusent. */
export const estCompteEssai = (compte) => /^BE?0{14}$/i.test(compte.replace(/\s/g, ""));

/** Le texte du QR code de virement européen (norme EPC069-12, version 2, sans BIC). */
export const contenuQr = ({ compte, beneficiaire, montant, communication: texte }) =>
  ["BCD", "002", "1", "SCT", "", beneficiaire.slice(0, 70), compte.replace(/\s/g, ""), `EUR${montant.toFixed(2)}`, "", "",
    texte].join("\n");

/** Le montant d'une demande, s'il peut être payé par virement. */
export const montantValable = (montant) => Number.isFinite(montant) && montant >= 0.01 && montant <= 99999.99;

/**
 * L'adresse de la page de paiement. Ce qui suit « # » reste dans le navigateur.
 * Le nom et le stand ne servent qu'au PDF.
 */
export const lienPaiement = (page, { numero, communication: texte, montant, prenom, nom, facade, profondeur, jours, zone, emplacement }) =>
  `${page}#${new URLSearchParams({
    demande: numero, communication: texte.replace(/\D/g, ""), montant: montant.toFixed(2), nom: `${prenom} ${nom}`, facade, profondeur, jours, zone: zone ?? "", emplacement: emplacement ?? "",
  })}`;

export const euros = (n, langue) => new Intl.NumberFormat({ fr: "fr-BE", en: "en-GB", nl: "nl-BE" }[langue], { style: "currency", currency: "EUR" }).format(n);
