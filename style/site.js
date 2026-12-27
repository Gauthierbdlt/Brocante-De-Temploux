// Menu, photos en grand, formulaires et recherche. Le site reste lisible sans ce fichier.
const $ = (s, ou = document) => ou.querySelector(s);
const $$ = (s, ou = document) => [...ou.querySelectorAll(s)];

// Menus déroulants : un clic ailleurs ou la touche Échap les ferme.
const fermerMenus = (sauf) => $$(".navigation details[open]").forEach((d) => d !== sauf && (d.open = false));
document.addEventListener("click", (e) => fermerMenus(e.target.closest(".navigation details")));
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const ouvert = $(".navigation details[open]");
  if (ouvert) { ouvert.open = false; $("summary", ouvert).focus(); }
});

// Fenêtres (menu du téléphone, photo en grand)
$$("[data-ouvre]").forEach((b) => b.addEventListener("click", () => document.getElementById(b.dataset.ouvre).showModal()));
$$("dialog").forEach((d) => d.addEventListener("click", (e) => (e.target === d || e.target.closest("[data-ferme]")) && d.close()));

// Manuels : impression ou enregistrement en PDF
$$("[data-imprimer]").forEach((b) => { b.hidden = false; b.addEventListener("click", () => print()); });

// Photos en grand
const vues = $$("[data-photo]");
const visionneuse = $("#visionneuse");
if (vues.length && visionneuse) {
  let actuelle = 0;
  const montrer = (i) => {
    actuelle = (i + vues.length) % vues.length;
    const texte = $("img", vues[actuelle]).alt;
    const image = $("img", visionneuse);
    image.src = vues[actuelle].href;
    image.alt = texte;
    $("figcaption", visionneuse).textContent = texte;
  };
  vues.forEach((a, i) => a.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    montrer(i);
    visionneuse.showModal();
  }));
  $(".prec", visionneuse).addEventListener("click", () => montrer(actuelle - 1));
  $(".suiv", visionneuse).addEventListener("click", () => montrer(actuelle + 1));
  visionneuse.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") montrer(actuelle - 1);
    if (e.key === "ArrowRight") montrer(actuelle + 1);
  });
}

