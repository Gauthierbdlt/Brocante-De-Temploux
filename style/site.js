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

// Demande de stand : les réponses, avec le nom court de chaque choix (« codes » dans reglages/formulaires.yml).
const lireDemande = (form) => {
  const demande = {
    edition: Number(form.dataset.annee),
    langue: document.documentElement.lang,
    ...Object.fromEntries([...new FormData(form)].map(([nom, valeur]) =>
      [nom, $(`[name="${nom}"]:checked`, form)?.dataset.code ?? valeur.trim()])),
  };
  if (demande.emplacements_souhaites) {
    demande.remarque = [demande.remarque, `Endroit souhaité : ${demande.emplacements_souhaites}`].filter(Boolean).join("\n");
  }
  return demande;
};

const nouvelleReference = () => [...crypto.getRandomValues(new Uint8Array(16))].map((o) => o.toString(16).padStart(2, "0")).join("");

// Enregistre la demande si un serveur est réglé, en insistant si Google tarde. En cas de panne, l'exposant envoie son PDF lui-même, sans numéro.
async function enregistrer(form, demande) {
  if (!form.dataset.serveur) return null;
  try {
    const { ouvrirServeur } = await import("./reservations-serveur.js");
    const serveur = ouvrirServeur(form.dataset.serveur);
    form.dataset.reference ||= nouvelleReference();
    const { numero } = await serveur.deposer({ ...demande, reference: form.dataset.reference });
    form.dataset.numero = numero;
    form.dataset.envoyee = JSON.stringify(demande);
    return { numero, envoyer: (fichier) => serveur.envoyerPdf(numero, form.dataset.reference, fichier).catch((e) => (console.error(e), false)) };
  } catch (erreur) {
    console.error(erreur);
    return null;
  }
}

// Devenir bénévole : les réponses vont dans la page du comité. En cas de panne, la page prépare un e-mail.
async function deposerBenevole(form) {
  const bouton = $("[type=submit]", form), enCours = $(".en-cours", form), fait = $(".depot-fait", form);
  const { moment, telephone, message, nom, email } = lireDemande(form);
  bouton.disabled = true;
  fait.hidden = $(".secours", form).hidden = true;
  enCours.hidden = false;
  enCours.scrollIntoView({ block: "center" });
  form.dataset.reference ||= nouvelleReference();
  let recu = false;
  try {
    const { ouvrirServeur } = await import("./reservations-serveur.js");
    await ouvrirServeur(form.dataset.serveur).inscrireBenevole({ reference: form.dataset.reference, nom, email, gsm: telephone, disponible: moment ?? "", souhait: message });
    recu = true;
    delete form.dataset.reference;
    form.reset();
  } catch (erreur) { console.error(erreur); }
  enCours.hidden = true;
  bouton.disabled = false;
  fait.hidden = !recu;
  if (recu) fait.scrollIntoView({ block: "center" });
  return recu;
}

// L'e-mail préparé : un objet qui se trie facilement et un texte aéré. Les mots viennent de reglages/formulaires.yml.
function composerMail(form, numero = "") {
  const m = JSON.parse(form.dataset.mail);
  const valeur = (nom) => form.elements[nom].value.trim();
  const objet = m.objet.replace(/\{(\w+)\}/g, (_, nom) => valeur(nom)).replace(/^[\s,]+|[\s,]+$/g, "");
  const remplis = m.champs.filter((c) => valeur(c.nom));
  const courts = remplis.filter((c) => !c.long).map((c) => `- ${c.titre}${m.deuxPoints} ${valeur(c.nom)}`);
  const longs = remplis.filter((c) => c.long).map((c) => `${c.titre}${m.deuxPoints}\n${valeur(c.nom)}`);
  const signature = [form.elements.prenom && valeur("prenom"), valeur("nom")].filter(Boolean).join(" ");
  return {
    sujet: `[${m.etiquette}] ${numero && `${numero} `}${objet}${m.langue}`,
    corps: [m.bonjour, m.debut, courts.join("\n"), ...longs, `${m.fin}\n${signature}`].filter(Boolean).join("\n\n"),
  };
}
const lienMail = (form, { sujet, corps }) =>
  `mailto:${form.dataset.email}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps.replace(/\r?\n/g, "\r\n"))}`;

async function preparerPdf(form) {
  const bouton = $("[type=submit]", form);
  const pret = $(".pdf-pret", form);
  const echec = $(".pdf-echec", form);
  const enCours = $(".en-cours", form);
  bouton.disabled = true;
  pret.hidden = echec.hidden = true;
  enCours.hidden = false;
  enCours.scrollIntoView({ block: "center" }); // au-dessus de la barre du téléphone
  try {
    const demande = lireDemande(form);
    const { remplirPdf } = await import("./pdf-stand.js");
    const depot = await enregistrer(form, demande);
    const fichier = await remplirPdf({ ...demande, numero: depot?.numero }, JSON.parse(form.dataset.pdf));
    const envoye = Boolean(depot && await depot.envoyer(fichier));
    const lien = $(".telecharger", pret);
    if (lien.href) URL.revokeObjectURL(lien.href);
    lien.href = URL.createObjectURL(fichier);
    lien.download = fichier.name;
    const mail = composerMail(form, depot?.numero);
    $(".ecrire", pret).href = lienMail(form, mail);
    const partager = $(".partager", pret);
    partager.hidden = !navigator.canShare?.({ files: [fichier] });
    partager.onclick = () => navigator.share({ files: [fichier], title: mail.sujet }).catch(() => {});
    $(".numero-demande", pret).hidden = !depot;
    $(".numero-demande strong", pret).textContent = depot?.numero ?? "";
    $(".titre-pdf", pret).hidden = $(".etape-mail", pret).hidden = envoye;
    $(".titre-envoye", pret).hidden = !envoye;
    enCours.hidden = true;
    pret.hidden = false;
    pret.focus();
  } catch (erreur) {
    console.error(erreur);
    enCours.hidden = true;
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
  const deja = $(".deja-envoyee", form);
  if (form.dataset.pdf) form.addEventListener("input", () => {
    $(".pdf-pret", form).hidden = true;
    if (deja) deja.hidden = true;
  });

  // Une demande est déjà partie de cette page : on n'écrase rien sans le demander.
  const relancer = (nouvelle) => {
    deja.hidden = true;
    if (nouvelle) for (const nom of ["reference", "numero", "envoyee"]) delete form.dataset[nom];
    preparerPdf(form);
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
    if (form.dataset.numero && form.dataset.envoyee !== JSON.stringify(lireDemande(form))) {
      $("strong", deja).textContent = form.dataset.numero;
      deja.hidden = false;
      return deja.focus();
    }
    if (form.dataset.pdf) return preparerPdf(form);
    if (form.dataset.depot && await deposerBenevole(form)) return;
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

// Annonce et agenda : ce qui est passé disparaît, même si le site n'a pas été republié.
const ceJour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date());
$$("[data-jusqu]").forEach((e) => { e.hidden = e.dataset.jusqu < ceJour; });
$$(".agenda").forEach((a) => { a.hidden = !$("li:not([hidden])", a); });
