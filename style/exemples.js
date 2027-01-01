// La page du comité sans serveur, pour l'essayer : la même application, avec une base dans la mémoire du navigateur.
// Toutes les personnes sont inventées. Rien n'est enregistré ni envoyé.
import { ouvrirApplication, repondreAvec } from "./application.js";
import { communication } from "./paiement.js";
import { Refus } from "./refus.js";

const JOUR = 864e5;
// Dans Baserow, ces références sont des formules.
const joindre = (...mots) => mots.filter(Boolean).join("_");
const FORMULES = {
  demandes: (d) => ({ numero: joindre(String(d.recue_le).slice(0, 10), d.nom, d.prenom) }),
  brocanteurs: (b) => ({ ref: joindre(b.nom, b.prenom, b.email) }),
  emplacements: ({ circuit, longueur = 0, profondeur = 0 }, t) => { const chapiteau = /chapiteau/.test(circuit), au = (n) => Math.round(longueur * profondeur * n * 10) / 10; return { prix_1_jour: au(chapiteau ? t.chapiteau_un_jour : t.un_jour), prix_2_jours: au(chapiteau ? t.chapiteau_deux_jours : t.deux_jours) }; },
};

function ouvrirMemoire(prix) {
  const lignes = {}, tarifs = { ...prix };
  const table = (nom) => (lignes[nom] ??= []);
  let suivant = 1;
  const copie = (l) => l && structuredClone(l);
  const calculer = (nom, l) => Object.assign(l, FORMULES[nom]?.(l, tarifs));
  const creer = async (nom, valeurs) => {
    const ligne = calculer(nom, { ...VIDES[nom], ...copie(valeurs), id: suivant++ });
    table(nom).push(ligne);
    return copie(ligne);
  };
  const modifier = async (nom, id, changements) => copie(calculer(nom, Object.assign(table(nom).find((l) => l.id === id) ?? {}, copie(changements))));
  return {
    prete: async () => true, connecter: async () => "essai", jetonValable: async () => "essai@example.be", sousLaLimite: async () => true, signer: async () => "essai",
    lister: async (nom) => {
      // Comme les workflows de Baserow : un e-mail en attente part après deux minutes.
      if (nom === "courriers") for (const m of table(nom)) if (m.statut === "a_envoyer" && Date.now() - Date.parse(m.cree_le) > 12e4) m.statut = "envoye";
      return copie(table(nom));
    }, lire: async (nom, id) => copie(table(nom).find((l) => l.id === id)) ?? null,
    trouver: async (nom, champ, valeur) => copie(table(nom).find((l) => l[champ] === valeur)) ?? null,
    creer, modifier,
    tarifs: async () => ({ ...tarifs }), changerTarifs: async (email, motDePasse, nouveaux) => { Object.assign(tarifs, nouveaux); for (const p of table("emplacements")) calculer("emplacements", p); },
    creerPlusieurs: (nom, liste) => Promise.all(liste.map((l) => creer(nom, l))),
    enregistrer: async (nom, liste) => Promise.all(liste.map(({ id, ...l }) => modifier(nom, id, l))),
    deposer: async () => { throw new Refus(409, "Dans la version d'essai, choisissez une photo du site"); },
    supprimer: async (nom, id) => { lignes[nom] = table(nom).filter((l) => l.id !== id); },
  };
}
const PERSONNE = { prenom: "", rue: "", code_postal: "", localite: "", pays: "Belgique", email: "", telephone: "", societe: "", tva: "", riverain: false, langue: "fr" };
const VIDES = {
  emplacements: { adresse: "", statut: "disponible", jours: "tous", samedi: "libre", dimanche: "libre", remarques: "", carte: "" },
  brocanteurs: { ...PERSONNE, reduction: null, remarques: "" },
  demandes: { ...PERSONNE, marchandises: "", present: false, meme_place: false, places_precedentes: "", changer_taille: false, circuit: "", longueur: null, profondeur: null, duree: "deux_jours", remarques: "", note: "", description: "", brocanteur: [], origine: "site" },
  reservations: { prix: null, longueur: null, surface: null, proposee_le: null, reponse_avant: null, confirmee_le: null, paiement_demande_le: null, montant_paye: null, paye_le: null, mode_paiement: "", commentaires: "" }, releves: { pour: "", reservation: null },
  benevoles: { prenom: "", email: "", gsm: "", disponible: "", souhait: "", note: "" }, taches: { debut: "", fin: "", lieu: "", responsable: "", detail: "", inscrits: [] }, courriers: {}, historique: {}, modeles: {},
};

