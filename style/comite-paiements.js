// Page comite.html : l'argent. Fin mai, toutes les demandes de paiement partent en une fois.
import { nommerStatuts, bouton, dans, el, euros, fenetre, jour, jourAn, ligne, lien, pluriel, tableau, aujourdhui } from "./comite-outils.js";
import { ouvrirRelevePaiements } from "./comite-releve.js";
import { enCash, enRetard, resteDe } from "./comite-etapes.js";
import { noterPaiement } from "./comite-reservations.js";
import { communication } from "./paiement.js";
import { nouveauPrix } from "./regles.js";
import { choix } from "./tableaux.js";

export function ouvrirPaiements(c, page) {
  const brocanteurDe = (r) => c.trouver("brocanteurs", r.brocanteur[0]);
  const nomDe = (r) => brocanteurDe(r)?.nom_complet ?? "Sans profil";
  const placesDe = (r) => c.placesDe(r).map((p) => p.numero).join(", ");
  const versFiche = (r) => lien(nomDe(r), `#reservations/${r.id}`);

  const releve = ouvrirRelevePaiements(c, () => afficher());

  /** Envoie le même e-mail à plusieurs réservations, une par une. Fermer la fenêtre arrête la suite. */
  function envoyerATous(liste, genre, titre) {
    let arret = false;
    const progres = el("progress", { max: liste.length, value: 0, hidden: true }), etat = el("p", { role: "status" }), rates = el("ul", { className: "comite-documents" });
    const d = fenetre({
      titre, oui: `Envoyer ${pluriel(liste.length, "e-mail")}`, champs: [{ nom: "date", titre: "À payer avant le", type: "date", valeur: dans(genre === "rappel" ? 7 : 21), min: aujourdhui(), required: true }],
      contenu: [el("p", {}, `${pluriel(liste.length, "exposant va recevoir sa place, le montant et le lien pour payer", "exposants vont recevoir leur place, le montant et le lien pour payer")}. Total : ${euros(liste.reduce((t, r) => t + resteDe(r), 0))}.`),
        c.reglages.paiement.essai && el("p", { className: "comite-souci" }, "TEST : ces e-mails partent vraiment, avec un compte d'essai. Vérifiez que ce sont vos propres adresses."),
        el("p", { className: "aide" }, "Baserow envoie ensuite les e-mails par groupes de vingt, toutes les deux minutes."), bouton("Voir le premier e-mail", () => c.courrier({ titre: "Aperçu", oui: "Fermer", preparer: () => c.serveur.faire("reservations", liste[0].id, "courrier", { genre, date: d.querySelector("[name=date]").value, apercu: true }), envoyer: async () => null }), "lien"), progres, etat, rates],
      async envoyer(v, b) {
        progres.hidden = false; b.disabled = true; b.textContent = "Envoi en cours…";
        let faits = 0;
        for (const r of liste) {
          if (arret) break;
          try { c.noter(await c.serveur.faire("reservations", r.id, "courrier", { genre, date: v.date })); faits++; } catch (e) {
            rates.append(el("li", {}, `${nomDe(r)} : ${e.message}`));
            if (e.code === 401) break;
          }
          progres.value++; etat.textContent = `${progres.value} sur ${liste.length}. Laissez cette fenêtre ouverte.`;
        }
        c.afficher();
        etat.textContent = `${pluriel(faits, "e-mail préparé", "e-mails préparés")}.${rates.childElementCount ? " Ceux-ci ne sont pas partis :" : ""}`;
        b.remove();
        if (!rates.childElementCount) { c.dire(etat.textContent); return true; }
        return false;
      },
    });
    d.addEventListener("close", () => { arret = true; });
  }

  const prendre = (liste, b) => c.agir(b, async () => { for (const { r, prix } of liste) c.noter(await c.serveur.modifier("reservations", r.id, { prix })); }, liste.length > 1 ? "Prix mis à jour." : `Prix de ${nomDe(liste[0].r)} mis à jour.`);
  function afficher() {
    const { provisoire } = c.reglages.paiement;
    const actives = c.donnees.reservations.filter((r) => r.edition === c.edition && r.statut !== "annulee");
    const de = (statut) => actives.filter((r) => r.statut === statut).sort((a, b) => nomDe(a).localeCompare(nomDe(b), "fr"));
    const confirmees = de("confirmee"), attendues = de("a_payer"), payees = de("payee");
    const prets = confirmees.filter((r) => resteDe(r) > 0 && brocanteurDe(r)?.email), sansPrix = confirmees.filter((r) => !(r.prix > 0)), sansMail = confirmees.filter((r) => r.prix > 0 && !brocanteurDe(r)?.email);
    const changes = confirmees.map((r) => ({ r, prix: nouveauPrix(r, c.placesDe(r), brocanteurDe(r)?.reduction) })).filter((x) => x.prix !== null);
    const retards = attendues.filter((r) => enRetard(r) && brocanteurDe(r)?.email);
    const somme = (liste, quoi) => liste.reduce((t, r) => t + (quoi(r) || 0), 0);
    const chiffre = (t, v) => el("div", {}, el("dt", {}, t), el("dd", {}, v));
    page.replaceChildren(
      el("div", { className: "comite-barre" }, el("h2", {}, "Paiements"), el("p", { className: "boutons" }, bouton("Exporter vers Excel", (b) => c.exporter(b, [["Référence", 34, (r) => r.numero], ["Communication", 22, communication], ["Brocanteur", 26, nomDe], ["E-mail", 28, (r) => brocanteurDe(r)?.email], ["Places", 24, placesDe], ["Statut", 13, (r) => nommerStatuts(choix("reservations", "statut"))[r.statut]], ["Prix (€)", 12, (r) => r.prix, "0.00"], ["Payé (€)", 12, (r) => r.montant_paye, "0.00"], ["Reste (€)", 12, resteDe, "0.00"], ["Demandé le", 12, (r) => r.paiement_demande_le && new Date(r.paiement_demande_le), "dd/mm/yyyy"], ["À payer avant le", 15, (r) => r.reponse_avant && new Date(r.reponse_avant), "dd/mm/yyyy"], ["Payé le", 12, (r) => r.paye_le && new Date(r.paye_le), "dd/mm/yyyy"], ["Payé par", 16, (r) => choix("reservations", "mode_paiement")[r.mode_paiement]]], actives, "paiements", "Paiements"), "clair"), bouton("Imprimer", () => print(), "clair"))),
      el("p", { className: "comite-intro" }, "Ici, vous envoyez à chacun sa place et son paiement, puis vous notez l'argent reçu."),
      el("dl", { className: "comite-totaux" }, chiffre("Total des places attribuées", euros(somme([...confirmees, ...attendues, ...payees], (r) => r.prix))), chiffre("Reçu", euros(somme(actives, (r) => r.montant_paye))), chiffre("Encore à recevoir", euros(somme([...confirmees, ...attendues], resteDe)))),
      el("section", {}, el("h3", {}, "1. Envoyer les places et les paiements"),
        el("p", {}, confirmees.length ? `${pluriel(confirmees.length, "place attribuée attend", "réservations attribuées attendent")} l'e-mail avec la place et le paiement. Attribuer une place n'envoie rien : tout part d'ici, quand vous le décidez.` : "Aucune réservation n'attend de demande de paiement."),
        c.reglages.paiement.essai && el("p", { className: "avis" }, "TEST : le compte est celui d'essai. Les e-mails partent vraiment, avec la mention « ESSAI, NE PAS PAYER ». Écrivez le vrai compte avant d'écrire aux exposants : ", lien("Règles et prix", "#regles"), "."),
        provisoire && el("p", { className: "avis" }, "Aucune demande de paiement ne peut partir : le compte de la brocante n'est pas encore indiqué. ", lien("L'écrire dans « Règles et prix »", "#regles"), "."),
        changes.length > 0 && el("div", { className: "avis" }, el("p", {}, `${pluriel(changes.length, "réservation n'a pas", "réservations n'ont pas")} le prix du tableau Emplacements : une place ou un prix a changé depuis, ou le comité a fixé ce prix à la main.`),
          el("ul", { className: "comite-documents" }, changes.map(({ r, prix }) => el("li", {}, versFiche(r), ` ${r.prix == null ? "sans prix" : euros(r.prix)}, tableau : ${euros(prix)} `, bouton("Prendre le prix du tableau", (b) => prendre([{ r, prix }], b), "lien")))),
          changes.length > 1 && el("p", {}, bouton(`Prendre le prix du tableau pour les ${changes.length}`, (b) => { if (confirm(`Changer le prix de ${changes.length} réservations ? Les prix fixés à la main sont remplacés aussi.`)) prendre(changes, b); }, "clair"))),
        !provisoire && prets.length > 0 && el("p", { className: "boutons" }, bouton(`Envoyer ${pluriel(prets.length, "e-mail")}`, () => envoyerATous(prets, "paiement", "Envoyer les places et les paiements"))),
        sansPrix.length > 0 && el("div", {}, el("p", { className: "comite-souci" }, "Prix à fixer avant l'envoi"), el("ul", { className: "comite-documents" }, sansPrix.map((r) => el("li", {}, versFiche(r))))),
        sansMail.length > 0 && el("div", {}, el("p", { className: "comite-souci" }, "Sans adresse e-mail : à prévenir par téléphone ou par courrier"), el("ul", { className: "comite-documents" }, sansMail.map((r) => el("li", {}, versFiche(r), ` ${euros(r.prix)}`))))),
      el("section", {}, el("div", { className: "comite-barre" }, el("h3", {}, "2. Quand l'argent arrive"), !provisoire && retards.length > 0 && bouton(`Envoyer ${pluriel(retards.length, "rappel")}`, () => envoyerATous(retards, "rappel", "Rappeler les retards"), "clair")),
        releve(),
        el("h4", {}, "Qui doit encore payer"),
        attendues.length ? tableau(["Brocanteur", "Places", "Reste", "Avant le", ""], attendues.map((r) => ligne([versFiche(r), el("small", {}, communication(r))], placesDe(r), euros(resteDe(r)), el("span", { className: enRetard(r) ? "comite-souci" : "" }, r.reponse_avant ? `${jour(r.reponse_avant)}${enRetard(r) ? ", en retard" : ""}` : "Pas de date"), el("span", { className: "comite-deux" }, bouton("Valider le paiement", () => noterPaiement(c, r), "lien"), bouton("Payé en cash", () => noterPaiement(c, r, r.montant_paye > 0 ? undefined : "cash"), "lien")))), "comite-attendus") : el("p", {}, "Aucun paiement attendu.")),
      el("section", {}, el("h3", {}, "3. Déjà payé"), payees.length ? tableau(["Brocanteur", "Places", "Reçu", "Le"], payees.map((r) => ligne([versFiche(r), el("small", {}, communication(r))], placesDe(r), `${euros(r.montant_paye)}${enCash(r)}`, jourAn(r.paye_le)))) : el("p", {}, "Aucun paiement reçu.")));
  }
  return { afficher, montrer() {} };
}
