// Écrit un PDF d'une ou plusieurs pages A4, sans bibliothèque : du texte, des traits, des fonds de couleur et un logo en JPEG.
// Une bibliothèque complète demanderait trop de calcul au serveur. Les polices sont celles que tout lecteur de PDF connaît (Helvetica).
const LARGEURS = [
  [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
];
/** Les signes de Windows-1252 qui ne sont pas à leur place habituelle. */
const SIGNES = { "€": 128, "‚": 130, "„": 132, "…": 133, "Š": 138, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "–": 150, "—": 151, "š": 154, "œ": 156, "ž": 158, "Ÿ": 159 };
const code = (c) => { const n = c.charCodeAt(0); return SIGNES[c] ?? (c.length === 1 && ((n > 31 && n < 127) || (n > 160 && n < 256)) ? n : 0); };
/** Les lettres que la police ne connaît pas perdent leur accent, ou deviennent « ? ». */
const lisible = (t) => [...String(t ?? "").normalize("NFC").replace(/\s+/g, " ").trim().replace(/ł/g, "l").replace(/Ł/g, "L")]
  .map((c) => code(c) ? c : [...c.normalize("NFD")].filter((x) => code(x)).join("") || "?").join("");
const largeurDe = (t, corps, gras) => [...t].reduce((n, c) => n + (LARGEURS[gras ? 1 : 0][c.normalize("NFD").charCodeAt(0) - 32] ?? 600), 0) * corps / 1000;
const texteBrut = (t) => [...t].map((c) => { const n = code(c); return n === 40 || n === 41 || n === 92 ? `\\${c}` : String.fromCharCode(n); }).join("");
const couleur = (hexa) => hexa.match(/\w\w/g).map((n) => (parseInt(n, 16) / 255).toFixed(3)).join(" ");

const LARGE = 595, HAUT = 842;

/** « y » se compte depuis le haut de la page. « logo » : { jpeg (en base64), largeur, hauteur }. */
export function ouvrirPdf({ titre, langue, logo }) {
  const pages = [], liens = [];
  const ajouter = (t) => pages.at(-1).push(t);
  /** Coupe un texte en lignes qui tiennent dans « largeur ». Un mot trop long est coupé aussi. */
  function couper(texte, corps, largeur, gras) {
    const lignes = [""];
    for (let mot of lisible(texte).split(" ")) {
      const essai = lignes.at(-1) ? `${lignes.at(-1)} ${mot}` : mot;
      if (largeurDe(essai, corps, gras) <= largeur) { lignes[lignes.length - 1] = essai; continue; }
      if (lignes.at(-1)) lignes.push("");
      while (largeurDe(mot, corps, gras) > largeur) {
        let n = mot.length - 1;
        while (n > 1 && largeurDe(mot.slice(0, n), corps, gras) > largeur) n--;
        lignes[lignes.length - 1] = mot.slice(0, n); lignes.push(""); mot = mot.slice(n);
      }
      lignes[lignes.length - 1] = mot;
    }
    return lignes;
  }
  const outils = {
    page() { pages.push([]); liens.push([]); },
    /** Une zone à toucher qui ouvre une page web. */
    lien(x, y, l, h, url) { liens.at(-1).push(`<< /Type /Annot /Subtype /Link /Rect [${x} ${(HAUT - y - h).toFixed(2)} ${(x + l).toFixed(2)} ${(HAUT - y).toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI (${texteBrut(url)}) >> >>`); },
    largeur: largeurDe,
    fond(x, y, l, h, teinte) { ajouter(`${couleur(teinte)} rg ${x} ${HAUT - y - h} ${l} ${h} re f`); },
    trait(x, y, l, teinte = "#dcdedf") { ajouter(`${couleur(teinte)} RG 0.75 w ${x} ${HAUT - y} m ${x + l} ${HAUT - y} l S`); },
    logo(x, y, l) { const h = l * logo.hauteur / logo.largeur; ajouter(`q ${l} 0 0 ${h.toFixed(2)} ${x} ${(HAUT - y - h).toFixed(2)} cm /Logo Do Q`); },
    couper,
    /** Écrit le texte et donne le « y » de la ligne suivante. */
    ecrire(texte, x, y, { corps = 11, gras = false, teinte = "#51445a", largeur = LARGE - 56 - x, interligne = corps * 1.4 } = {}) {
      for (const ligne of couper(texte, corps, largeur, gras)) {
        ajouter(`BT /${gras ? "G" : "N"} ${corps} Tf ${couleur(teinte)} rg ${x} ${(HAUT - y).toFixed(2)} Td (${texteBrut(ligne)}) Tj ET`);
        y += interligne;
      }
      return y;
    },
    /** Le fichier terminé. */
    finir() {
      const objets = [], n = pages.length, flux = (entete, corps) => `<< ${entete} /Length ${corps.length} >>\nstream\n${corps}\nendstream`;
      const utf16 = (t) => `<FEFF${[...String(t)].flatMap((c) => c.split("")).map((c) => c.charCodeAt(0).toString(16).padStart(4, "0")).join("")}>`;
      objets.push(`<< /Type /Catalog /Pages 2 0 R /Lang (${langue}) /ViewerPreferences << /DisplayDocTitle true >> >>`);
      objets.push(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${7 + i * 2} 0 R`).join(" ")}] >>`);
      for (const police of ["Helvetica", "Helvetica-Bold"]) objets.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${police} /Encoding /WinAnsiEncoding >>`);
      objets.push(flux(`/Type /XObject /Subtype /Image /Width ${logo.largeur} /Height ${logo.hauteur} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, atob(logo.jpeg)));
      objets.push(`<< /Title ${utf16(titre)} >>`);
      pages.forEach((contenu, i) => {
        objets.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LARGE} ${HAUT}] /Resources << /Font << /N 3 0 R /G 4 0 R >> /XObject << /Logo 5 0 R >> >> /Contents ${8 + i * 2} 0 R${liens[i].length ? ` /Annots [${liens[i].join(" ")}]` : ""} >>`);
        objets.push(flux("", contenu.join("\n")));
      });
      let sortie = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
      const debuts = objets.map((o, i) => { const debut = sortie.length; sortie += `${i + 1} 0 obj\n${o}\nendobj\n`; return debut; });
      const table = sortie.length;
      sortie += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${debuts.map((d) => `${String(d).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${table}\n%%EOF\n`;
      return Uint8Array.from(sortie, (c) => c.charCodeAt(0));
    },
  };
  return outils;
}
