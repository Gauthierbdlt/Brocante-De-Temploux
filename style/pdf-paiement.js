// Crée la demande de paiement d'un stand, en PDF, avec son QR code. Les textes viennent de reglages/paiement.yml.
// Le script du Google Sheet dessine le même document pour Drive (document_) : changez les deux ensemble.
import qrcode from "./qrcode.js";
import { communication, contenuQr, euros } from "./paiement.js";
import { chargerPdfLib, lisiblePar } from "./pdf-outils.js";

const GAUCHE = 56;
const DROITE = 539; // une page A4 fait 595 points de large

/** L'emplacement en une ligne, dans la langue de l'exposant. Rien si le lien de paiement ne le donne pas. « 2 places » reste en interne : la zone suffit. */
function decrireStand(d, t, locale) {
  if (!d.facade || !d.profondeur || !t.jours[d.jours]) return "";
  const nombre = (n) => new Intl.NumberFormat(locale).format(n);
  const valeurs = { facade: nombre(d.facade), profondeur: nombre(d.profondeur), jours: t.jours[d.jours] };
  return t.stand.replace(/\{(\w+)\}/g, (tout, nom) => valeurs[nom] ?? tout) + (d.emplacement && !/^\d/.test(d.emplacement) ? `, ${d.emplacement}` : d.zone ? `, zone ${d.zone}` : "");
}

/** `t` contient les textes de reglages/paiement.yml dans la langue de l'exposant. L'adresse de l'exposant peut manquer. */
export async function creerPdfPaiement(d, { t, compte, beneficiaire, essai, association }) {
  const locale = { fr: "fr-BE", en: "en-GB", nl: "nl-BE" }[d.langue];
  const stand = decrireStand(d, t, locale);
  const jour = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(d.paiement_demande_le ? new Date(`${d.paiement_demande_le}T12:00`) : new Date());
  const { PDFDocument, StandardFonts, rgb } = await chargerPdfLib();
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const lisible = lisiblePar(normal);
  const encre = rgb(0.1, 0.1, 0.11);
  const gris = rgb(0.33, 0.33, 0.35);
  const filet = (y) => page.drawLine({ start: { x: GAUCHE, y: 842 - y }, end: { x: DROITE, y: 842 - y }, thickness: 0.75, color: rgb(0.78, 0.78, 0.78) });
  const rouge = rgb(0.647, 0.122, 0.082);

  // y se compte depuis le haut de la page. Un texte trop long rétrécit pour tenir dans sa largeur.
  const ecrire = (texte, x, y, { corps = 11, font = normal, color = gris, largeur = DROITE - x, aDroite = false } = {}) => {
    const propre = lisible(texte);
    const large = font.widthOfTextAtSize(propre, corps);
    const size = Math.min(corps, (corps * largeur) / large || corps);
    page.drawText(propre, { x: aDroite ? x - Math.min(large, largeur) : x, y: 842 - y, size, font, color });
  };
  const fort = { font: gras, color: encre };

  const logo = await fetch("images/logo/logo-horizontal.png");
  if (!logo.ok) throw new Error(logo.status);
  page.drawImage(await pdf.embedPng(await logo.arrayBuffer()), { x: GAUCHE, y: 842 - 96, width: 138, height: 50 });
  if (essai) ecrire(t.essai, DROITE, 76, { corps: 11, font: gras, color: rouge, largeur: 300, aDroite: true });

  ecrire(t.titre, GAUCHE, 150, { corps: 22, ...fort });
  ecrire(`${t.demande} ${d.numero}, ${jour}`, GAUCHE, 172, { corps: 12 });

  const bloc = (titre, lignes, x) => {
    ecrire(titre, x, 212, { corps: 10 });
    lignes.filter(Boolean).forEach((l, i) => ecrire(l, x, 230 + i * 16, { largeur: 225, ...(i === 0 && fort) }));
  };
  const ligne = (...mots) => mots.filter(Boolean).join(" ");
  const exposant = [ligne(d.prenom, d.nom), ligne(d.rue, d.numero_maison), ligne(d.code_postal, d.localite), d.tva];
  if (exposant.some(Boolean)) bloc(t.pour, exposant, GAUCHE);
  bloc(t.de, association, 310);

  const montant = euros(d.montant, d.langue);
  filet(316);
  filet(384);
  ecrire(`Brocante de Temploux ${d.edition}`, GAUCHE, 344, { corps: 12, largeur: 330, ...fort });
  if (stand) ecrire(stand, GAUCHE, 364, { largeur: 330 });
  ecrire(montant, DROITE, 357, { corps: 20, largeur: 140, aDroite: true, ...fort });

  ecrire(t.comment, GAUCHE, 432, { corps: 15, ...fort });
  const qr = qrcode(0, "M");
  qrcode.stringToBytes = (texte) => [...new TextEncoder().encode(texte)];
  qr.addData(contenuQr({ compte, beneficiaire, montant: d.montant, numero: d.numero }), "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const point = 168 / n;
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) {
    if (qr.isDark(l, c)) page.drawRectangle({ x: GAUCHE + c * point, y: 842 - 458 - (l + 1) * point, width: point + 0.1, height: point + 0.1, color: rgb(0, 0, 0) });
  }
  ecrire(t.scanner, GAUCHE, 648, { corps: 10, largeur: 168 });
  [[t.montant, montant], [t.compte, compte], [t.beneficiaire, beneficiaire], [t.communication, communication(d.numero)]].forEach(([titre, valeur], i) => {
    ecrire(titre, 276, 470 + i * 46, { corps: 10 });
    ecrire(valeur, 276, 487 + i * 46, { corps: 14, ...fort });
  });

  ecrire(t.recopier, GAUCHE, 690, {});
  filet(760);
  ecrire(t.mention, GAUCHE, 780, { corps: 9 });
  pdf.setTitle(`${t.titre} ${d.numero}`);
  return new File([await pdf.save()], `${t.fichier}-${d.numero}.pdf`, { type: "application/pdf" });
}