async function remplir(base, edition, samedi) {
  const il_y_a = (n) => new Date(Date.now() - n * JOUR).toISOString(), jour = (n) => il_y_a(n).slice(0, 10);
  await base.creer("reglages", { cle: "compte", valeur: "BE68 5390 0754 7034" }); // un compte d'exemple, qui n'existe pas
  const places = {};
  for (const [circuit, combien, longueur, profondeur] of [["A", 24, 4, 3], ["B", 30, 4, 3], ["C", 20, 5, 3], ["D", 14, 4, 2.5], ["E", 18, 5, 2], ["F", 12, 4, 3], ["G", 26, 4, 3], ["H", 8, 6, 3], ["I", 6, 4, 3], ["J", 16, 4, 2], ["M", 12, 4, 3], ["Grand chapiteau", 12, 2, 1], ["Petit chapiteau", 6, 2, 1]]) {
    for (let n = 1; n <= combien; n++) {
      const numero = circuit.length === 1 ? `${circuit}${String(n).padStart(3, "0")}` : `${circuit === "Grand chapiteau" ? 10 : 20}${String(n).padStart(2, "0")}`;
      places[numero] = await base.creer("emplacements", { numero, circuit, longueur, profondeur, cote: n % 2 ? "impair" : "pair", ...(numero === "C004" && { statut: "indisponible" }), ...(numero === "A009" && { statut: "commercial" }), ...(numero === "D002" && { jours: "deux_jours" }) });
    }
  }
  const gens = {};
  const profil = async (prenom, nom, email, plus = {}) => { gens[nom] = await base.creer("brocanteurs", { nom, prenom, nom_complet: `${nom} ${prenom}`, email, telephone: "0470 00 00 00", rue: "Rue de l'Exemple 1", code_postal: "5000", localite: "Namur", ...plus }); };
  await profil("Claire", "Exemplaire", "claire@example.com");
  await profil("Marc", "Fictif", "marc@example.com", { localite: "Temploux", code_postal: "5020", riverain: true });
  await profil("Paul", "Inventé", "paul@example.com", { reduction: 10 });
  await profil("Anne", "Dupond", "anne@example.com");
  await profil("Anne", "Dupont", "a.dupont@example.com");
  const reserver = async (nom, numeros, statut, plus = {}, annee = edition) => {
    const siennes = numeros.map((n) => places[n]), surface = siennes.reduce((t, p) => t + p.longueur * p.profondeur, 0);
    return base.creer("reservations", { numero: joindre(`${annee - 1}-12-01`, nom, gens[nom].prenom), edition: annee, statut, brocanteur: [gens[nom].id], demande: [], emplacements: siennes.map((p) => p.id), duree: "deux_jours", longueur: siennes.reduce((t, p) => t + p.longueur, 0), surface, prix: surface * 9.5, creee_le: il_y_a(annee === edition ? 20 : 385), ...plus });
  };
  await reserver("Exemplaire", ["A003", "A005"], "payee", { montant_paye: 228, paye_le: jour(200) }, edition - 1);
  await reserver("Fictif", ["B010"], "payee", { montant_paye: 114, paye_le: jour(210) }, edition - 1);
  await reserver("Inventé", ["G007"], "payee", { montant_paye: 102.6, paye_le: jour(190) }, edition - 1);
  // Les personnes de cette année, une à chaque étape, avec les e-mails qu'elles ont reçus.
  const recue = async (nom, n, d) => {
    const { id, nom_complet, ref, reduction, remarques, ...qui } = gens[nom];
    const demande = await base.creer("demandes", { ...qui, edition, statut: "traitee", recue_le: il_y_a(n), brocanteur: [id], marchandises: "Brocante", ...d });
    return { demande: [demande.id], numero: demande.numero };
  };
  const ecrire = (genre, numero, a, n, statut = "envoye") => base.creer("courriers", { genre, numero, a, objet: "Votre stand à la brocante de Temploux", statut, cree_le: il_y_a(n) });
  const fictif = await recue("Fictif", 34), invente = await recue("Inventé", 38), dupond = await recue("Dupond", 41);
  await ecrire("demande_recue", fictif.numero, gens.Fictif.email, 34);
  await ecrire("demande_recue", invente.numero, gens["Inventé"].email, 38);
  await ecrire("demande_recue", dupond.numero, gens.Dupond.email, 41);
  await ecrire("paiement", invente.numero, gens["Inventé"].email, 20);
  await ecrire("paiement", dupond.numero, gens.Dupond.email, 20);
  await ecrire("paiement_recu", dupond.numero, gens.Dupond.email, 4);
  await reserver("Fictif", ["B010"], "confirmee", { ...fictif, confirmee_le: jour(12) });
  await reserver("Inventé", ["G007", "G009"], "a_payer", { ...invente, confirmee_le: jour(30), paiement_demande_le: jour(20), reponse_avant: jour(2), prix: 205.2 });
  await reserver("Dupond", ["C001"], "payee", { ...dupond, confirmee_le: jour(30), paiement_demande_le: jour(20), montant_paye: 142.5, paye_le: jour(4), mode_paiement: "cash" });
  // « mail » : ce qu'est devenu l'accusé de réception. Un des trois n'est pas parti, pour montrer ce que la page en dit.
  const demander = async (n, d, mail = "envoye") => { const { numero, email } = await base.creer("demandes", { edition, statut: "nouvelle", recue_le: il_y_a(n), ...d }); await ecrire("demande_recue", numero, email, n, mail); };
  await demander(9, { nom: "Exemplaire", prenom: "Claire", email: "claire@example.com", telephone: "0470 11 11 11", rue: "Avenue du Modèle 12", code_postal: "5000", localite: "Namur", marchandises: "Vaisselle, linge ancien", present: true, meme_place: true, places_precedentes: "A003, A005" });
  await demander(6, { nom: "Essai", prenom: "Sofie", email: "sofie@example.com", telephone: "+32 470 22 22 22", rue: "Voorbeeldstraat 4", code_postal: "3000", localite: "Leuven", langue: "nl", marchandises: "Jouets anciens", circuit: "J", longueur: 4, profondeur: 2, duree: "samedi" }, "en_cours");
  await demander(3, { nom: "Dupont", prenom: "Anna", email: "anne.dupont@example.com", telephone: "0470 33 33 33", rue: "Rue du Test 7", code_postal: "5020", localite: "Temploux", riverain: true, marchandises: "Livres, bandes dessinées", circuit: "C", longueur: 5, profondeur: 3, remarques: "Près de l'église si possible" });
  const b = await base.creer("benevoles", { nom: "Bénévole", prenom: "Lucie", email: "lucie@example.com", gsm: "0470 44 44 44", disponible: "week_end", statut: "confirme", souhait: "Le bar", edition });
  await base.creer("benevoles", { nom: "Exemple", prenom: "Tom", gsm: "0470 55 55 55", disponible: "samedi", statut: "nouveau", edition });
  await base.creer("taches", { titre: "Bar", jour: samedi, debut: "10:00", fin: "14:00", besoin: 3, inscrits: [b.id], lieu: "Chapiteau", edition });
  const ancien = await base.creer("benevoles", { nom: "Bénévole", prenom: "Lucie", email: "lucie@example.com", gsm: "0470 44 44 44", disponible: "week_end", statut: "confirme", edition: edition - 1 });
  await base.creer("taches", { titre: "Accueil des exposants", jour: `${edition - 1}-08-15`, debut: "04:00", fin: "08:00", besoin: 2, inscrits: [ancien.id], edition: edition - 1 });
}

