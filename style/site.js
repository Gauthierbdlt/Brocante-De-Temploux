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

// Guides : impression ou enregistrement en PDF
$$("[data-imprimer]").forEach((b) => { b.hidden = false; b.addEventListener("click", () => print()); });

// Listes des guides : les coches sont gardées dans ce téléphone ou cet ordinateur, par le texte de la ligne.
$$("[data-cocher]").forEach((liste) => {
  const cle = `cocher-${liste.dataset.cocher}`, nom = (c) => c.nextElementSibling.textContent;
  const cases = $$("input", liste);
  try { const faites = JSON.parse(localStorage.getItem(cle)) || []; cases.forEach((c) => { c.checked = faites.includes(nom(c)); }); } catch { /* mémoire refusée */ }
  liste.addEventListener("change", () => { try { localStorage.setItem(cle, JSON.stringify(cases.filter((c) => c.checked).map(nom))); } catch { /* mémoire refusée */ } });
});

// Programme et galerie : un bouton ne montre qu'un genre à la fois.
$$("[data-filtre]").forEach((zone) => {
  const boutons = $(".filtres", zone);
  boutons.hidden = false;
  const montrer = () => {
    const genre = $("input:checked", boutons).value;
    $$("[data-genre]", zone).forEach((e) => { e.hidden = Boolean(genre) && e.dataset.genre !== genre; });
  };
  boutons.addEventListener("change", montrer);
  montrer(); // le navigateur garde parfois le choix après un retour en arrière
});

// Photos en grand
const toutesVues = $$("[data-photo]");
let vues = toutesVues;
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
  toutesVues.forEach((a) => a.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    vues = toutesVues.filter((v) => !v.hidden); // seulement les photos du genre choisi
    montrer(vues.indexOf(a));
    visionneuse.showModal();
  }));
  $(".prec", visionneuse).addEventListener("click", () => montrer(actuelle - 1));
  $(".suiv", visionneuse).addEventListener("click", () => montrer(actuelle + 1));
  visionneuse.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") montrer(actuelle - 1);
    if (e.key === "ArrowRight") montrer(actuelle + 1);
  });
}

// Les réponses d'un formulaire, avec le nom court de chaque choix (« codes » dans reglages/formulaires.yml).
// Un champ caché par une autre réponse est désactivé : il ne compte pas.
const lireReponses = (form) => Object.fromEntries([...new FormData(form)].map(([nom, valeur]) =>
  [nom, $(`[name="${nom}"]:checked`, form)?.dataset.code ?? valeur.trim()]));
const nouvelleReference = () => [...crypto.getRandomValues(new Uint8Array(16))].map((o) => o.toString(16).padStart(2, "0")).join("");

// Ce que le serveur attend pour chaque formulaire.
const DEPOTS = {
  demande: (r, form) => ["deposer", {
    circuit: "", longueur: "", profondeur: "", places_precedentes: "", ...r, edition: Number(form.dataset.annee), langue: document.documentElement.lang,
    ...Object.fromEntries(["present", "meme_place", "changer_taille", "engagement"].map((nom) => [nom, r[nom] === "oui"])),
  }],
  benevole: ({ nom, email, telephone, moment, message }) => ["inscrireBenevole", { nom, email, gsm: telephone, disponible: moment ?? "", souhait: message }],
};
// Envoie les réponses au comité. En cas de panne, répond « false » et la page prépare un e-mail.
async function deposer(form) {
  const bouton = $("[type=submit]", form), enCours = $(".en-cours", form), fait = $(".depot-fait", form);
  const reponses = lireReponses(form), [action, corps] = DEPOTS[form.dataset.depot](reponses, form);
  bouton.disabled = true;
  fait.hidden = $(".secours", form).hidden = true;
  enCours.hidden = false;
  enCours.scrollIntoView({ block: "center" }); // au-dessus de la barre du téléphone
  form.dataset.reference ||= nouvelleReference();
  let recu = false;
  try {
    const { ouvrirServeur } = await import("./reservations-serveur.js");
    const { numero } = await ouvrirServeur(form.dataset.serveur)[action]({ ...corps, reference: form.dataset.reference });
    recu = true;
    if (numero) {
      // La demande peut encore être corrigée depuis cette page : les réponses restent.
      form.dataset.numero = $(".numero-demande strong", form).textContent = numero;
      form.dataset.envoyee = JSON.stringify(reponses);
    } else { delete form.dataset.reference; form.reset(); }
  } catch (erreur) { console.error(erreur); }
  enCours.hidden = true;
  bouton.disabled = false;
  fait.hidden = !recu;
  if (recu) { fait.focus({ preventScroll: true }); fait.scrollIntoView({ block: "center" }); }
  return recu;
}

