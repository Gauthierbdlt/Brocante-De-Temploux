// Enregistre sur GitHub ce que le comité change dans administration.html. Chaque publication est une version (« commit »)
// de la branche qui a servi à construire ce site : le site en ligne écrit dans la sienne, un aperçu dans la sienne.
// Cloudflare reconstruit ensuite le site tout seul. Réglage nécessaire dans Cloudflare : GITHUB_JETON (voir ADMINISTRATION.md).
import { ouvrirBaseDuSite } from "./reservations.js";
import { estAjout, estTexte } from "./fichiers.js";
import { Refus } from "./refus.js";

const API = "https://api.github.com";
const PREFIXE = "Site : "; // reconnaît, dans l'historique, les modifications faites depuis la page
const FICHIERS_MAX = 60, IMAGE_MAX = 4_000_000, TEXTE_MAX = 400_000; // caractères
const repondre = (corps, status = 200) => Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });
const SHA = /^[0-9a-f]{40}$/;

async function lireCorps(req) {
  const brut = await req.text();
  if (brut.length > IMAGE_MAX + 1000) throw new Refus(413, "Envoi trop lourd");
  try {
    const corps = JSON.parse(brut);
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch { /* réponse ci-dessous */ }
  throw new Refus(400, "Envoi illisible");
}

async function ouvrirDepot(req, env) {
  const version = await (await env.ASSETS.fetch(new Request(new URL("/version.json", req.url)))).json();
  const { depot, branche } = version;
  if (!/^[\w.-]+\/[\w.-]+$/.test(depot ?? "") || !/^[\w./-]+$/.test(branche ?? "")) throw new Refus(503, "Le dépôt GitHub du site n'est pas indiqué");

  async function appeler(methode, chemin, corps) {
    const reponse = await fetch(`${API}/repos/${depot}/${chemin}`, {
      method: methode, body: corps && JSON.stringify(corps), signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${env.GITHUB_JETON.trim()}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "administration-du-site" },
    });
    const contenu = await reponse.json().catch(() => ({}));
    if (reponse.ok) return contenu;
    console.error(`GitHub ${methode} ${chemin} : ${reponse.status} ${contenu.message}`);
    if (reponse.status === 401) throw new Refus(503, "La clé GitHub n'est plus valable. Il faut en créer une nouvelle et la mettre dans Cloudflare.");
    if ([403, 404].includes(reponse.status)) throw new Refus(503, "La clé GitHub n'a pas le droit de modifier le site.");
    throw Object.assign(new Error(`GitHub : ${reponse.status}`), { statut: reponse.status });
  }
  const tete = async () => {
    const commit = (await appeler("GET", `git/ref/heads/${branche}`)).object.sha;
    return { commit, arbre: (await appeler("GET", `git/commits/${commit}`)).tree.sha };
  };
  /** { chemin: sha } de tous les fichiers d'une version. */
  const lister = async (arbre) => {
    const { tree, truncated } = await appeler("GET", `git/trees/${arbre}?recursive=1`);
    if (truncated) throw new Error("GitHub : liste de fichiers incomplète");
    return Object.fromEntries(tree.filter((f) => f.type === "blob").map((f) => [f.path, f.sha]));
  };
  /** Ajoute une version à la branche. GitHub refuse si quelqu'un a publié entre-temps. */
  async function enregistrer(depart, message, entrees) {
    const arbre = await appeler("POST", "git/trees", { base_tree: depart.arbre, tree: entrees.map((e) => ({ mode: "100644", type: "blob", ...e })) });
    if (arbre.sha === depart.arbre) throw new Refus(409, "Il n'y a rien à changer : le site est déjà comme ça.");
    const commit = await appeler("POST", "git/commits", { message, tree: arbre.sha, parents: [depart.commit] });
    try { await appeler("PATCH", `git/refs/heads/${branche}`, { sha: commit.sha, force: false }); } catch (e) {
      if (e.statut === 422 || e.statut === 409) throw new Refus(409, "Quelqu'un d'autre vient de publier. Attendez une minute, puis réessayez.");
      throw e;
    }
    return { commit: commit.sha, fichiers: await lister(arbre.sha) };
  }
  return { version, branche, appeler, tete, lister, enregistrer };
}