/** Un relevé de banque inventé, d'après les personnes de l'essai : un paiement exact, un à vérifier, un inconnu, un sans rapport et une dépense. */
export function releveInvente({ reservations, brocanteurs }, edition) {
  const jourDe = (n) => new Intl.DateTimeFormat("fr-BE", { timeZone: "Europe/Brussels", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(Date.now() - n * JOUR));
  const actives = reservations.filter((r) => r.edition === edition && r.prix > 0 && r.statut !== "annulee" && !(r.montant_paye >= r.prix)), nom = (r) => { const b = brocanteurs.find((x) => x.id === r.brocanteur[0]); return `${b.prenom} ${b.nom}`.toUpperCase(); };
  const [exact, douteux] = [...actives.filter((r) => r.statut === "a_payer"), ...actives.filter((r) => r.statut !== "a_payer")], n = (v) => v.toFixed(2).replace(".", ",");
  return ["Date de comptabilisation;Montant;Devise;Nom contrepartie;Communications", exact && `${jourDe(1)};${n(exact.prix)};EUR;${nom(exact)};${communication(exact)}`, douteux && `${jourDe(1)};${n(douteux.prix)};EUR;${nom(douteux)};stand brocante`,
    `${jourDe(2)};64,00;EUR;VANBIDON G.;pour la brocante merci`, `${jourDe(3)};18,40;EUR;BOULANGERIE INVENTEE;Remboursement pains`, `${jourDe(3)};-125,40;EUR;ASSURANCES INVENTEES;Assurance annuelle`].filter(Boolean).join("\n");
}

/** Répond comme le serveur. « reglages » contient les prix et les coordonnées, comme sur le serveur. */
export function ouvrirExemples(reglages, edition, samedi) {
  const base = ouvrirMemoire(reglages.prix), prete = remplir(base, edition, samedi);
  const router = ouvrirApplication({ base, reglages: { ...reglages, samedi } });
  return async (chemin, options) => {
    await prete;
    const requete = new Request(`https://essai.example${chemin}`, { ...options, headers: { ...options.headers, Authorization: "Bearer essai" } });
    return repondreAvec(requete, () => router(requete, chemin));
  };
}
