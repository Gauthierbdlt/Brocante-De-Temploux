// Page comite.html : ce qui attend le comité, et où en est la brocante.
import { bouton, el, euros, jourCourt, lien, ligne, pluriel } from "./comite-outils.js";
import { doublons } from "./comite-brocanteurs.js";
import { enRetard } from "./comite-paiements.js";
import { etatDe, prioriteDe } from "./regles.js";
import { CIRCUITS } from "./tableaux.js";

const MINUTES = 6e4;

export function ouvrirAccueil(c, page, manqueBenevoles, aller) {
  /** Une ligne « à faire » : combien, quoi, et un clic pour y aller. */
  const tache = (n, titre, detail, action, presse = false) => n > 0 && el("li", {}, el("button", { type: "button", className: presse ? "presse" : "", onclick: action }, el("strong", {}, String(n)), el("span", {}, el("b", {}, titre), el("small", {}, detail))));
  function alertes() {
    const bloques = c.donnees.courriers.filter((m) => m.statut === "en_cours" && Date.now() - Date.parse(m.cree_le) > 30 * MINUTES);
    const attente = c.donnees.courriers.filter((m) => m.statut === "a_envoyer" && Date.now() - Date.parse(m.cree_le) > 60 * MINUTES);
    return el("ul", { className: "comite-alertes" },
      !c.donnees.emplacements.length && el("li", {}, "La liste des places est vide. ", el("a", { href: "#emplacements" }, "Importer la liste officielle")),
      attente.length > 0 && el("li", {}, `${pluriel(attente.length, "e-mail attend", "e-mails attendent")} depuis plus d'une heure. Les e-mails sont peut-être désactivés : utilisez « Préparer Baserow » dans le menu.`),
      bloques.map((m) => el("li", {}, `L'e-mail « ${m.objet} » pour ${m.a} n'est pas parti. Vérifiez l'adresse. `, bouton("Réessayer", (b) => c.agir(b, () => c.serveur.faire("courriers", m.id, "renvoyer"), "L'e-mail repart dans deux minutes."), "lien"))));
  }
  function afficher() {
    const { demandes, reservations, emplacements, brocanteurs } = c.donnees;
    const deLAnnee = (liste) => liste.filter((x) => x.edition === c.edition);
    const nouvelles = deLAnnee(demandes).filter((d) => d.statut === "nouvelle").sort((a, b) => String(a.recue_le).localeCompare(String(b.recue_le)));
    const actives = deLAnnee(reservations).filter((r) => r.statut !== "annulee"), de = (s) => actives.filter((r) => r.statut === s);
    const attend = nouvelles[0] ? Math.floor((Date.now() - Date.parse(nouvelles[0].recue_le)) / 864e5) : 0;
    const doubles = doublons(brocanteurs).length, postes = manqueBenevoles();
    const taches = [
      tache(nouvelles.length, "Demandes à traiter", `La plus ancienne attend depuis ${attend ? pluriel(attend, "jour") : "aujourd'hui"}`, () => aller("demandes", "nouvelle"), attend > 14),
      tache(de("a_placer").length, "Places à choisir", "Demandes déjà liées à un profil", () => aller("reservations", "a_placer")),
      tache(de("proposee").length, "Réponses attendues", "Places proposées aux exposants", () => aller("reservations", "proposee")),
      tache(actives.filter(enRetard).length, "Paiements en retard", "La date limite est passée", () => { location.hash = "paiements"; }, true),
      tache(doubles, "Doublons possibles", "Deux profils pour la même personne", () => aller("brocanteurs", "doubles")),
      tache(postes.postes, "Bénévoles à trouver", `Pour ${pluriel(postes.taches, "tâche")}`, () => { location.hash = "benevoles"; }),
    ].filter(Boolean);

    const prises = c.prises(), etats = emplacements.map((p) => ({ circuit: p.circuit, etat: etatDe(p, prises).etat }));
    const combien = (e, circuit) => etats.filter((x) => (!circuit || x.circuit === circuit) && e.includes(x.etat)).length;
    const OCCUPEES = ["proposee", "reservee", "a_payer", "payee"];
    const chiffre = (t, v) => el("div", {}, el("dt", {}, t), el("dd", {}, v));
    const parCircuit = Object.keys(CIRCUITS).map((n) => ({ n, prises: combien(OCCUPEES, n), total: combien([...OCCUPEES, "libre"], n) })).filter((x) => x.total);
    page.replaceChildren(...[
      el("div", { className: "comite-barre" }, el("h2", {}, "Vue d'ensemble"), el("p", {}, `Édition ${c.edition}`)), alertes(),
      el("h3", {}, "À faire"), taches.length ? el("ul", { className: "comite-taches" }, taches) : el("p", { className: "vide" }, "Tout est à jour. Il n'y a rien à faire pour l'instant."),
      nouvelles.length > 0 && el("section", {}, el("h3", {}, "Demandes à traiter, les plus anciennes d'abord"), el("table", { className: "comite-table" }, el("tbody", {}, nouvelles.slice(0, 8).map((d) => ligne(lien(`${d.nom} ${d.prenom}`, `#demandes/${d.id}`), prioriteDe(d).titre, jourCourt(d.recue_le))))), nouvelles.length > 8 && bouton(`Voir les ${nouvelles.length} demandes`, () => aller("demandes", "nouvelle"), "lien")),
      el("h3", {}, "Où en est la brocante"),
      el("dl", { className: "comite-totaux" }, chiffre("Places libres", combien(["libre"])), chiffre("Places données", combien(OCCUPEES)), chiffre("Total attribué", euros(actives.reduce((t, r) => t + (r.prix || 0), 0))), chiffre("Déjà payé", euros(actives.reduce((t, r) => t + (r.montant_paye || 0), 0)))),
      parCircuit.length ? el("section", {}, el("h3", {}, "Places données par circuit"), el("table", { className: "comite-table comite-zones" }, el("tbody", {}, parCircuit.map((x) => { const part = el("i"); part.style.width = `${100 * x.prises / x.total}%`; return ligne(x.n.length === 1 ? `Circuit ${x.n}` : x.n, el("span", { className: "comite-part" }, part), `${x.prises} sur ${x.total}`); })))) : ""].filter(Boolean));
  }
  return { afficher, montrer() {} };
}