// ---------- Les actions ----------
/** Ce qui a changé sur GitHub depuis la version que montre le site : la page peut s'ouvrir pendant une mise en ligne. */
async function etat(depot, depuis) {
  const { commit, arbre } = await depot.tete();
  if (commit === depuis || !SHA.test(depuis)) return { commit, fichiers: {}, images: [] };
  const avant = await depot.lister((await depot.appeler("GET", `git/commits/${depuis}`)).tree.sha), maintenant = await depot.lister(arbre);
  const changes = Object.keys(maintenant).filter((c) => estTexte(c) && avant[c] !== maintenant[c]);
  if (changes.length > 30) throw new Refus(409, "Le site est en train de se mettre à jour. Rechargez cette page dans deux minutes.");
  const fichiers = Object.fromEntries(await Promise.all(changes.map(async (c) => {
    const { content } = await depot.appeler("GET", `git/blobs/${maintenant[c]}`);
    return [c, { sha: maintenant[c], texte: new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, "")), (x) => x.charCodeAt(0))) }];
  })));
  return { commit, fichiers, images: Object.keys(maintenant).filter((c) => estAjout(c) && !avant[c]) };
}

async function deposer(depot, corps) {
  const contenu = String(corps.contenu ?? "");
  // Le début du fichier dit ce qu'il est vraiment : JPEG, PNG ou PDF.
  if (!/^(\/9j\/|iVBORw0KGgo|JVBERi)[A-Za-z0-9+/]+=*$/.test(contenu)) throw new Refus(400, "Ce fichier n'est ni une photo JPEG ou PNG, ni un PDF");
  return { sha: (await depot.appeler("POST", "git/blobs", { content: contenu, encoding: "base64" })).sha };
}

async function publier(depot, corps) {
  const resume = String(corps.resume ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const { fichiers } = corps;
  if (!resume || !Array.isArray(fichiers) || !fichiers.length || fichiers.length > FICHIERS_MAX) throw new Refus(400, "Envoi illisible");
  const depart = await depot.tete(), presents = await depot.lister(depart.arbre);
  const entrees = fichiers.map(({ chemin, texte, avant, sha }) => {
    if (typeof chemin !== "string") throw new Refus(400, "Envoi illisible");
    if (typeof texte === "string" && estTexte(chemin) && presents[chemin]) {
      if (texte.length > TEXTE_MAX) throw new Refus(413, `Texte trop long : ${chemin}`);
      // Un en-tête « ---js » exécuterait du programme pendant la construction du site.
      if (chemin.endsWith(".md") && !texte.startsWith("---\n")) throw new Refus(400, `Page illisible : ${chemin}`);
      if (presents[chemin] !== avant) throw new Refus(409, "Quelqu'un d'autre a changé la même partie du site entre-temps. Rechargez la page, puis refaites votre modification.");
      return { path: chemin, content: texte };
    }
    if (SHA.test(sha ?? "") && estAjout(chemin)) {
      if (presents[chemin] && presents[chemin] !== sha) throw new Refus(409, `Un autre fichier porte déjà ce nom : ${chemin.split("/").pop()}`);
      return { path: chemin, sha };
    }
    throw new Refus(403, `Cette page ne peut pas changer ce fichier : ${chemin}`);
  });
  const fait = await depot.enregistrer(depart, `${PREFIXE}${resume}\n\nModifié depuis administration.html`, entrees);
  return { commit: fait.commit, sha: Object.fromEntries(entrees.map((e) => [e.path, fait.fichiers[e.path]])) };
}

async function historique(depot) {
  const commits = await depot.appeler("GET", `commits?sha=${encodeURIComponent(depot.branche)}&per_page=100`);
  return commits.filter((c) => c.commit.message.startsWith(PREFIXE)).slice(0, 30)
    .map((c) => ({ commit: c.sha, date: c.commit.committer.date, resume: c.commit.message.split("\n")[0].slice(PREFIXE.length) }));
}

/** Écrit les prix dans reglages/site.yml, d'où viennent ceux du formulaire et des pages. Ne fait rien s'ils y sont déjà. */
export async function publierPrix(req, env, tarifs) {
  if (!env.GITHUB_JETON?.trim()) throw new Refus(503, "Il manque la clé GitHub dans Cloudflare");
  const depot = await ouvrirDepot(req, env), depart = await depot.tete(), chemin = "reglages/site.yml", sha = (await depot.lister(depart.arbre))[chemin];
  const { content } = await depot.appeler("GET", `git/blobs/${sha}`);
  const avant = new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, "")), (x) => x.charCodeAt(0)));
  let remplaces = 0;
  const texte = avant.replace(/^prix:\n(?: +.*\n)+/m, (bloc) => bloc.replace(/^( +)(\w+):[ \t]*[\d.]+/gm, (ligne, marge, nom) => Object.hasOwn(tarifs, nom) ? (remplaces++, `${marge}${nom}: ${tarifs[nom]}`) : ligne));
  if (remplaces !== Object.keys(tarifs).length) throw new Refus(409, "Les prix sont introuvables dans reglages/site.yml");
  if (texte !== avant) await depot.enregistrer(depart, `${PREFIXE}Prix des stands\n\nModifié depuis comite.html`, [{ path: chemin, content: texte }]);
}

