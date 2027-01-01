// Complète le Baserow du comité : les colonnes et les tableaux qui manquent, les modèles d'e-mails et les workflows qui les envoient.
// Se lance depuis comite.html, avec le compte Baserow d'un administrateur de l'espace. Le mot de passe n'est jamais gardé.
// Rien n'est effacé : on ajoute ce qui manque. Les workflows du comité ne s'arrêtent que si la personne l'a demandé.
import { connecterCompte, ouvrirAppels } from "./base.js";
import { ANCIENS, AU_COMITE, ENVOIS, ETAPES, lignesModeles } from "./modeles-courrier.js";
import { Refus } from "./refus.js";
import { TABLEAUX } from "./tableaux.js";

const ESPACE = 161; // l'espace du comité, sauf si BASEROW_ESPACE en donne un autre
// Les workflows définitifs ont leur propre automatisation : le comité peut effacer toutes les autres, rien ne les recrée.
const AUTOMATISATION = "E-mails de la brocante VF", ANCIENNE = "E-mails de la brocante";
/** Le workflow d'un e-mail se reconnaît à son début, « VF 1 » : le comité peut changer la suite du nom, et l'automatisation où il se trouve. */
const estEnvoi = (w, nom) => new RegExp(`^\\s*VF\\s*${nom.match(/\d+/)[0]}(?!\\d)`, "i").test(w.name);
const APPELS_MAX = 40; // un hébergeur limite le nombre d'appels : la page relance jusqu'à ce que tout soit fini

class PasFini extends Error {}

/**
 * Donne { fini, fait, autres, envois, actifs, anciens, attente } : relancez tant que « fini » est faux. « apercu » dit ce qui manque sans rien ajouter.
 * « envois » dit quels e-mails activer ou arrêter, par exemple { paiement: true } ; « arreter » contient les numéros des workflows du comité à mettre en pause ;
 * « annuler » contient les numéros des e-mails en attente qui ne doivent pas partir. « edition » est l'année en préparation. */
