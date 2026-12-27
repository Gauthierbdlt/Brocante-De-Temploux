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

// Formulaires : préparent un e-mail dans la messagerie du visiteur.
$$(".formulaire").forEach((form) => {
  const estimation = $(".estimation", form);
  const calculer = () => {
    const prix = Number($("[data-prix]:checked", form)?.dataset.prix);
    const surface = Number(form.elements.surface.value);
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
  form.addEventListener("change", (e) => $(".erreur", e.target.closest("[data-champ]"))?.textContent && verifier(e.target));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const champs = $$("[data-champ] input, [data-champ] textarea", form);
    const fautes = champs.filter((c) => !verifier(c));
    if (fautes.length) return fautes[0].focus();
    const lignes = $$("[data-champ]", form).map((zone) => {
      const titre = $("legend, label", zone).firstChild.textContent.trim();
      const valeur = ($("input:checked", zone) || $("input:not([type=radio]), textarea", zone))?.value.trim();
      return valeur ? `${titre} : ${valeur}` : "";
    }).filter(Boolean);
    if (estimation && !estimation.hidden) lignes.push(`${$("span", estimation).textContent} : ${$("output", estimation).textContent}`);
    const corps = lignes.join("\n");
    const secours = $(".secours", form);
    secours.hidden = false;
    $("textarea", secours).value = corps;
    location.href = `mailto:${form.dataset.email}?subject=${encodeURIComponent(form.dataset.sujet)}&body=${encodeURIComponent(corps.replace(/\n/g, "\r\n"))}`;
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
