// Page comite.html : « Règles et prix ». Un seul tarif : le changer ici change les formules du tableau Emplacements et le site public. Le compte et les règles sont dans le tableau « Réglages ».
import { bouton, el, euros, fenetre, ligne, tableau } from "./comite-outils.js";

// Les règles de départ, tant que le comité ne les a pas changées. Une ligne par règle, « ## » devant le titre d'une partie.
const DEPART = `## Qui passe en premier
1. Riverain de Temploux
2. Ancien qui garde sa place
3. Ancien qui change de place ou de taille
4. Nouveau
La page signale la priorité, le comité décide.

## Les étapes d'une année
Une demande arrive : le comité vérifie si la personne a déjà un profil.
Le comité choisit sa place. Aucun e-mail ne part.
Fin mai, chacun reçoit sa place et son paiement dans un seul e-mail, depuis la page Paiements.
Le comité valide chaque paiement reçu. La confirmation part toute seule.

## États d'une place
Libre : personne ne l'a.
Réservée : elle est donnée, le paiement n'est pas encore demandé.
À payer : le paiement est demandé.
Payée : l'argent est arrivé.

## Horaires compris dans le prix
Dans la rue, un jour : samedi de 7 h à 19 h, ou dimanche de 7 h à 18 h.
Sous chapiteau, un jour : samedi de 7 h à 22 h.
Deux jours : du samedi 7 h au dimanche 18 h.

## Où placer
Dans le circuit J : un ou deux jours, au choix. Dans les autres rues : deux jours. Un seul jour y est possible au cas par cas, si le comité le valide.
Le chapiteau est réservé aux collectionneurs.
Une même place peut servir à un exposant le samedi et à un autre le dimanche, sauf les places « deux jours seulement ».

## Installation
Accès au circuit à partir du vendredi 18 h, sans vente le vendredi.
Les exposants du samedi seul libèrent leur place entre 19 h et 20 h, sauf sous chapiteau, où ils restent jusqu'à 22 h.
Le comité demande de rester au moins jusqu'à 22 h le samedi, et invite à rester jusqu'au dimanche 18 h.

## Ce que le comité vérifie lui-même
La brocante n'est pas une braderie. Pas de marchandise neuve, sauf la bande dessinée.
Pas d'artisanat, de bijoux fantaisie, de vêtements ni de militaria. Pas de fonds de magasin, sauf objets de brocante ou de collection.
Boissons et nourriture sont réservées à l'organisation.
Les exposants respectent les propriétés devant lesquelles ils s'installent.`;

