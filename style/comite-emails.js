// Page comite.html : les textes et les photos des e-mails, avec le résultat à côté. Ils sont gardés dans le tableau
// « Modèles d'e-mails » de Baserow et servent dès le prochain envoi : il n'y a rien à changer dans les workflows.
import { bouton, el, fenetre } from "./comite-outils.js";
import { ouvrirCourrier } from "./courrier.js";
import { AU_COMITE, AVEC_DONNEES, ENVOIS, exemple, lignesModeles, MODELES, PHOTOS } from "./modeles-courrier.js";

const LANGUES = { fr: "Français", en: "Anglais", nl: "Néerlandais" };
const PHOTO_LARGEUR = 1200; // deux fois la largeur de l'e-mail, pour les écrans fins
const DEPART = Object.fromEntries(lignesModeles().map(({ cle, quand, ...valeurs }) => [cle, valeurs]));
const CHAMPS = Object.keys(DEPART.paiement);

/** Réduit une photo de téléphone : un e-mail trop lourd n'arrive pas toujours. */
async function reduire(fichier) {
  const image = await createImageBitmap(fichier).catch(() => { throw Object.assign(new Error("Cette photo ne s'ouvre pas. Choisissez un fichier JPG ou PNG"), { code: 400 }); });
  const echelle = Math.min(1, PHOTO_LARGEUR / image.width), toile = el("canvas", { width: Math.round(image.width * echelle), height: Math.round(image.height * echelle) });
  const dessin = toile.getContext("2d");
  dessin.fillStyle = "#fff"; dessin.fillRect(0, 0, toile.width, toile.height);
  dessin.drawImage(image, 0, 0, toile.width, toile.height);
  return await new Promise((ok) => toile.toBlob(ok, "image/jpeg", 0.82));
}

