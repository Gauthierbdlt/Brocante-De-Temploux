// Complète le Baserow du comité : les colonnes et les tableaux qui manquent, les modèles d'e-mails et les workflows qui les envoient.
// Se lance depuis comite.html, avec le compte Baserow d'un administrateur de l'espace. Le mot de passe n'est jamais gardé.
// Rien n'est effacé : on ajoute ce qui manque. Les workflows du comité ne s'arrêtent que si la personne l'a demandé.
import { connecterCompte, ouvrirAppels } from "./base.js";
import { ANCIENS, AU_COMITE, ENVOIS, ETAPES, lignesModeles } from "./modeles-courrier.js";
import { Refus } from "./refus.js";
import { TABLEAUX } from "./tableaux.js";

const ESPACE = 161; // l'espace du comité, sauf si BASEROW_ESPACE en donne un autre
const AUTOMATISATION = "E-mails de la brocante", ANCIEN_ENVOI = "Envoi des e-mails";
/** Le workflow d'un e-mail se reconnaît à son numéro : le comité peut changer la suite du nom. */
const trouverEnvoi = (workflows, nom) => workflows?.find((w) => w.name === nom) ?? workflows?.find((w) => w.name.startsWith(nom.slice(0, 2)));
// Les noms d'avant, moins clairs : ils changent une fois, avec les étapes.
const NOMS_AVANT = ["1. Demande reçue, accusé à l'exposant", "2. Demande reçue, avis au comité", "3. Demande refusée", "4. Place attribuée et paiement", "5. Rappel de paiement", "6. Paiement reçu"];
const APPELS_MAX = 40; // un hébergeur limite le nombre d'appels : la page relance jusqu'à ce que tout soit fini

class PasFini extends Error {}

/**
 * Donne { fini, fait, autres, envois } : relancez tant que « fini » est faux. « apercu » dit ce qui manque sans rien ajouter.
 * « envois » dit quels e-mails activer ou arrêter, par exemple { paiement: true } ; « arreter » contient les numéros des workflows du comité à mettre en pause. */
