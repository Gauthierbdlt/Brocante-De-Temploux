// Page comite.html : les bénévoles, leurs coordonnées, leurs tâches et leurs horaires.
export function ouvrirBenevoles({ $, $$, el, ligne, agir, serveur, simple, samedi, courante, edition, jour, pluriel, exporter, erreur, tout, donnees }) {
  const DISPONIBLE = { week_end: "Tout le week-end", vendredi: "Vendredi", samedi: "Samedi", dimanche: "Dimanche" };
  const STATUTS = { nouveau: "À contacter", confirme: "Confirmé", absent: "Ne vient pas" };
  const fTache = $("[data-tache]"), fBenevole = $("[data-benevole]");
  const cherche = $("[data-cherche-benevole]"), tri = $("[data-tri-benevole]");
  let ouvert = null; // la tâche ou la personne ouverte, ou {} pour une nouvelle
  let inscrits = [];

  const nom = (b) => `${b.prenom} ${b.nom}`.trim();
  const parId = (id) => tout.benevoles.find((b) => b.id === id);
  const sesTaches = (id) => donnees().taches.filter((t) => t.inscrits.includes(id));
  const heures = (t) => t.debut && t.fin ? `${t.debut} à ${t.fin}` : t.debut ? `dès ${t.debut}` : t.fin ? `jusqu'à ${t.fin}` : "Heure à fixer";
  const jourComplet = (v) => v ? new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(v)) : "Jour à fixer";
  const manque = () => {
    const libres = donnees().taches.map((t) => Math.max(0, t.besoin - t.inscrits.length)).filter(Boolean);
    return { postes: libres.reduce((a, b) => a + b, 0), taches: libres.length };
  };
  /** Une tâche qui finit avant son début passe minuit. */
  const bornes = (t) => {
    const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)), debut = minutes(t.debut), fin = minutes(t.fin);
    const depart = Date.parse(t.jour) / 6e4;
    return [depart + debut, depart + fin + (fin <= debut ? 1440 : 0)];
  };
  const chevauchent = (a, b) => {
    if (![a, b].every((t) => t.jour && t.debut && t.fin)) return false;
    const [a1, a2] = bornes(a), [b1, b2] = bornes(b);
    return a1 < b2 && b1 < a2;
  };
  const lienNom = (texte, onclick) => el("button", { type: "button", className: "nom-demande", textContent: texte, onclick });

  // ---------- La page ----------
  function choisis() {
    const mots = simple(cherche.value).split(/\s+/).filter(Boolean);
    return donnees().benevoles.filter((b) => {
      const texte = simple([nom(b), b.email, b.gsm, b.souhait, b.note, ...sesTaches(b.id).map((t) => t.titre)].join(" "));
      return mots.every((m) => texte.includes(m)) && (!tri.value || (tri.value === "libre" ? b.statut === "confirme" && !sesTaches(b.id).length : b.statut === tri.value));
    }).sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"));
  }
  function afficherPersonnes() {
    const liste = choisis();
    $("[data-personnes]").replaceChildren(...liste.map((b) => ligne(
      [lienNom(nom(b), () => ouvrirBenevole(b)), b.statut !== "confirme" && el("small", {}, STATUTS[b.statut])],
      [b.gsm && el("a", { href: `tel:${b.gsm.replace(/[^\d+]/g, "")}`, textContent: b.gsm }), b.email && el("small", {}, el("a", { href: `mailto:${encodeURIComponent(b.email)}`, textContent: b.email }))],
      DISPONIBLE[b.disponible] ?? "À demander", sesTaches(b.id).length ? sesTaches(b.id).map((t) => el("small", {}, `${t.titre}${t.jour ? `, ${jour(t.jour)}` : ""}`)) : "Aucune")));
    const vide = $("[data-aucun-benevole]");
    vide.hidden = liste.length > 0;
    vide.textContent = donnees().benevoles.length ? "Personne ne correspond." : "Personne pour l'instant. Les personnes qui remplissent le formulaire « Devenir bénévole » du site arrivent ici.";
    $(".comite-personnes").hidden = !liste.length;
    $("[data-exporter-benevoles]").disabled = !liste.length;
  }
  function afficher() {
    const { benevoles, taches } = donnees();
    const note = (cle, valeur) => { $(`[data-equipe="${cle}"]`).textContent = valeur; };
    note("personnes", benevoles.filter((b) => b.statut !== "absent").length);
    note("contacter", benevoles.filter((b) => b.statut === "nouveau").length);
    note("postes", taches.reduce((n, t) => n + t.inscrits.length, 0));
    note("manque", manque().postes);
    const parJour = new Map();
    for (const t of taches) parJour.set(t.jour, [...(parJour.get(t.jour) ?? []), t]);
    $("[data-planning]").replaceChildren(...[...parJour].map(([date, liste]) => el("section", { className: "comite-jour" }, el("h4", {}, jourComplet(date)),
      el("table", { className: "comite-table comite-planning" }, el("tbody", {}, ...liste.map((t) => {
        const libres = t.besoin - t.inscrits.length;
        return ligne(heures(t), [lienNom(t.titre, () => ouvrirTache(t)), t.lieu && el("small", {}, t.lieu)],
          [t.inscrits.map((id) => nom(parId(id) ?? { prenom: "?", nom: "" })).join(", ") || "Personne", t.responsable && el("small", {}, `Responsable : ${t.responsable}`)],
          el("span", { className: libres > 0 ? "comite-manque" : "" }, libres > 0 ? `Il manque ${pluriel(libres, "personne")}` : "Complet"));
      }))))));
    $("[data-aucune-tache]").hidden = taches.length > 0;
    const avant = derniereEquipe();
    $("[data-reprendre]").hidden = !avant;
    if (avant) $("[data-reprendre] p").textContent = `L'équipe de ${avant} peut servir de départ pour ${courante} : les mêmes personnes, « À contacter », et les mêmes tâches aux jours de ${courante}, sans inscrits. Rien ne change dans ${avant}.`;
    afficherPersonnes();
  }

  /** La dernière année qui a une équipe, tant que celle en préparation n'a pas encore de tâches. */
  function derniereEquipe() {
    if (edition() !== courante || donnees().taches.length) return null;
    return Math.max(0, ...[...tout.benevoles, ...tout.taches].map((l) => l.edition).filter((n) => n < courante)) || null;
  }

  // ---------- Une tâche ----------
  function afficherInscrits() {
    const f = $("form", fTache).elements;
    const essai = { jour: f.jour.value, debut: f.debut.value, fin: f.fin.value };
    const ailleurs = (id) => sesTaches(id).filter((t) => t.id !== ouvert?.id && chevauchent(essai, t));
    $("[data-nombre-inscrits]").textContent = `(${inscrits.length} sur ${f.besoin.value || "?"})`;
    $("[data-inscrits]").replaceChildren(...inscrits.map((id) => el("li", {}, el("span", {}, nom(parId(id) ?? { prenom: "?", nom: "" })),
      el("button", { type: "button", className: "lien-efface", textContent: "Retirer", onclick: () => { inscrits = inscrits.filter((x) => x !== id); afficherInscrits(); } }))));
    const libres = donnees().benevoles.filter((b) => b.statut !== "absent" && !inscrits.includes(b.id)).sort((a, b) => nom(a).localeCompare(nom(b), "fr"));
    $("[data-inscrire]").replaceChildren(new Option(donnees().benevoles.length ? "Ajouter un bénévole…" : "Ajoutez d'abord des personnes", ""),
      ...libres.map((b) => new Option(`${nom(b)}, ${(DISPONIBLE[b.disponible] ?? "jours à demander").toLowerCase()}${ailleurs(b.id).length ? ", déjà pris à cette heure" : ""}`, b.id)));
    const soucis = inscrits.filter((id) => ailleurs(id).length);
    const souci = $("[data-chevauche]");
    souci.hidden = !soucis.length;
    souci.textContent = soucis.map((id) => `${nom(parId(id))} a déjà « ${ailleurs(id)[0].titre} » à cette heure.`).join(" ");
  }
  function ouvrirTache(t) {
    ouvert = t ?? {};
    const f = $("form", fTache);
    f.reset();
    $("h2", fTache).textContent = t ? t.titre : "Nouvelle tâche";
    for (const cle of ["titre", "jour", "debut", "fin", "lieu", "besoin", "responsable", "detail"]) f.elements[cle].value = t?.[cle] ?? { jour: edition() === courante ? samedi : "", besoin: 1 }[cle] ?? "";
    inscrits = [...(t?.inscrits ?? [])];
    afficherInscrits();
    preparer(fTache, t);
  }
  $("[data-inscrire]").addEventListener("change", (e) => { if (e.target.value) { inscrits.push(Number(e.target.value)); afficherInscrits(); } });
  for (const cle of ["jour", "debut", "fin", "besoin"]) $("form", fTache).elements[cle].addEventListener("change", afficherInscrits);

  // ---------- Une personne ----------
  function ouvrirBenevole(b) {
    ouvert = b ?? {};
    const f = $("form", fBenevole);
    f.reset();
    $("h2", fBenevole).textContent = b ? nom(b) : "Nouvelle personne";
    for (const cle of ["prenom", "nom", "gsm", "email", "disponible", "statut", "souhait", "note"]) f.elements[cle].value = b?.[cle] ?? (cle === "statut" ? "confirme" : "");
    const liste = b ? sesTaches(b.id) : [];
    $("[data-ses-taches]").hidden = !liste.length;
    const detail = (t) => `${jourComplet(t.jour)}, ${heures(t).toLowerCase()} : ${t.titre}${t.lieu ? `, ${t.lieu}` : ""}`;
    $("ul", fBenevole).replaceChildren(...liste.map((t) => el("li", {}, detail(t))));
    const horaire = $("[data-horaire]");
    horaire.hidden = !b?.email;
    if (b?.email) horaire.href = `mailto:${encodeURIComponent(b.email)}?subject=${encodeURIComponent("Brocante de Temploux : votre horaire")}&body=${encodeURIComponent(
      [`Bonjour ${b.prenom || b.nom},`, "Merci de nous aider ! Voici votre horaire :", liste.map((t) => `- ${detail(t)}${t.detail ? `\n  ${t.detail}` : ""}${t.responsable ? `\n  Responsable : ${t.responsable}` : ""}`).join("\n"), "À bientôt,\nLe comité de la Brocante de Temploux"].join("\n\n").replace(/\n/g, "\r\n"))}`;
    preparer(fBenevole, b);
  }

  function preparer(fenetre, existe) {
    $(".erreur", fenetre).textContent = "";
    $("[data-effacer]", fenetre).hidden = !existe;
    fenetre.showModal();
    fenetre.scrollTop = 0;
  }
  const reglerFenetre = (fenetre, enregistrer, effacer, question, dit) => {
    $("form", fenetre).addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = Object.fromEntries([...new FormData(e.target)].map(([cle, x]) => [cle, x.trim()]));
      if (await agir($("[type=submit]", fenetre), () => enregistrer({ ...(ouvert.id ? { id: ouvert.id } : { edition: edition() }), ...v }), dit[0])) fenetre.close();
    });
    $("[data-effacer]", fenetre).addEventListener("click", async (e) => {
      if (confirm(question()) && await agir(e.target, () => effacer(ouvert.id), dit[1])) fenetre.close();
    });
  };
  reglerFenetre(fTache, (v) => serveur.tache({ ...v, besoin: Number(v.besoin), inscrits }), (id) => serveur.effacerTache(id),
    () => `Effacer la tâche « ${ouvert.titre} » ? Les personnes inscrites restent dans la liste des bénévoles.`, ["Tâche enregistrée.", "Tâche effacée."]);
  reglerFenetre(fBenevole, (v) => serveur.benevole(v), (id) => serveur.effacerBenevole(id),
    () => `Effacer ${nom(ouvert)} et ses inscriptions ?`, ["Personne enregistrée.", "Personne effacée."]);

  $("[data-reprendre] button").addEventListener("click", (e) => { const de = derniereEquipe(); agir(e.target, () => serveur.reprendre(de), `Équipe de ${de} reprise. Il reste à contacter les personnes.`); });
  $("[data-nouvelle-tache]").addEventListener("click", () => ouvrirTache(null));
  $("[data-nouveau-benevole]").addEventListener("click", () => ouvrirBenevole(null));
  cherche.addEventListener("input", afficherPersonnes);
  tri.addEventListener("change", afficherPersonnes);
  $("[data-exporter-benevoles]").addEventListener("click", async () => {
    erreur.textContent = "";
    try {
      await exporter([["Nom", 18, (b) => b.nom], ["Prénom", 16, (b) => b.prenom], ["GSM", 17, (b) => b.gsm], ["E-mail", 28, (b) => b.email], ["Disponible", 18, (b) => DISPONIBLE[b.disponible]],
        ["Où on en est", 14, (b) => STATUTS[b.statut]], ["Tâches", 60, (b) => sesTaches(b.id).map((t) => `${t.titre} (${t.jour ? jourComplet(t.jour) : "jour à fixer"}, ${heures(t).toLowerCase()})`).join(" ; ")],
        ["Souhait", 40, (b) => b.souhait], ["Note du comité", 40, (b) => b.note]], choisis(), "benevoles", "Bénévoles");
    } catch (e) { console.error(e); erreur.textContent = "Le fichier Excel n'a pas pu être créé. Rechargez la page et réessayez."; }
  });

  return {
    afficher, manque, nom,
    /** Rien de personnel ne reste dans la page après la déconnexion. */
    vider: () => {
      ouvert = null; inscrits = []; cherche.value = "";
      for (const f of [fTache, fBenevole]) { $("form", f).reset(); $("h2", f).replaceChildren(); $("ul", f).replaceChildren(); }
      $("[data-inscrire]").replaceChildren(); $("[data-chevauche]").replaceChildren(); $("[data-horaire]").removeAttribute("href");
    },
  };
}
