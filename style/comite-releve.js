// Page comite.html, partie Paiements : le relevé de la banque. La page cherche à qui revient chaque paiement, le comité valide.
import { $, bouton, el, euros, fenetre, jour, lien, pluriel, simple } from "./comite-outils.js";
import { resteDe } from "./comite-etapes.js";
import { decoder, lireReleve, ouvrirRapprochement, ouvrirReleve } from "./releve.js";
import { releveInvente } from "./exemples.js";

const MONTRES = 30;

export function ouvrirRelevePaiements(c, afficher) {
  let visibles = MONTRES;
  const brocanteurDe = (r) => c.trouver("brocanteurs", r.brocanteur[0]);
  const nomDe = (r) => brocanteurDe(r)?.nom_complet ?? "Sans profil";
  const placesDe = (r) => c.placesDe(r).map((p) => p.numero);
  const aValider = () => c.donnees.releves.filter((m) => m.statut === "a_valider");
  const faire = (b, m, action, message, corps) => c.agir(b, () => c.serveur.faire("releves", m.id, action, corps), message);

  // ---------- Importer ----------
  async function envoyer(releve, b) {
    const { recus, depenses, illisibles } = lireReleve(releve);
    if (!recus.length) throw Object.assign(new Error(`Aucune rentrée d'argent dans ce fichier${depenses ? `, seulement ${pluriel(depenses, "dépense")}` : ""}`), { code: 400 });
    const reponse = await c.serveur.importerReleve(recus);
    const n = reponse.maj.releves.length;
    return { reponse, bilan: [n ? `${pluriel(n, "nouveau paiement", "nouveaux paiements")} à vérifier` : "Rien de nouveau dans ce relevé", reponse.connus && `${pluriel(reponse.connus, "déjà connu")}`, depenses && `${pluriel(depenses, "dépense laissée", "dépenses laissées")} de côté`, illisibles && `${pluriel(illisibles, "ligne sans date ou sans montant, laissée", "lignes sans date ou sans montant, laissées")} de côté`].filter(Boolean).join(", ") };
  }
  const importer = (b, releve) => { let bilan = ""; return c.agir(b, async () => { const r = await envoyer(releve); bilan = r.bilan; return r.reponse; }).then((ok) => { if (ok) c.dire(`${bilan}.`); return ok; }); };
  /** Une banque dont les titres ne sont pas reconnus : la personne montre les colonnes. */
  function choisirColonnes(releve) {
    const options = Object.fromEntries([["", "Choisir…"], ...releve.titres.map((t, i) => [`c${i}`, `${t || `Colonne ${i + 1}`}${releve.lignes[0]?.[i] ? ` (${releve.lignes[0][i].slice(0, 30)})` : ""}`])]);
    const colonne = (nom, titre, required = true) => ({ nom, titre, type: "select", options, required });
    fenetre({
      titre: "Où sont les informations ?", oui: "Importer", contenu: [el("p", {}, "La page ne reconnaît pas les titres de ce relevé. Montrez-lui les bonnes colonnes.")],
      champs: [colonne("date", "La date"), colonne("montant", "Le montant"), colonne("nom", "Le nom de la personne qui a payé", false), colonne("texte", "La communication")],
      envoyer: (v, b) => { const rang = (x) => x ? Number(x.slice(1)) : -1; return importer(b, { ...releve, colonnes: { date: rang(v.date), montant: rang(v.montant), nom: rang(v.nom), credit: -1, debit: -1, statut: -1, devise: -1, textes: [rang(v.texte)] } }); },
    });
  }
  const fichier = el("input", { type: "file", accept: ".csv,.txt,text/csv", hidden: true, "aria-label": "Relevé de la banque" });
  const choisir = bouton("Importer le relevé de la banque", () => fichier.click());
  async function ouvrir(texte) {
    const releve = texte.includes("\u0000") || /^PK/.test(texte) ? null : ouvrirReleve(texte);
    c.erreur.textContent = "";
    if (!releve) { c.erreur.textContent = "Ce fichier n'est pas un relevé CSV. Dans le site de votre banque, choisissez « Exporter », puis le format CSV."; return; }
    if (releve.colonnes) await importer(choisir, releve); else choisirColonnes(releve);
  }
  fichier.addEventListener("change", async () => {
    const f = fichier.files[0];
    fichier.value = ""; // le même fichier peut être choisi une seconde fois
    if (f) await ouvrir(decoder(await f.arrayBuffer()));
  });

  // ---------- Valider ----------
  /** Choisir soi-même à qui revient un paiement. */
  function attribuer(m, suggere) {
    const gens = c.donnees.reservations.filter((r) => r.edition === c.edition && r.statut !== "annulee" && r.prix != null && r.emplacements.length).sort((a, b) => (resteDe(b) > 0) - (resteDe(a) > 0) || nomDe(a).localeCompare(nomDe(b), "fr"));
    const cherche = el("input", { type: "search", placeholder: "Chercher un nom ou une place…", "aria-label": "Chercher une personne" }), ul = el("ul", { className: "comite-options" });
    let choisi = suggere?.id ?? null;
    const montrer = () => {
      const mots = simple(cherche.value).split(/\s+/).filter(Boolean), trouves = gens.filter((r) => mots.every((x) => simple(`${nomDe(r)} ${placesDe(r).join(" ")} ${brocanteurDe(r)?.email ?? ""}`).includes(x)));
      ul.replaceChildren(...trouves.slice(0, 8).map((r) => el("li", {}, el("label", { className: "comite-option" }, el("input", { type: "radio", name: "pour", checked: r.id === choisi, onchange: () => { choisi = r.id; } }), el("span", {}, el("strong", {}, nomDe(r)), el("small", {}, `${placesDe(r).join(", ")}. ${resteDe(r) > 0 ? `Doit encore ${euros(resteDe(r))}` : "Déjà payé"}`))))),
        ...(trouves.length > 8 ? [el("li", {}, el("small", {}, `Et ${trouves.length - 8} autres : tapez un nom.`))] : trouves.length ? [] : [el("li", {}, "Personne ne correspond. Il faut une place et un prix avant de recevoir un paiement.")]));
    };
    cherche.addEventListener("input", montrer);
    montrer();
    fenetre({
      titre: "À qui revient ce paiement ?", oui: "Valider pour cette personne", contenu: [el("p", {}, el("strong", {}, euros(m.montant)), ` de ${m.payeur || "nom inconnu"}, le ${jour(m.recu_le)}.${m.communication ? ` « ${m.communication} »` : ""}`), el("label", { className: "comite-cherche" }, cherche), ul],
      envoyer: (v, b) => {
        if (!choisi) { $(".erreur", b.closest("dialog")).textContent = "Choisissez d'abord une personne."; return false; }
        return faire(b, m, "valider", `Paiement de ${euros(m.montant)} noté.`, { reservation: choisi });
      },
    });
  }
  function dire(m, r) {
    const reste = resteDe(r), ecart = Math.round((m.montant - reste) * 100) / 100;
    if (reste <= 0) return ["souci", "Déjà noté comme payé. Si c'est le même paiement, retirez-le de la liste."];
    return ecart === 0 ? ["juste", "Le montant est juste."] : ecart < 0 ? ["conseil", `Il manquera ${euros(-ecart)}.`] : ["conseil", `C'est ${euros(ecart)} de trop.`];
  }
  const convient = (r) => r && r.statut !== "annulee" && r.prix != null && r.emplacements.length > 0;
  function carte({ m, r, sur, pourquoi }) {
    const [genre, texte] = r ? dire(m, r) : [];
    return el("li", { className: r ? sur ? "sur" : "doute" : "inconnu" },
      el("div", { className: "recu" }, el("strong", {}, euros(m.montant)), el("b", {}, m.payeur || "Nom inconnu"), el("small", {}, `Le ${jour(m.recu_le)}`), m.communication && el("small", {}, m.communication)),
      el("div", { className: "pour" }, r ? [el("span", { className: "comite-badge" }, sur ? "Sûr" : "À vérifier"), el("b", {}, lien(nomDe(r), `#reservations/${r.id}`), r.edition !== c.edition && ` (${r.edition})`), el("small", {}, `${placesDe(r).join(", ")}. ${pourquoi}.`), el("small", { className: `releve-${genre}` }, texte)]
        : [el("span", { className: "comite-badge" }, "À qui est-ce ?"), el("small", {}, pourquoi ? `${pourquoi} : choisissez.` : "Attribuez ce paiement, ou retirez-le s'il ne concerne pas la brocante.")]),
      el("div", { className: "action" },
        r && resteDe(r) > 0 && bouton("Valider", (b) => faire(b, m, "valider", `Paiement de ${nomDe(r)} noté.`, { reservation: r.id })),
        bouton(r ? "Une autre personne" : "Attribuer à quelqu'un", () => attribuer(m, r), r ? "clair" : ""),
        bouton("Retirer de la liste", (b) => faire(b, m, "retirer", "Retiré de la liste."), "clair")));
  }
  /** Valide d'un coup ce qui ne laisse aucun doute : la communication et le montant sont exacts. */
  function validerSurs(surs) {
    let arret = false;
    const progres = el("progress", { max: surs.length, value: 0, hidden: true }), rates = el("ul", { className: "comite-documents" });
    const d = fenetre({
      titre: `Valider ${pluriel(surs.length, "paiement sûr", "paiements sûrs")}`, oui: "Valider", contenu: [el("p", {}, "Pour chacun, la communication et le montant sont exacts. La confirmation part par e-mail à chaque personne."), el("ul", { className: "comite-documents" }, surs.map(({ m, r }) => el("li", {}, `${nomDe(r)} : ${euros(m.montant)}`))), progres, rates],
      async envoyer(v, b) {
        progres.hidden = false; b.disabled = true;
        let faits = 0;
        for (const { m, r } of surs) {
          if (arret) break;
          try { c.noter(await c.serveur.faire("releves", m.id, "valider", { reservation: r.id })); faits++; } catch (e) { rates.append(el("li", {}, `${nomDe(r)} : ${e.message}`)); if (e.code === 401) break; }
          progres.value++;
        }
        c.afficher();
        b.remove();
        if (!rates.childElementCount) c.dire(`${pluriel(faits, "paiement noté", "paiements notés")}.`);
        return !rates.childElementCount;
      },
    });
    d.addEventListener("close", () => { arret = true; });
  }

  // ---------- La partie de la page ----------
  function dessiner() {
    const attente = aValider(), anciens = c.donnees.releves.filter((m) => m.statut !== "a_valider").sort((a, b) => String(b.recu_le).localeCompare(String(a.recu_le)));
    const chercher = attente.length ? ouvrirRapprochement(c.donnees.reservations.map((r) => ({ r, nom: brocanteurDe(r)?.nom, prenom: brocanteurDe(r)?.prenom, places: placesDe(r) })).filter(({ r }) => r.edition >= c.edition - 1)) : null;
    const cartes = attente.map((m) => { const x = chercher(m); return convient(x.r) ? { m, ...x } : { m, r: null, pourquoi: x.r ? `${nomDe(x.r)} n'a pas de place avec un prix` : x.pourquoi }; })
      .sort((a, b) => (b.r ? b.sur ? 2 : 1 : 0) - (a.r ? a.sur ? 2 : 1 : 0) || String(a.m.recu_le).localeCompare(String(b.m.recu_le)) || a.m.id - b.m.id);
    // Deux paiements pour une même personne : le second se regarde à la main.
    const pris = new Set(), surs = cartes.filter(({ m, r, sur }) => sur && m.montant === resteDe(r) && !pris.has(r.id) && pris.add(r.id));
    return [
      el("p", { className: "boutons" }, choisir, fichier, c.essai && bouton("Essayer avec un relevé inventé", () => ouvrir(releveInvente(c.donnees, c.edition)), "clair")),
      el("p", { className: "aide" }, "Dans le site de votre banque, exportez les opérations au format CSV, puis choisissez ce fichier. Vous pouvez reprendre des jours déjà importés : rien ne compte deux fois. Les dépenses ne sont pas enregistrées."),
      attente.length > 0 && el("div", { className: "comite-barre" }, el("h4", {}, `${pluriel(attente.length, "paiement")} à vérifier`), surs.length > 1 && bouton(`Valider les ${surs.length} paiements sûrs`, () => validerSurs(surs))),
      attente.length > 0 && el("ul", { className: "comite-releve" }, cartes.slice(0, visibles).map(carte)),
      cartes.length > visibles && bouton("Voir les suivants", () => { visibles += MONTRES; afficher(); }, "clair"),
      anciens.length > 0 && el("details", { className: "comite-plus" }, el("summary", {}, `Paiements déjà traités (${anciens.length})`), el("ul", { className: "comite-documents" }, anciens.slice(0, 200).map((m) => {
        const r = m.statut === "valide" && c.trouver("reservations", m.reservation);
        return el("li", {}, `${euros(m.montant)}, ${m.payeur || "nom inconnu"}, le ${jour(m.recu_le)}. `, m.statut === "retire" ? "Retiré. " : ["Validé pour ", r ? lien(nomDe(r), `#reservations/${r.id}`) : m.pour, ". "],
          bouton("Remettre dans la liste", (b) => { if (m.statut === "retire" || confirm(`Annuler cette validation ? ${euros(m.montant)} ne compteront plus. L'e-mail de confirmation, lui, est peut-être déjà parti.`)) faire(b, m, "remettre", "Remis dans la liste."); }, "lien"));
      }))),
    ].filter(Boolean);
  }
  return dessiner;
}