export async function installer(env, { email, motDePasse, envois, arreter = [], apercu }) {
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
    if (apercu) return null;
    // Les textes des e-mails : ceux que le comité a changés restent.
    const modeles = await appeler("GET", `/database/rows/table/${tables.modeles}/?user_field_names=true&size=100`);
    const manquants = lignesModeles().filter((l) => !modeles.results.some((m) => m[TABLEAUX.modeles.champs.cle[0]] === l.cle));
    if (manquants.length) {
      await appeler("POST", `/database/rows/table/${tables.modeles}/batch/?user_field_names=true`, { items: manquants.map((l) => Object.fromEntries(Object.entries(l).map(([c, v]) => [TABLEAUX.modeles.champs[c][0], v]))) });
      fait.push("Modèles d'e-mails");
    }
    // Les textes de départ qui ont changé depuis, seulement s'ils sont encore tels quels.
    for (const [cle, anciens] of Object.entries(ANCIENS)) {
      const ligne = modeles.results.find((m) => m[TABLEAUX.modeles.champs.cle[0]] === cle), nouveaux = lignesModeles().find((l) => l.cle === cle);
      const change = Object.entries(anciens).filter(([c, v]) => ligne?.[TABLEAUX.modeles.champs[c][0]]?.trim() === v).map(([c]) => [TABLEAUX.modeles.champs[c][0], nouveaux[c]]);
      if (change.length) { await appeler("PATCH", `/database/rows/table/${tables.modeles}/${ligne.id}/?user_field_names=true`, Object.fromEntries(change)); fait.push(`Texte de l'e-mail « ${cle} »`); }
    }
    return { tables, champs };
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
    const app = await application("automation", AUTOMATISATION);
    const integrations = await appeler("GET", `/application/${app.id}/integrations/`);
    const integration = integrations.find((i) => i.type === "local_baserow") ?? await appeler("POST", `/application/${app.id}/integrations/`, { type: "local_baserow", name: "Baserow" });
    const champ = champs.courriers, base = { table_id: tables.courriers, integration_id: integration.id };
    const etat = {};
    for (const [genre, nom] of Object.entries(ENVOIS)) {
      let workflow = trouverEnvoi(app.workflows, nom);
      if (!workflow) { workflow = await appeler("POST", `/automation/${app.id}/workflows/`, { name: nom }); fait.push(`Workflow « ${nom} »`); }
      if (!actif(workflow)) await remplir(workflow, genre, champ, base);
      // Nommer les étapes ne change pas le workflow actif : aucun e-mail ne part ou ne repart pour cela.
      if (NOMS_AVANT.includes(workflow.name)) {
        await nommer(workflow, genre);
        workflow = { ...workflow, ...await appeler("PATCH", `/automation/workflows/${workflow.id}/`, { name: nom }) };
        fait.push(`Workflow « ${nom} » : nom et étapes plus clairs`);
      }
      etat[genre] = workflow;
    }
    // L'ancien workflow unique s'arrête avant que les nouveaux partent : chaque e-mail ne part qu'une fois.
    const ancien = app.workflows?.find((w) => w.name === ANCIEN_ENVOI);
    if (actif(ancien)) { await changerEtat(ancien, "paused"); fait.push(`Workflow « ${ANCIEN_ENVOI} » arrêté, remplacé par les nouveaux`); }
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
  /** Écrit en français ce que fait chaque étape d'un workflow déjà créé. Un titre écrit par le comité reste. */
  async function nommer(workflow, genre) {
    const etapes = (await appeler("GET", `/automation/workflow/${workflow.id}/nodes/`)).sort((x, y) => x.id - y.id), titres = ETAPES(genre);
    const [debut, fin] = etapes.filter((n) => n.type === "local_baserow_update_row"), de = (type) => etapes.find((n) => n.type === type);
    const paires = { depart: de("periodic"), liste: de("local_baserow_list_rows"), boucle: de("iterator"), debut, envoi: de("smtp_email"), fin };
    for (const [cle, n] of Object.entries(paires)) if (n && !n.label) await appeler("PATCH", `/automation/node/${n.id}/`, { label: titres[cle] });
  }
  /** Les étapes d'un workflow. Une étape déjà réglée n'est pas changée : le comité a pu la modifier. */
  async function remplir(workflow, genre, champ, base) {
    const reste = (await appeler("GET", `/automation/workflow/${workflow.id}/nodes/`)).sort((x, y) => x.id - y.id);
    // Les étapes se créent dans l'ordre : une installation interrompue reprend à la première qui manque.
    const titres = ETAPES(genre);
    const noeud = async (cle, type, avant, service, position = "south") => {
      const rang = reste.findIndex((n) => n.type === type);
      const deja = rang < 0 ? null : reste.splice(rang, 1)[0];
      const n = deja ?? await appeler("POST", `/automation/workflow/${workflow.id}/nodes/`, { type, ...(avant && { reference_node_id: avant.id, position, output: "" }) });
      const { interval, table_id: tableau, source, to_emails: a } = deja?.service ?? {};
      if (!(interval || tableau || source?.formula || a?.formula)) await appeler("PATCH", `/automation/node/${n.id}/`, { ...(!n.label && { label: titres[cle] }), service: { type: n.service.type, ...service } });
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

  // Les workflows du comité qui font déjà le même travail : un second e-mail partirait, et un profil réuni ou déjà créé reviendrait en double.
  const autres = applications.filter((a) => a.type === "automation" && a.name !== AUTOMATISATION).flatMap((a) => a.workflows ?? []).filter(actif).map(({ id, name }) => ({ id, nom: name }));
  try {
    const structure = await tableaux();
    if (apercu) {
      const workflows = applications.find((a) => a.type === "automation" && a.name === AUTOMATISATION)?.workflows ?? [], de = (nom) => workflows.find((w) => w.name === nom);
      for (const nom of Object.values(ENVOIS)) { const w = trouverEnvoi(workflows, nom); if (!w) fait.push(`Workflows des e-mails : ${nom}`); else if (NOMS_AVANT.includes(w.name)) fait.push(`Nom et étapes plus clairs : le workflow ${w.name.slice(0, 1)}`); }
      // Au premier passage, les e-mails qui partaient déjà restent actifs, sauf l'avis au comité.
      const etats = Object.fromEntries(Object.entries(ENVOIS).map(([genre, nom]) => [genre, trouverEnvoi(workflows, nom) ? actif(trouverEnvoi(workflows, nom)) : actif(de(ANCIEN_ENVOI)) && genre !== AU_COMITE]));
      return { fini: true, fait, autres, envois: etats };
    }
    for (const w of autres.filter((x) => arreter.includes(x.id))) { await changerEtat(w, "paused"); fait.push(`Workflow « ${w.nom} » arrêté`); }
    return { fini: true, fait, autres, envois: await automatisation(structure) };
  } catch (e) {
    if (e instanceof PasFini) return { fini: false, fait };
    throw e;
  }
}
