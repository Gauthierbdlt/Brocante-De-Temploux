// Crée la demande de paiement d'un stand, en PDF, avec son QR code. Les textes viennent de reglages/paiement.yml.
import qrcode from "./qrcode.js";
import { communication, contenuQr, euros } from "./paiement.js";
import { chargerPdfLib, lisiblePar } from "./pdf-outils.js";

const GAUCHE = 56;
const DROITE = 539; // une page A4 fait 595 points de large

/** `t` contient les textes dans la langue de l'exposant, `stand` décrit l'emplacement en une ligne. */
export async function creerPdfPaiement(d, { t, stand, jour, compte, beneficiaire, essai, association }) {
  const { PDFDocument, StandardFonts, rgb } = await chargerPdfLib();
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const lisible = lisiblePar(normal);
  const encre = rgb(0.169, 0.106, 0.2);
  const gris = rgb(0.318, 0.267, 0.353);
  const doux = rgb(0.957, 0.945, 0.973);
  const rouge = rgb(0.647, 0.122, 0.082);

  // y se compte depuis le haut de la page. Un texte trop long rétrécit pour tenir dans sa largeur.
  const ecrire = (texte, x, y, { corps = 11, font = normal, color = gris, largeur = DROITE - x, aDroite = false } = {}) => {
    const propre = lisible(texte);
    const large = font.widthOfTextAtSize(propre, corps);
    const size = Math.min(corps, (corps * largeur) / large || corps);
    page.drawText(propre, { x: aDroite ? x - Math.min(large, largeur) : x, y: 842 - y, size, font, color });
  };
  const fort = { font: gras, color: encre };

  const logo = await fetch("images/newsletter/logo.png");
  if (!logo.ok) throw new Error(logo.status);
  page.drawImage(await pdf.embedPng(await logo.arrayBuffer()), { x: GAUCHE, y: 842 - 92, width: 40, height: 40 });
  ecrire("Brocante", 106, 69, { corps: 15, ...fort });
  ecrire("de Temploux", 106, 86, { corps: 15, color: encre });
  if (essai) ecrire(t.essai, DROITE, 76, { corps: 11, font: gras, color: rouge, largeur: 300, aDroite: true });

  ecrire(t.titre, GAUCHE, 150, { corps: 26, ...fort });
  ecrire(`${t.demande} ${d.numero}, ${jour}`, GAUCHE, 172, { corps: 12 });

  const bloc = (titre, lignes, x) => {
    ecrire(titre, x, 212, { corps: 10 });
    lignes.filter(Boolean).forEach((l, i) => ecrire(l, x, 230 + i * 16, { largeur: 225, ...(i === 0 && fort) }));
  };
  bloc(t.pour, [`${d.prenom} ${d.nom}`, `${d.rue} ${d.numero_maison}`, `${d.code_postal} ${d.localite}`, d.tva], GAUCHE);
  bloc(t.de, association, 310);

  const cadre = (y, hauteur) => page.drawRectangle({ x: GAUCHE, y: 842 - y - hauteur, width: DROITE - GAUCHE, height: hauteur, color: doux });
  const montant = euros(d.montant, d.langue);
  cadre(316, 74);
  ecrire(`Brocante de Temploux ${d.edition}`, 72, 345, { corps: 12, largeur: 330, ...fort });
  ecrire(stand, 72, 365, { largeur: 330 });
  ecrire(montant, 523, 358, { corps: 20, largeur: 110, aDroite: true, ...fort });

  ecrire(t.comment, GAUCHE, 432, { corps: 15, ...fort });
  const qr = qrcode(0, "M");
  qrcode.stringToBytes = (texte) => [...new TextEncoder().encode(texte)];
  qr.addData(contenuQr({ compte, beneficiaire, montant: d.montant, numero: d.numero }), "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const point = 168 / n;
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) {
    if (qr.isDark(l, c)) page.drawRectangle({ x: 64 + c * point, y: 842 - 458 - (l + 1) * point, width: point + 0.1, height: point + 0.1, color: rgb(0, 0, 0) });
  }
  ecrire(t.scanner, 64, 648, { corps: 10, largeur: 168 });
  [[t.montant, montant], [t.compte, compte], [t.beneficiaire, beneficiaire], [t.communication, communication(d.numero)]].forEach(([titre, valeur], i) => {
    ecrire(titre, 276, 470 + i * 46, { corps: 10 });
    ecrire(valeur, 276, 487 + i * 46, { corps: 14, ...fort });
  });

  ecrire(t.recopier, GAUCHE, 690, {});
  page.drawLine({ start: { x: GAUCHE, y: 82 }, end: { x: DROITE, y: 82 }, thickness: 0.75, color: rgb(0.85, 0.82, 0.88) });
  ecrire(t.mention, GAUCHE, 780, { corps: 9 });
  pdf.setTitle(`${t.titre} ${d.numero}`);
  return new File([await pdf.save()], `${t.fichier}-${d.numero}.pdf`, { type: "application/pdf" });
}