export async function installer(env, { edition, email, motDePasse, envois, arreter = [], annuler = [], apercu }) {
  const appels = ouvrirAppels(env);
  const compte = await connecterCompte(appels, email, motDePasse);
  const espace = Number(env.BASEROW_ESPACE) || ESPACE;
  let restants = APPELS_MAX;
  const fait = [];
  async function appeler(methode, chemin, corps) {
    if (restants-- <= 0) throw new PasFini();
    const r = await appels(methode, chemin, corps, compte);
    if (r.ok) return r.contenu;
    if ([401, 403].includes(r.code) || /PERMISSION|NOT_IN_(GROUP|WORKSPACE)|USER_NOT/.test(r.contenu?.error ?? "")) throw new Refus(403, "Ce compte n'a pas le droit de changer les tableaux de l'espace du comité. Utilisez le compte d'un administrateur de l'espace.");
    console.error(chemin, JSON.stringify(r.contenu));
    throw new Refus(502, `Baserow a refusé une étape (${r.code} ${r.contenu?.error ?? ""})`);
  }

  // ---------- Applications ----------
  const applications = await appeler("GET", `/applications/workspace/${espace}/`);
  async function application(type, nom) {
    const deja = applications.find((a) => a.type === type && a.name === nom);
    if (deja) return deja;
    const creee = await appeler("POST", `/applications/workspace/${espace}/`, { type, name: nom });
    fait.push(nom);
    return creee;
  }

  // ---------- Tableaux ----------
  const options = ({ choix, vers, unique, deja, completer, ...type }, tables) => ({
    ...type,
    ...(choix && { select_options: Object.values(choix).map(couleur) }),
    ...(vers && { link_row_table_id: tables[vers] }),
    ...(unique && { field_constraints: [{ type_name: "unique_with_empty" }] }),
  });
  const couleur = (value, i) => ({ value, color: ["light-blue", "light-green", "light-orange", "light-red", "light-gray", "light-purple"][i % 6] });
  /** La base du comité : celle qui contient déjà ses tableaux d'origine. On n'en crée jamais une autre. */
  function trouverBase() {
    const origine = Object.values(TABLEAUX).filter((t) => t.deja).map((t) => t.nom);
    const bases = applications.filter((a) => a.type === "database" && origine.every((nom) => a.tables.some((t) => t.name === nom)));
    if (!bases.length) throw new Refus(409, `Aucune base de cet espace ne contient les tableaux ${origine.join(", ")}`);
    if (bases.length > 1) throw new Refus(409, `Plusieurs bases contiennent les tableaux ${origine.join(", ")}. Gardez-en une seule`);
    return bases[0];
  }
  async function tableaux() {
    const base = trouverBase(), tables = {}, champs = {};
    for (const [code, { nom, champs: voulus }] of Object.entries(TABLEAUX)) {
      const colonnes = Object.entries(voulus).filter(([, [titre]]) => titre);
      let table = base.tables.find((t) => t.name === nom);
      if (!table) {
        fait.push(`Tableau « ${nom} »`);
        if (apercu) continue;
        table = await appeler("POST", `/database/tables/database/${base.id}/`, { name: nom, data: [[colonnes[0][1][0]]], first_row_header: true });
      }
      tables[code] = table.id;
      const presentes = await appeler("GET", `/database/fields/table/${table.id}/`);
      champs[code] = {};
      for (const [cle, [titre, type]] of colonnes) {
        let champ = presentes.find((c) => c.name === titre);
        if (!champ && type.deja) throw new Refus(409, `La colonne ${titre} du tableau « ${nom} » n'existe plus. Remettez son nom d'origine dans Baserow`);
        if (!champ) {
          fait.push(`${nom} : colonne ${titre}`);
          if (!apercu) champ = await appeler("POST", `/database/fields/table/${table.id}/`, { name: titre, ...options(type, tables), ...(type.vers && { has_related_field: true, link_row_has_related_field: true }) });
        } else if (type.completer) {
          const manquants = Object.values(type.choix).filter((v) => !champ.select_options.some((o) => o.value === v));
          if (manquants.length) {
            fait.push(`${nom} : choix « ${manquants.join(" », « ")} » dans ${titre}`);
            // Les choix d'origine gardent leur identifiant : les lignes qui les utilisent ne changent pas.
            if (!apercu) await appeler("PATCH", `/database/fields/${champ.id}/`, { select_options: [...champ.select_options, ...manquants.map(couleur)] });
          }
        } else if (type.unique && !apercu && !champ.field_constraints?.length) await appeler("PATCH", `/database/fields/${champ.id}/`, { field_constraints: [{ type_name: "unique_with_empty" }] });
        champs[code][cle] = champ;
      }
    }
    for (const code of Object.keys(champs)) if (TABLEAUX[code].parAnnee) await parAnnee(code, tables[code], champs[code]);
    if (apercu) return null;
    // Les textes des e-mails : ceux que le comité a changés restent.
    const modeles = await appeler("GET", `/database/rows/table/${tables.modeles}/?user_field_names=true&size=100`);
    const manquants = lignesModeles().filter((l) => !modeles.results.some((m) => m[TABLEAUX.modeles.champs.cle[0]] === l.cle));
    if (manquants.length) {
      await appeler("POST", `/database/rows/table/${tables.modeles}/batch/?user_field_names=true`, { items: manquants.map((l) => Object.fromEntries(Object.entries(l).map(([c, v]) => [TABLEAUX.modeles.champs[c][0], v]))) });
      fait.push("Modèles d'e-mails");
    }
    // Le titre et la photo se sont ajoutés après les textes. Sans titre, la ligne n'a pas encore été remplie.
    const [titre, ...plus] = ["titre_fr", "titre_en", "titre_nl", "photo"].map((c) => [c, TABLEAUX.modeles.champs[c][0]]);
    const vides = modeles.results.flatMap((m) => { const depart = !m[titre[1]] && lignesModeles().find((l) => l.cle === m[TABLEAUX.modeles.champs.cle[0]]); return depart ? [{ id: m.id, ...Object.fromEntries([titre, ...plus].map(([c, nom]) => [nom, depart[c]])) }] : []; });
    if (vides.length) await appeler("PATCH", `/database/rows/table/${tables.modeles}/batch/?user_field_names=true`, { items: vides });
    // Les textes de départ qui ont changé depuis, seulement s'ils sont encore tels quels.
    for (const [cle, anciens] of Object.entries(ANCIENS)) {
      const ligne = modeles.results.find((m) => m[TABLEAUX.modeles.champs.cle[0]] === cle), nouveaux = lignesModeles().find((l) => l.cle === cle);
      const change = Object.entries(anciens).filter(([c, v]) => ligne?.[TABLEAUX.modeles.champs[c][0]]?.trim() === v).map(([c]) => [TABLEAUX.modeles.champs[c][0], nouveaux[c]]);
      if (change.length) { await appeler("PATCH", `/database/rows/table/${tables.modeles}/${ligne.id}/?user_field_names=true`, Object.fromEntries(change)); fait.push(`Texte de l'e-mail « ${cle} »`); }
    }
    return { tables, champs };
  }

  /**
   * Sépare les années d'un tableau : chaque ligne reçoit son année si elle n'en a pas, une nouvelle ligne prend celle en préparation,
   * et une vue « Demandes 2027 » ne montre que cette édition-là. Les vues des années passées restent.
   */
  async function parAnnee(code, table, champs) {
    const { nom, champs: voulus, sansAnnee } = TABLEAUX[code], colonne = champs.edition, titre = `${nom} ${edition}`;
    if (colonne) {
      const source = { demandes: "recue_le", taches: "jour" }[code], lignes = `/database/rows/table/${table}/`, sans = `filter__${encodeURIComponent(colonne.name)}__empty=true`;
      for (;;) {
        const { results, count } = await appeler("GET", `${lignes}?user_field_names=true&size=200&${sans}`);
        if (!count) break;
        if (apercu) { fait.push(`${nom} : l'année de ${count} ligne(s) qui n'en ont pas`); break; }
        await appeler("PATCH", `${lignes}batch/?user_field_names=true`, { items: results.map((l) => ({ id: l.id, [colonne.name]: sansAnnee?.({ [source]: l[voulus[source][0]] }) ?? edition })) });
        fait.push(`${nom} : année écrite dans ${results.length} ligne(s)`);
      }
      if (!apercu && Number(colonne.number_default) !== edition) await appeler("PATCH", `/database/fields/${colonne.id}/`, { number_default: edition });
    }
    const vue = (await appeler("GET", `/database/views/table/${table}/?include=filters`)).find((v) => v.name.trim() === titre);
    if (!vue) fait.push(`${nom} : vue « ${titre} »`);
    if (apercu || vue?.filters.length) return;
    const { id } = vue ?? await appeler("POST", `/database/views/table/${table}/`, { type: "grid", name: titre });
    await appeler("POST", `/database/views/${id}/filters/`, { field: colonne.id, type: "equal", value: String(edition) });
  }

  /** Les e-mails qui partiraient dès l'activation : { id, genre, a }. */
  async function enAttente() {
    const { nom, champs } = TABLEAUX.courriers, table = trouverBase().tables.find((t) => t.name === nom), hier = Date.now() - 864e5;
    if (!table) return [];
    const { results } = await appeler("GET", `/database/rows/table/${table.id}/?user_field_names=true&size=200&order_by=${encodeURIComponent(`-${champs.cree_le[0]}`)}`);
    return results.map((l) => ({ id: l.id, genre: l[champs.genre[0]], a: l[champs.a[0]], statut: l[champs.statut[0]]?.value, quand: new Date(l[champs.cree_le[0]]).getTime() }))
      .filter((l) => l.genre === AU_COMITE ? !l.statut && l.quand > hier : l.statut === champs.statut[1].choix.a_envoyer).map(({ id, genre, a }) => ({ id, genre, a }));
  }

  // ---------- Les workflows des e-mails ----------
  // Un workflow par e-mail (ENVOIS). Toutes les deux minutes, chacun prend les vingt plus anciens e-mails « À envoyer » de son type
  // dans le tableau « E-mails » et les envoie un par un. Il ne part pas à chaque ligne ajoutée : Baserow s'arrête
  // à 30 départs par 5 minutes, et les centaines de demandes de paiement de fin mai seraient perdues.
  // Un e-mail resté « Envoi en cours » a été refusé par la boîte : la page du comité le signale.
  const formule = (texte) => ({ formula: texte, mode: "simple" });
  const actif = (w) => w?.state === "live";
  const changerEtat = (w, state) => appeler("PATCH", `/automation/workflows/${w.id}/`, { state });
  /** Baserow publie un seul workflow à la fois : on attend la fin avant le suivant. */
  async function publier(w) {
    let travail = await appeler("POST", `/automation/workflows/${w.id}/publish/async/`);
    while (!["finished", "failed", "cancelled"].includes(travail.state)) {
      await new Promise((ok) => setTimeout(ok, 700));
      travail = await appeler("GET", `/jobs/${travail.id}/`);
    }
    if (travail.state !== "finished") throw new Refus(502, `Baserow n'a pas pu activer « ${w.name} »`);
  }
  async function automatisation({ tables, champs }) {
    const champ = champs.courriers, integrations = {};
    // Chaque automatisation a sa propre liaison avec les tableaux.
    const base = async (app) => {
      integrations[app] ??= (await appeler("GET", `/application/${app}/integrations/`)).find((i) => i.type === "local_baserow") ?? await appeler("POST", `/application/${app}/integrations/`, { type: "local_baserow", name: "Baserow" });
      return { table_id: tables.courriers, integration_id: integrations[app].id };
    };
    const etat = {};
    let accueil;
    for (const [genre, nom] of Object.entries(ENVOIS)) {
      let workflow = envoisTrouves[genre];
      if (!workflow) {
        // Celui qui manque rejoint les autres, même si le comité a renommé leur automatisation.
        accueil ??= Object.values(envoisTrouves).find(Boolean)?.app ?? (await application("automation", AUTOMATISATION)).id;
        workflow = { ...await appeler("POST", `/automation/${accueil}/workflows/`, { name: nom }), app: accueil };
        fait.push(`Workflow « ${nom} »`);
      }
      if (!actif(workflow)) await remplir(workflow, genre, champ, await base(workflow.app));
      etat[genre] = workflow;
    }
    // Les anciens workflows du site s'arrêtent avant que les nouveaux partent : chaque e-mail ne part qu'une fois.
    for (const w of anciens.filter(actif)) { await changerEtat(w, "paused"); fait.push(`Workflow « ${w.name} » arrêté, remplacé par les VF`); }
    // Seulement ceux que la personne a vus dans la liste, et qui attendent encore.
    const inutiles = annuler.length ? (await enAttente()).filter((m) => annuler.includes(m.id)) : [];
    if (inutiles.length) {
      await appeler("PATCH", `/database/rows/table/${tables.courriers}/batch/?user_field_names=true`, { items: inutiles.map(({ id }) => ({ id, [champ.statut.name]: "Annulé" })) });
      fait.push(`${inutiles.length} e-mail(s) en attente annulé(s)`);
    }
    // Publier fait partir de vrais e-mails : seulement ceux que la personne a cochés.
    const envoi = {};
    for (const [genre, w] of Object.entries(etat)) {
      const voulu = envois?.[genre] ?? actif(w);
      if (voulu && !actif(w)) { await publier(w); fait.push(`« ${ENVOIS[genre]} » activé`); }
      if (!voulu && actif(w)) { await changerEtat(w, "paused"); fait.push(`« ${ENVOIS[genre]} » arrêté`); }
      envoi[genre] = voulu;
    }
    return envoi;
  }
  /** Les étapes d'un workflow. Une étape déjà réglée n'est pas changée : le comité a pu la modifier. */
  async function remplir(workflow, genre, champ, base) {
    const reste = (await appeler("GET", `/automation/workflow/${workflow.id}/nodes/`)).sort((x, y) => x.id - y.id);
    // Les étapes se créent dans l'ordre : une installation interrompue reprend à la première qui manque.
    const noeud = async (cle, type, avant, service, position = "south") => {
      const rang = reste.findIndex((n) => n.type === type);
      const deja = rang < 0 ? null : reste.splice(rang, 1)[0];
      const n = deja ?? await appeler("POST", `/automation/workflow/${workflow.id}/nodes/`, { type, ...(avant && { reference_node_id: avant.id, position, output: "" }) });
      const { interval, table_id: tableau, source, to_emails: a } = deja?.service ?? {};
      if (!(interval || tableau || source?.formula || a?.formula)) await appeler("PATCH", `/automation/node/${n.id}/`, { label: ETAPES[cle], service: { type: n.service.type, ...service } });
      return n;
    };
    const depart = await noeud("depart", "periodic", null, { interval: "MINUTE", minute: 2, timezone: "Europe/Brussels" });
    const liste = await noeud("liste", "local_baserow_list_rows", depart, {
      ...base, default_result_count: 20, filter_type: "AND", filters: [
        { field: champ.genre.id, type: "equal", value: formule(`'${genre}'`) },
        // L'avis au comité n'a pas de statut, et seuls ceux des dernières 24 heures partent.
        ...(genre === AU_COMITE ? [{ field: champ.statut.id, type: "empty", value: formule("''") }, { field: champ.cree_le.id, type: "date_is_on_or_after", value: formule("'Europe/Brussels?1?nr_days_ago'") }]
          : [{ field: champ.statut.id, type: "single_select_equal", value: formule(`'${champ.statut.select_options.find((o) => o.value === "À envoyer").id}'`) }]),
      ],
    });
    const boucle = await noeud("boucle", "iterator", liste, { source: formule(`get('previous_node.${liste.id}')`) });
    // Dans une boucle, Baserow désigne les colonnes par leur nom : les renommer arrêterait les envois.
    const valeur = (cle) => formule(`get('current_iteration.${boucle.id}.item.${cle}')`);
    const statut = (nom) => ({ ...base, row_id: valeur("id"), field_mappings: [{ field_id: champ.statut.id, value: formule(`'${nom}'`), enabled: true }] });
    const debut = await noeud("debut", "local_baserow_update_row", boucle, statut("Envoi en cours"), "child");
    const envoi = await noeud("envoi", "smtp_email", debut, { use_instance_smtp_settings: true, to_emails: valeur(champ.a.name), subject: valeur(champ.objet.name), body: valeur(champ.message.name), body_type: "html" });
    await noeud("fin", "local_baserow_update_row", envoi, statut("Envoyé"));
  }

  const workflows = applications.filter((a) => a.type === "automation").flatMap((a) => (a.workflows ?? []).map((w) => ({ ...w, app: a.id, dans: a.name })));
  // Le workflow de chaque e-mail, où qu'il soit : d'abord celui qui est actif, puis celui de l'automatisation d'origine.
  const rang = (w) => (actif(w) ? 2 : 0) + (w.dans === AUTOMATISATION ? 1 : 0);
  const envoisTrouves = Object.fromEntries(Object.entries(ENVOIS).map(([genre, nom]) => [genre, workflows.filter((w) => estEnvoi(w, nom)).sort((a, b) => rang(b) - rang(a))[0]]));
  const restes = workflows.filter((w) => !Object.values(envoisTrouves).includes(w));
  const anciens = restes.filter((w) => w.dans === ANCIENNE);
  // Les workflows du comité qui font déjà le même travail : un second e-mail partirait, et un profil réuni ou déjà créé reviendrait en double.
  const autres = restes.filter((w) => w.dans !== ANCIENNE && actif(w)).map(({ id, name, dans }) => ({ id, nom: `${name} (dans « ${dans} »)` }));
  try {
    const structure = await tableaux();
    if (apercu) {
      for (const [genre, nom] of Object.entries(ENVOIS)) if (!envoisTrouves[genre]) fait.push(`Workflows des e-mails : ${nom}`);
      // Au premier passage, tous les e-mails sont cochés.
      const etats = Object.fromEntries(Object.entries(envoisTrouves).map(([genre, w]) => [genre, w ? actif(w) : true]));
      const actifs = Object.keys(ENVOIS).filter((genre) => actif(envoisTrouves[genre]));
      return { fini: true, fait, autres, envois: etats, actifs, anciens: anciens.filter(actif).map((w) => w.name), attente: await enAttente() };
    }
    for (const w of autres.filter((x) => arreter.includes(x.id))) { await changerEtat(w, "paused"); fait.push(`Workflow « ${w.nom} » arrêté`); }
    return { fini: true, fait, autres, envois: await automatisation(structure) };
  } catch (e) {
    if (e instanceof PasFini) return { fini: false, fait };
    throw e;
  }
}