/** Le texte enregistré → [{ titre, texte }], et l'inverse. */
const lireParties = (t) => t.split(/^##[ \t]*/m).map((p) => { const [titre, ...suite] = p.split("\n"); return { titre: titre.trim(), texte: suite.join("\n").trim() }; }).filter((p) => p.titre || p.texte);
const ecrireParties = (parties) => parties.map((p) => `## ${p.titre}\n${p.texte}`.trim()).join("\n\n");
const SECRET = { nom: "mot_de_passe", titre: "Votre mot de passe Baserow", type: "password", required: true, autocomplete: "current-password", aide: "Demandé pour ce changement seulement. Il n'est pas gardé." };

export function ouvrirRegles(c, page) {
  const parties = () => lireParties(c.regles || DEPART);
  const changer = (quoi, valeurs, b, message) => c.agir(b, async () => { c.noterReglages(await c.serveur.changerReglages(quoi, valeurs)); }, message);

  const PRIX = ["un_jour", "deux_jours", "chapiteau_un_jour", "chapiteau_deux_jours"];
  /** Le site public montre d'autres prix que Baserow : quelqu'un a changé la formule à la main, ou une publication a raté. */
  const differe = () => c.tarifs && PRIX.some((n) => c.tarifs[n] !== c.reglages.prix[n]);
  const envoyerPrix = async (v) => {
    const r = await c.serveur.changerReglages("tarifs", v);
    c.noterReglages(r);
    await c.charger();
    if (r.site) { afficher(); throw Object.assign(new Error(`Les prix ont changé dans Baserow, mais pas encore sur le site. ${r.site}. Vous pouvez recommencer sans risque.`), { code: 503 }); }
    c.reglages.prix = { ...c.tarifs };
  };
  const changerPrix = () => fenetre({
    titre: "Modifier les prix", oui: "Enregistrer les prix",
    contenu: [el("p", {}, "Un seul tarif pour tout : chaque place du tableau Emplacements change tout de suite dans Baserow, et le site public une ou deux minutes après. Les réservations déjà faites gardent leur prix : la page Paiements montre celles à mettre à jour.")],
    champs: [["un_jour", "Dans la rue, un jour, par m²"], ["deux_jours", "Dans la rue, deux jours, par m²"], ["chapiteau_un_jour", "Chapiteau, un jour, par m²"], ["chapiteau_deux_jours", "Chapiteau, deux jours, par m²"]]
      .map(([nom, titre]) => ({ nom, titre, type: "number", valeur: c.tarifs[nom], min: 0.01, max: 999, required: true, moitie: true })).concat(SECRET),
    envoyer: (v, b) => c.agir(b, () => envoyerPrix(v), "Prix changés dans Baserow. Le site suit dans une ou deux minutes."),
  });
  const changerCompte = () => fenetre({
    titre: "Le compte de la brocante", classe: "etroite", oui: "Enregistrer le compte",
    contenu: [el("p", {}, "Les exposants paieront sur ce compte : il sera dans l'e-mail, le QR code et le PDF. Recopiez-le depuis un relevé de la banque.")],
    champs: [{ nom: "compte", titre: "Numéro de compte (IBAN)", valeur: c.reglages.paiement.compte, required: true, maxLength: 42, aide: "Pour essayer les e-mails : BE00 0000 0000 0000.", autocomplete: "off", spellcheck: false },
      { nom: "beneficiaire", titre: "Nom du titulaire", valeur: c.reglages.paiement.beneficiaire, required: true, maxLength: 70 }, SECRET],
    envoyer: (v, b) => changer("compte", v, b, "Compte enregistré."),
  });
  const changerPartie = (rang) => {
    const toutes = parties(), p = toutes[rang];
    const garder = (liste, b, message) => changer("regles", { regles: ecrireParties(liste) }, b, message);
    const d = fenetre({
      titre: p ? "Modifier cette partie" : "Ajouter une partie",
      champs: [{ nom: "titre", titre: "Titre", valeur: p?.titre, required: true, maxLength: 120 }, { nom: "texte", titre: "Règles, une par ligne", type: "textarea", valeur: p?.texte, rows: 10, maxLength: 5000, required: true }],
      envoyer: (v, b) => garder(p ? toutes.map((x, i) => i === rang ? v : x) : [...toutes, v], b, "Règles enregistrées."),
      autres: [p && toutes.length > 1 && bouton("Effacer cette partie", async (b) => { if (confirm(`Effacer « ${p.titre} » ?`) && await garder(toutes.filter((x, i) => i !== rang), b, "Partie effacée.")) d.close(); }, "lien")],
    });
  };

  function afficher() {
    const { tarifs: t } = c, { compte, beneficiaire, provisoire, essai } = c.reglages.paiement;
    page.replaceChildren(
      el("div", { className: "comite-barre" }, el("h2", {}, "Règles et prix"), el("p", { className: "boutons" }, bouton("Imprimer", () => print(), "clair"))),
      el("section", {}, el("div", { className: "comite-barre" }, el("h3", {}, "Prix"), t && bouton("Modifier les prix", changerPrix, "clair")),
        t ? tableau(["Où", "Un jour", "Deux jours"], [ligne("Dans la rue, par m²", euros(t.un_jour), euros(t.deux_jours)), ligne("Sous chapiteau, par m²", euros(t.chapiteau_un_jour), euros(t.chapiteau_deux_jours))], "comite-prix")
          : el("p", { className: "avis" }, "La formule des prix a été changée dans Baserow, et cette page ne sait pas la lire. Les réservations utilisent toujours le prix écrit à côté de chaque place. Changez les prix dans Baserow, tableau Emplacements."),
        el("p", { className: "aide" }, "Le prix d'une réservation est celui de ses places dans le tableau Emplacements : longueur × profondeur × prix, moins la réduction de la personne. Sous chapiteau, aucun prix n'existe pour le dimanche seul."),
        differe() ? el("p", { className: "avis" }, `Le site public montre d'autres prix : dans la rue ${euros(c.reglages.prix.un_jour)} et ${euros(c.reglages.prix.deux_jours)}, sous chapiteau ${euros(c.reglages.prix.chapiteau_un_jour)} et ${euros(c.reglages.prix.chapiteau_deux_jours)}. Si vous venez de les changer, rechargez cette page dans deux minutes. Sinon, « Modifier les prix » puis « Enregistrer les prix » remet les mêmes partout.`)
          : t && el("p", { className: "aide" }, "Le site public montre les mêmes prix : le formulaire, la page « Réserver, prix et règles » et la FAQ, en trois langues.")),
      el("section", {}, el("div", { className: "comite-barre" }, el("h3", {}, "Compte de la brocante"), bouton(provisoire ? "Indiquer le compte" : "Changer le compte", changerCompte, provisoire ? "" : "clair")),
        provisoire ? el("p", { className: "avis" }, "Aucun compte n'est indiqué. Tant qu'il manque, aucune demande de paiement ne part.") : el("p", { className: "comite-chiffre" }, el("strong", {}, compte), el("span", {}, beneficiaire)),
        essai && el("p", { className: "avis" }, "TEST : ce compte n'existe pas. Les demandes de paiement partent, avec la mention « ESSAI, NE PAS PAYER ». Mettez le vrai compte avant d'écrire aux exposants.")),
      el("section", { className: "comite-regles" }, el("div", { className: "comite-barre" }, el("h3", {}, "Règles du comité"), bouton("Ajouter une partie", () => changerPartie(-1), "clair")),
        el("p", { className: "aide" }, "Un aide-mémoire pour le comité. Changer ces textes ne change pas ce que la page permet ou refuse."),
        parties().map((p, i) => {
          const lignes = p.texte.split("\n").map((l) => l.trim()).filter(Boolean);
          return el("article", {}, el("div", { className: "comite-barre" }, el("h4", {}, p.titre), bouton("Modifier", () => changerPartie(i), "lien")), el("ul", {}, lignes.map((l) => el("li", { className: /^\d+\./.test(l) ? "numero" : "" }, l))));
        })));
  }
  return { afficher, montrer() {} };
}