// Demande de stand : écrit les réponses dans le PDF officiel, sur l'appareil du visiteur.
// Les positions viennent de reglages/formulaire_pdf.yml.
async function remplirPdf(form) {
  const reglage = JSON.parse(form.dataset.pdf);
  if (!window.PDFLib) await new Promise((ok, non) => {
    document.head.append(Object.assign(document.createElement("script"), { src: "style/pdf-lib.min.js", onload: ok, onerror: non }));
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

  const valeur = (nom) => form.elements[nom].value;
  for (const nom of ["nom", "prenom", "rue", "numero", "code_postal", "localite", "telephone", "gsm", "tva", "email", "facade", "profondeur", "laissez_passer"]) ecrire(nom, valeur(nom));
  ecrire("annee", form.dataset.annee);
  if ($("[name=jours]:checked", form).dataset.case === "deux_jours") ecrire("circuits", valeur("circuits"));
  valeur("collections").split(/[,;]/).map((c) => c.trim()).filter(Boolean).slice(0, 3).forEach((c, i) => ecrire(`collection_${i + 1}`, c));

  // Remarques : trois lignes, la dernière rétrécit s'il reste du texte.
  const lignes = ["", "", ""];
  let n = 0;
  for (const mot of lisible(valeur("remarque")).split(" ")) {
    const essai = `${lignes[n]} ${mot}`.trim();
    if (n < 2 && police.widthOfTextAtSize(essai, 8.5) > reglage.textes.remarque_1[2]) lignes[++n] = mot;
    else lignes[n] = essai;
  }
  lignes.forEach((l, i) => ecrire(`remarque_${i + 1}`, l, 8.5));

  for (const choix of $$("[data-case]:checked", form)) {
    const [x, y] = reglage.cases[choix.dataset.case];
    const trait = (a, b) => page.drawLine({ start: { x: x - 4, y: haut - y + a }, end: { x: x + 4, y: haut - y + b }, thickness: 1.8, color });
    trait(4, -4);
    trait(-4, 4);
  }
  const nom = lisible(valeur("nom")).normalize("NFD").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return new File([await pdf.save()], `reservation-temploux-${form.dataset.annee}-${nom}.pdf`, { type: "application/pdf" });
}

// L'e-mail préparé : un objet qui se trie facilement et un texte aéré. Les mots viennent de reglages/formulaires.yml.
function composerMail(form) {
  const m = JSON.parse(form.dataset.mail);
  const valeur = (nom) => form.elements[nom].value.trim();
  const objet = m.objet.replace(/\{(\w+)\}/g, (_, nom) => valeur(nom)).replace(/^[\s,]+|[\s,]+$/g, "");
  const remplis = m.champs.filter((c) => valeur(c.nom));
  const courts = remplis.filter((c) => !c.long).map((c) => `- ${c.titre}${m.deuxPoints} ${valeur(c.nom)}`);
  const longs = remplis.filter((c) => c.long).map((c) => `${c.titre}${m.deuxPoints}\n${valeur(c.nom)}`);
  const signature = [form.elements.prenom && valeur("prenom"), valeur("nom")].filter(Boolean).join(" ");
  return {
    sujet: `[${m.etiquette}] ${objet}${m.langue}`,
    corps: [m.bonjour, m.debut, courts.join("\n"), ...longs, `${m.fin}\n${signature}`].filter(Boolean).join("\n\n"),
  };
}
const lienMail = (form, { sujet, corps }) =>
  `mailto:${form.dataset.email}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps.replace(/\r?\n/g, "\r\n"))}`;

async function preparerPdf(form) {
  const bouton = $("[type=submit]", form);
  const pret = $(".pdf-pret", form);
  const echec = $(".pdf-echec", form);
  bouton.disabled = true;
  pret.hidden = echec.hidden = true;
  try {
    const fichier = await remplirPdf(form);
    const lien = $(".telecharger", pret);
    if (lien.href) URL.revokeObjectURL(lien.href);
    lien.href = URL.createObjectURL(fichier);
    lien.download = fichier.name;
    const mail = composerMail(form);
    $(".ecrire", pret).href = lienMail(form, mail);
    const partager = $(".partager", pret);
    partager.hidden = !navigator.canShare?.({ files: [fichier] });
    partager.onclick = () => navigator.share({ files: [fichier], title: mail.sujet }).catch(() => {});
    pret.hidden = false;
    pret.focus();
  } catch (erreur) {
    console.error(erreur);
    echec.hidden = false;
  }
  bouton.disabled = false;
}

// Formulaires : préparent un e-mail dans la messagerie du visiteur.
$$(".formulaire").forEach((form) => {
  const estimation = $(".estimation", form);
  const calculer = () => {
    const prix = Number($("[data-prix]:checked", form)?.dataset.prix);
    const surface = Number(form.elements.facade.value) * Number(form.elements.profondeur.value);
    estimation.hidden = !(prix > 0 && surface > 0);
    $("output", estimation).textContent = new Intl.NumberFormat(document.documentElement.lang, { style: "currency", currency: "EUR" }).format(prix * surface || 0);
  };
  if (estimation) form.addEventListener("input", calculer);

  const verifier = (champ) => {
    const zone = champ.closest("[data-champ]");
    const correct = champ.checkValidity();
    $(".erreur", zone).textContent = correct ? "" : champ.validity.typeMismatch ? form.dataset.erreurEmail : form.dataset.erreur;
    if (champ.type !== "radio") champ.setAttribute("aria-invalid", String(!correct));
    return correct;
  };
  // « input » et non « change » : l'erreur s'efface pendant la frappe, sans déplacer la page au clic suivant.
  form.addEventListener("input", (e) => $(".erreur", e.target.closest("[data-champ]"))?.textContent && verifier(e.target));

  // Une réponse modifiée : le PDF déjà préparé n'est plus à jour.
  if (form.dataset.pdf) form.addEventListener("input", () => ($(".pdf-pret", form).hidden = true));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const champs = $$("[data-champ] input, [data-champ] textarea", form);
    const fautes = champs.filter((c) => !verifier(c));
    if (fautes.length) return fautes[0].focus();
    if (form.dataset.pdf) return preparerPdf(form);
    const mail = composerMail(form);
    const secours = $(".secours", form);
    secours.hidden = false;
    $(".objet", secours).textContent = mail.sujet;
    $("textarea", secours).value = mail.corps;
    location.href = lienMail(form, mail);
  });
});