// L'e-mail préparé : un objet qui se trie facilement et un texte aéré. Les mots viennent de reglages/formulaires.yml.
function composerMail(form) {
  const m = JSON.parse(form.dataset.mail);
  const reponses = new FormData(form), valeur = (nom) => (reponses.get(nom) ?? "").trim();
  const objet = m.objet.replace(/\{(\w+)\}/g, (_, nom) => valeur(nom)).replace(/^[\s,]+|[\s,]+$/g, "");
  const remplis = m.champs.filter((c) => valeur(c.nom));
  const courts = remplis.filter((c) => !c.long).map((c) => `- ${c.titre}${m.deuxPoints} ${valeur(c.nom)}`);
  const longs = remplis.filter((c) => c.long).map((c) => `${c.titre}${m.deuxPoints}\n${valeur(c.nom)}`);
  const signature = [valeur("prenom"), valeur("nom")].filter(Boolean).join(" ");
  return {
    sujet: `[${m.etiquette}] ${objet}${m.langue}`,
    corps: [m.bonjour, m.debut, courts.join("\n"), ...longs, `${m.fin}\n${signature}`].filter(Boolean).join("\n\n"),
  };
}
const lienMail = (form, { sujet, corps }) =>
  `mailto:${form.dataset.email}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps.replace(/\r?\n/g, "\r\n"))}`;

// Formulaires : envoient les réponses au comité, ou préparent un e-mail dans la messagerie du visiteur.
function preparerMail(form) {
  const mail = composerMail(form), secours = $(".secours", form);
  secours.hidden = false;
  $(".objet", secours).textContent = mail.sujet;
  $("textarea", secours).value = mail.corps;
  $(".ecrire", secours).href = lienMail(form, mail);
  return mail;
}
$$(".formulaire").forEach((form) => {
  const estimation = $(".estimation", form);
  const calculer = () => {
    const prix = Number($("[data-prix]:checked", form)?.dataset.prix);
    const { longueur, profondeur } = form.elements;
    const surface = longueur.matches(":disabled") ? 0 : Number(longueur.value) * Number(profondeur.value);
    estimation.hidden = !(prix > 0 && surface > 0);
    $("output", estimation).textContent = new Intl.NumberFormat(document.documentElement.lang, { style: "currency", currency: "EUR" }).format(prix * surface || 0);
  };
  if (estimation) form.addEventListener("input", calculer);

  const verifier = (champ) => {
    const zone = champ.closest("[data-champ]");
    const correct = champ.checkValidity();
    $(".erreur", zone).textContent = correct ? "" : champ.validity.typeMismatch ? form.dataset.erreurEmail : champ.validity.patternMismatch ? form.dataset.erreurTel : form.dataset.erreur;
    if (champ.type !== "radio") champ.setAttribute("aria-invalid", String(!correct));
    return correct;
  };
  // « input » et non « change » : l'erreur s'efface pendant la frappe, sans déplacer la page au clic suivant.
  form.addEventListener("input", (e) => $(".erreur", e.target.closest("[data-champ]"))?.textContent && verifier(e.target));

  // Les questions qui dépendent d'une autre réponse, dans l'ordre : cacher la première cache aussi les suivantes.
  const conditions = $$("[data-si]", form).map((zone) => [zone, zone.dataset.si.split("|").map((c) => c.trim().split("="))]);
  const montrerQuestions = () => {
    for (const [zone, possibles] of conditions) {
      zone.hidden = !possibles.some(([nom, code]) => $(`[name="${nom}"]:checked:enabled`, form)?.dataset.code === code);
      for (const c of $$("input, textarea", zone)) c.disabled = zone.hidden;
    }
  };
  montrerQuestions();
  // Avant le calcul du prix, qui ne compte pas les questions cachées.
  form.addEventListener("input", montrerQuestions, true);
  form.addEventListener("reset", () => setTimeout(montrerQuestions));

  // Une réponse modifiée : ce qui est affiché n'est plus à jour.
  const deja = $(".deja-envoyee", form);
  form.addEventListener("input", () => { for (const e of $$(".depot-fait, .deja-envoyee", form)) e.hidden = true; });
  const envoyer = async () => {
    if (form.dataset.depot && await deposer(form)) return;
    const mail = preparerMail(form);
    if (!deja) location.href = lienMail(form, mail);
    else $(".secours", form).scrollIntoView({ block: "center" });
  };

  // Une demande est déjà partie de cette page : on n'écrase rien sans le demander.
  const relancer = (nouvelle) => {
    deja.hidden = true;
    if (nouvelle) for (const nom of ["reference", "numero", "envoyee"]) delete form.dataset[nom];
    envoyer();
  };
  if (deja) {
    $(".nouvelle", deja).addEventListener("click", () => relancer(true));
    $(".corriger", deja).addEventListener("click", () => relancer(false));
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const champs = $$("[data-champ] input, [data-champ] textarea", form);
    const fautes = champs.filter((c) => !verifier(c));
    if (fautes.length) return fautes[0].focus();
    if (form.dataset.numero) {
      if (form.dataset.envoyee === JSON.stringify(lireReponses(form))) { const fait = $(".depot-fait", form); fait.hidden = false; return fait.scrollIntoView({ block: "center" }); }
      $("strong", deja).textContent = form.dataset.numero;
      deja.hidden = false;
      return deja.focus();
    }
    await envoyer();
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

// Annonce et agenda : ce qui est passé disparaît, même si le site n'a pas été republié.
const ceJour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
$$("[data-jusqu]").forEach((e) => { e.hidden = e.dataset.jusqu < ceJour; });
$$(".agenda").forEach((a) => { a.hidden = !$("li:not([hidden])", a); });
