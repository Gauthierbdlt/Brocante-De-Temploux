// Écrit une demande de stand dans le PDF officiel. Sert au formulaire et à la page du comité.
// Les positions viennent de reglages/formulaire_pdf.yml.
export async function remplirPdf(demande, reglage) {
  if (!window.PDFLib) await new Promise((ok, non) => {
    document.head.append(Object.assign(document.createElement("script"), { src: new URL("pdf-lib.min.js", import.meta.url), onload: ok, onerror: non }));
  });
  const reponse = await fetch(`documents/${reglage.fichier}`);
  if (!reponse.ok) throw new Error(reponse.status);
  const pdf = await PDFLib.PDFDocument.load(await reponse.arrayBuffer());
  const page = pdf.getPage(0);
  const haut = page.getHeight();
  const police = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const color = PDFLib.rgb(0.08, 0.16, 0.5);

  // Cette police ne connaît que les lettres d'Europe de l'Ouest : « ł » devient « l », le reste « ? ».
  const connues = new Set(police.getCharacterSet());
  const lisible = (t) => [...t.replace(/\s+/g, " ").trim().replace(/ł/g, "l").replace(/Ł/g, "L")].map((c) =>
    connues.has(c.codePointAt(0)) ? c : [...c.normalize("NFD")].filter((x) => connues.has(x.codePointAt(0))).join("") || "?").join("");
  const ecrire = (nom, texte, corps = 10) => {
    const [x, y, largeur] = reglage.textes[nom];
    const t = lisible(texte);
    if (!t) return;
    const size = Math.min(corps, (corps * largeur) / police.widthOfTextAtSize(t, corps));
    page.drawText(t, { x, y: haut - y, size, font: police, color });
  };

  const valeur = (nom) => String(demande[nom] ?? "");
  for (const nom of ["nom", "prenom", "rue", "numero_maison", "code_postal", "localite", "telephone", "gsm", "tva", "email", "facade", "profondeur", "laissez_passer"]) ecrire(nom, valeur(nom));
  ecrire("annee", valeur("edition"));
  ecrire("numero_demande", valeur("numero"), 12);
  if (demande.jours === "deux_jours") ecrire("circuits", valeur("circuits"));
  valeur("collections").split(/[,;]/).map((c) => c.trim()).filter(Boolean).slice(0, 3).forEach((c, i) => ecrire(`collection_${i + 1}`, c));

  // Remarques : trois lignes, la dernière rétrécit s'il reste du texte.
  const lignes = ["", "", ""];
  let n = 0;
  for (const mot of lisible(`${reglage.mentions[demande.situation] ?? ""} ${valeur("remarque")}`).split(" ")) {
    const essai = `${lignes[n]} ${mot}`.trim();
    if (n < 2 && police.widthOfTextAtSize(essai, 8.5) > reglage.textes.remarque_1[2]) lignes[++n] = mot;
    else lignes[n] = essai;
  }
  lignes.forEach((l, i) => ecrire(`remarque_${i + 1}`, l, 8.5));

  for (const code of [demande.situation, demande.genre, demande.jours]) {
    if (!reglage.cases[code]) continue;
    const [x, y] = reglage.cases[code];
    const trait = (a, b) => page.drawLine({ start: { x: x - 4, y: haut - y + a }, end: { x: x + 4, y: haut - y + b }, thickness: 1.8, color });
    trait(4, -4);
    trait(-4, 4);
  }
  const nom = lisible(valeur("nom")).normalize("NFD").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return new File([await pdf.save()], `reservation-temploux-${demande.numero || demande.edition}-${nom}.pdf`, { type: "application/pdf" });
}