export function ouvrirEmails(c, page) {
  const { composer } = ouvrirCourrier(c.reglages);
  let genre = "demande_recue", langue = "fr", montre = "";
  const brouillons = {}; // ce qui n'est pas encore enregistré, e-mail par e-mail

  /** Le texte en vigueur : celui de Baserow, ou celui du site là où il est vide. */
  function actuel(g) {
    const ligne = c.donnees.modeles.find((m) => m.cle === g) ?? {}, titre = ligne.titre_fr?.trim();
    return Object.fromEntries(CHAMPS.map((ch) => [ch, ch === "photo" ? (titre ? ligne.photo ?? "" : DEPART[g].photo) : ligne[ch]?.trim() ? ligne[ch] : DEPART[g][ch]]));
  }
  const valeurs = () => brouillons[genre] ?? actuel(genre);
  const changer = (quoi) => { brouillons[genre] = { ...valeurs(), ...quoi }; marquer(); apercevoir(); };

  const onglets = el("div", { className: "comite-onglets", role: "group", "aria-label": "Choisir un e-mail" }), langues = el("div");
  const titre = el("input", { id: "m-titre", maxLength: 150 }), objet = el("input", { id: "m-objet", maxLength: 200 }), texte = el("textarea", { id: "m-texte", rows: 14, maxLength: 6000 });
  for (const [champ, e] of [["titre", titre], ["objet", objet], ["texte", texte]]) e.addEventListener("input", () => changer({ [`${champ}_${langue}`]: e.value }));
  const photo = el("select", { id: "m-photo", onchange: (e) => changer({ photo: e.target.value }) });
  const fichier = el("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true });
  const morceaux = el("p", { className: "comite-morceaux" }), quand = el("p", { className: "aide" }), objetVu = el("p", { className: "comite-objet" });
  const cadre = el("iframe", { className: "apercu-mail", title: "Aperçu de l'e-mail", sandbox: "" });
  const etat = el("p", { className: "aide", role: "status" }), erreur = el("p", { className: "erreur", role: "alert" });
  const enregistrer = el("button", { type: "submit", className: "bouton petit" }, "Enregistrer");
  const parcourir = bouton("Choisir une photo sur l'ordinateur", () => fichier.click(), "clair");
  const champ = (pour, nom, ...contenu) => el("div", { className: "champ" }, el("label", { htmlFor: pour }, nom), contenu);
  const f = el("form", { className: "formulaire" },
    langues, champ("m-titre", "Titre, en haut de l'e-mail", titre), champ("m-objet", "Objet, après la référence de la demande qui s'ajoute toute seule", objet), champ("m-photo", "Photo", photo, el("p", {}, parcourir, fichier)),
    champ("m-texte", "Texte", texte, el("p", { className: "aide" }, "Une ligne vide commence un nouveau paragraphe. Pour mettre en gras : **deux étoiles** de chaque côté."), morceaux),
    etat, erreur, el("p", { className: "boutons" }, enregistrer, bouton("M'envoyer un essai", essayer, "clair"), bouton("Revenir au texte de départ", () => { if (confirm("Remettre le titre, la photo et les textes de départ de cet e-mail, dans les trois langues ?")) { changer(DEPART[genre]); remplir(); } }, "lien")));
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const g = genre, envoyees = valeurs();
    await c.agir(enregistrer, async () => {
      const reponse = await c.serveur.changerModele(g, envoyees);
      if (brouillons[g] === envoyees || !brouillons[g]) delete brouillons[g];
      return reponse;
    }, "E-mail enregistré. Il sert dès le prochain envoi.");
    marquer();
  });
  fichier.addEventListener("change", async () => {
    const [choisi] = fichier.files, g = genre;
    fichier.value = "";
    if (!choisi) return;
    await c.agir(parcourir, async () => {
      const adresse = await c.serveur.deposerPhoto(await reduire(choisi));
      brouillons[g] = { ...(brouillons[g] ?? actuel(g)), photo: adresse };
    }, "Photo ajoutée. Regardez l'aperçu, puis enregistrez.");
    remplir();
  });
  page.append(el("div", { className: "comite-barre" }, el("h2", {}, "E-mails")), el("p", {}, "Choisissez un e-mail, changez-le, regardez le résultat et enregistrez."), onglets, quand,
    el("div", { className: "comite-emails" }, f, el("div", { className: "comite-apercu" }, el("h3", {}, "Aperçu, avec une personne inventée"), objetVu, cadre)));

  function essayer() {
    fenetre({
      titre: "M'envoyer un essai", oui: "Envoyer l'essai", champs: [{ nom: "a", titre: "Votre adresse e-mail", type: "email", required: true, autocomplete: "email" }],
      contenu: [el("p", {}, `L'e-mail affiché part à cette adresse, avec une personne inventée. Il arrive en deux minutes environ, si le workflow « ${ENVOIS[genre]} » est actif dans Baserow.`)],
      envoyer: (v, b) => c.agir(b, () => c.serveur.essayerModele(genre, { ...valeurs(), a: v.a, langue }), "L'essai part dans deux minutes environ."),
    });
  }
  /** Ajoute un mot entre accolades là où se trouve le curseur. */
  function inserer(mot) {
    texte.setRangeText(mot, texte.selectionStart, texte.selectionEnd, "end");
    texte.focus();
    changer({ [`texte_${langue}`]: texte.value });
  }
  function apercevoir() {
    const contexte = exemple(genre, c.reglages.edition);
    (contexte.brocanteur ?? contexte.demande).langue = langue;
    const v = valeurs(), mail = composer(genre, [{ cle: genre, ...v, titre_fr: v.titre_fr || " " }], contexte);
    objetVu.replaceChildren(el("strong", {}, "Objet : "), mail.objet);
    cadre.srcdoc = mail.message;
  }
  function marquer() {
    etat.textContent = brouillons[genre] ? "Changements pas encore enregistrés." : "";
    enregistrer.disabled = !brouillons[genre];
    onglets.replaceChildren(...Object.entries(ENVOIS).map(([g, nom]) => {
      const b = el("button", { type: "button", onclick: () => { genre = g; if (g === AU_COMITE) langue = "fr"; remplir(); } }, `${nom.slice(3)}${brouillons[g] ? " *" : ""}`);
      if (g === genre) b.setAttribute("aria-current", "true");
      return b;
    }));
  }
  function remplir() {
    const v = valeurs();
    montre = JSON.stringify([genre, langue, actuel(genre)]);
    erreur.textContent = "";
    quand.textContent = `${MODELES[genre].quand}.`;
    langues.replaceChildren(...(genre === AU_COMITE ? [] : [el("div", { className: "comite-jours", role: "group", "aria-label": "Langue de l'exposant" }, Object.entries(LANGUES).map(([l, nom]) => {
      const b = el("button", { type: "button", onclick: () => { langue = l; remplir(); } }, nom);
      b.setAttribute("aria-pressed", String(l === langue));
      return b;
    }))]));
    titre.value = v[`titre_${langue}`]; objet.value = v[`objet_${langue}`]; texte.value = v[`texte_${langue}`];
    const sur = v.photo && !PHOTOS[v.photo];
    photo.replaceChildren(...Object.entries({ "": "Aucune photo", ...PHOTOS, ...(sur && { [v.photo]: "Votre photo" }) }).map(([cle, nom]) => new Option(nom, cle, false, cle === v.photo)));
    morceaux.replaceChildren("Ajouter : ", ...Object.entries({ "{prenom}": "le prénom", "{nom}": "le nom", "{reference}": "sa référence", "{numero}": "la référence de la demande", "{annee}": "l'année", ...(AVEC_DONNEES.includes(genre) && { "{date}": "la date limite" }), "{donnees}": "le tableau des informations" })
      .map(([mot, nom]) => bouton(nom, () => inserer(mot), "clair")));
    marquer();
    apercevoir();
  }
  return {
    // La page se redessine souvent : ce que la personne est en train d'écrire ne bouge pas.
    afficher() { if (montre !== JSON.stringify([genre, langue, actuel(genre)])) remplir(); },
  };
}
