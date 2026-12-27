// Ce que partagent les deux PDF du site : la demande de stand et la demande de paiement.
export async function chargerPdfLib() {
  if (!window.PDFLib) await new Promise((ok, non) => {
    document.head.append(Object.assign(document.createElement("script"), { src: new URL("pdf-lib.min.js", import.meta.url), onload: ok, onerror: non }));
  });
  return window.PDFLib;
}

/** Ces polices ne connaissent que les lettres d'Europe de l'Ouest : « ł » devient « l », le reste « ? ». */
export function lisiblePar(police) {
  const connues = new Set(police.getCharacterSet());
  return (t) => [...String(t).replace(/\s+/g, " ").trim().replace(/ł/g, "l").replace(/Ł/g, "L")].map((c) =>
    connues.has(c.codePointAt(0)) ? c : [...c.normalize("NFD")].filter((x) => connues.has(x.codePointAt(0))).join("") || "?").join("");
}