// Recherche : tous les mots doivent se trouver dans la page, sans tenir compte des accents.
const recherche = $(".recherche");
if (recherche) {
  const simple = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'");
  const lignes = $$("li", recherche).map((li) => [li, simple(li.dataset.texte)]);
  const vide = $(".vide", recherche);
  vide.textContent = recherche.dataset.vide;
  $("input", recherche).addEventListener("input", (e) => {
    const mots = simple(e.target.value).split(/\s+/).filter(Boolean);
    let trouves = 0;
    for (const [li, texte] of lignes) {
      li.hidden = !mots.every((m) => texte.includes(m));
      if (!li.hidden) trouves++;
    }
    vide.hidden = trouves > 0;
  });
}

// Plan interactif : filtres, fiche d'une zone ou d'un lieu, agrandissement, position du visiteur.
const plan = $("#plan-interactif");
if (plan) {
  const vue = $(".plan-vue", plan);
  const svg = $("svg", vue);
  const fiche = $(".plan-fiche", plan);
  const outils = [$(".filtres", plan), $(".plan-outils", plan), $(".situer", plan)];
  outils.forEach((o) => (o.hidden = false));

  // Agrandir en gardant le même point au centre.
  let taille = 1;
  const agrandir = (facteur, cx = 0.5, cy = 0.5) => {
    const x = (vue.scrollLeft + vue.clientWidth * cx) / svg.clientWidth;
    const y = (vue.scrollTop + vue.clientHeight * cy) / svg.clientHeight;
    taille = Math.min(6, Math.max(1, taille * facteur));
    svg.style.width = `${taille * 100}%`;
    vue.scrollTo({ left: x * svg.clientWidth - vue.clientWidth * cx, top: y * svg.clientHeight - vue.clientHeight * cy, behavior: "instant" });
  };
  const centrer = (x, y) => {
    const [x0, y0, l, h] = JSON.parse(plan.dataset.cadre);
    vue.scrollTo({ left: ((x - x0) / l) * svg.clientWidth - vue.clientWidth / 2, top: ((y - y0) / h) * svg.clientHeight - vue.clientHeight / 2 });
  };
  $$("[data-zoom]", plan).forEach((b) => b.addEventListener("click", () => agrandir(Number(b.dataset.zoom))));
  if (vue.clientWidth < 700) { agrandir(2.4); centrer(75, 0); }

  $(".filtres", plan).addEventListener("change", (e) =>
    $$(`[data-genre="${e.target.value}"]`, svg).forEach((g) => (g.style.display = e.target.checked ? "" : "none")));

  const montrerFiche = (contenu) => { $("div", fiche).replaceChildren(...contenu); fiche.hidden = false; };
  const fermerFiche = () => { fiche.hidden = true; $$(".choisi", svg).forEach((e) => e.classList.remove("choisi")); };
  const choisir = (id) => {
    const source = document.getElementById(id);
    const repere = $(`a[href="#${id}"]`, svg);
    if (!source || !repere) return false;
    fermerFiche();
    repere.classList.add("choisi");
    $(`[data-pour="${id}"]`, svg)?.classList.add("choisi");
    montrerFiche([...source.cloneNode(true).childNodes]);
    return repere;
  };
  svg.addEventListener("click", (e) => {
    const cible = e.target.closest("a")?.getAttribute("href").slice(1) || e.target.dataset.pour;
    if (cible && choisir(cible)) e.preventDefault();
  });
  $("button", fiche).addEventListener("click", fermerFiche);

  // Une adresse comme plan.html#zone-C ouvre directement la zone C.
  const depart = location.hash.slice(1);
  if (depart && choisir(depart)) requestAnimationFrame(() => plan.scrollIntoView());

  $(".situer", plan).addEventListener("click", () => {
    const dire = (texte) => montrerFiche([Object.assign(document.createElement("p"), { textContent: texte })]);
    if (!navigator.geolocation) return dire(plan.dataset.refus);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const [latitude, longitude, mx, my] = JSON.parse(plan.dataset.origine);
      const [x0, y0, l, h] = JSON.parse(plan.dataset.cadre);
      const x = (coords.longitude - longitude) * mx;
      const y = (latitude - coords.latitude) * my;
      const moi = $(".moi", svg);
      const dedans = x > x0 && x < x0 + l && y > y0 && y < y0 + h;
      moi.toggleAttribute("hidden", !dedans);
      if (!dedans) return dire(`${plan.dataset.loin} ${new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 }).format(Math.hypot(x, y) / 1000)} km.`);
      moi.setAttribute("transform", `translate(${Math.round(x)} ${Math.round(y)})`);
      if (taille < 2.4) agrandir(2.4 / taille);
      centrer(x, y);
    }, () => dire(plan.dataset.refus), { enableHighAccuracy: true, timeout: 15000 });
  });
}