/** Remet les fichiers d'une modification comme avant elle, seulement si rien ne les a changés depuis. */
async function annuler(depot, corps) {
  if (!SHA.test(corps.commit ?? "")) throw new Refus(400, "Modification inconnue");
  const commit = await depot.appeler("GET", `git/commits/${corps.commit}`);
  if (!commit.message.startsWith(PREFIXE) || commit.parents.length !== 1) throw new Refus(403, "Cette modification ne vient pas de cette page");
  const avant = await depot.lister((await depot.appeler("GET", `git/commits/${commit.parents[0].sha}`)).tree.sha);
  const apres = await depot.lister(commit.tree.sha), depart = await depot.tete(), maintenant = await depot.lister(depart.arbre);
  // Une image ajoutée reste sur GitHub : elle ne gêne pas, et une page peut déjà s'en servir.
  const changes = Object.keys(apres).filter((c) => avant[c] && avant[c] !== apres[c]);
  if (!changes.length || changes.some((c) => !estTexte(c))) throw new Refus(409, "Il n'y a rien à annuler dans cette modification.");
  if (changes.every((c) => maintenant[c] === avant[c])) throw new Refus(409, "Cette modification est déjà annulée.");
  if (changes.some((c) => maintenant[c] !== apres[c])) throw new Refus(409, "La même partie du site a changé depuis. Annulez d'abord la modification la plus récente.");
  const resume = commit.message.split("\n")[0].slice(PREFIXE.length);
  const fait = await depot.enregistrer(depart, `${PREFIXE}annulation de « ${resume.slice(0, 90)} »\n\nModifié depuis administration.html`, changes.map((c) => ({ path: c, sha: avant[c] })));
  return { commit: fait.commit };
}

/** « chemin » est ce qui suit /api/site, par exemple /publier. */
export async function repondreSite(req, env, chemin) {
  try {
    const appel = `${req.method} ${chemin}`;
    // Sans clé GitHub, la page s'ouvre en mode essai : on peut tout toucher, rien n'est enregistré.
    if (appel === "GET /pret") return repondre({ pret: Boolean(env.GITHUB_JETON?.trim()) });
    if (!["GET /etat", "GET /historique", "POST /fichier", "POST /publier", "POST /annuler"].includes(appel)) throw new Refus(404, "Adresse inconnue");
    if (!env.GITHUB_JETON?.trim()) throw new Refus(503, "Il manque la clé GitHub dans Cloudflare");

    // Les mêmes personnes, avec la même connexion, que la page du comité.
    const base = ouvrirBaseDuSite(env);
    if (!await base.jetonValable(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "")) throw new Refus(401, "Connectez-vous");
    // Le classeur revérifie que la personne est toujours dans la liste du comité.
    if (["GET /etat", "POST /publier", "POST /annuler"].includes(appel)) await base.lister(1);

    const depot = await ouvrirDepot(req, env);
    if (appel === "GET /etat") return repondre(await etat(depot, new URL(req.url).searchParams.get("depuis") ?? ""));
    if (appel === "GET /historique") return repondre(await historique(depot));
    const corps = await lireCorps(req);
    if (appel === "POST /fichier") return repondre(await deposer(depot, corps), 201);
    return repondre(await (appel === "POST /publier" ? publier : annuler)(depot, corps));
  } catch (erreur) {
    if (erreur instanceof Refus) return repondre({ erreur: erreur.message }, erreur.code);
    console.error(erreur);
    return repondre({ erreur: "Le serveur a rencontré un problème" }, 500);
  }
}
