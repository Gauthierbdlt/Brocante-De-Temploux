// Les fichiers du site, lus et réécrits sans perdre leurs commentaires. Aucun affichage ici : voir administration.js.
import { isCollection, isMap, isScalar, isSeq, parseDocument, visit } from "./yaml/index.js";

const OPTIONS = { lineWidth: 0 };
/** Ce que l'éditeur écrit dans un élément tout neuf. Rien de tout cela ne doit être publié. */
export const EXEMPLES = ["Nouveau titre", "Écrivez votre texte ici"];
const CLES_IMAGE = ["image", "photo", "logo"];
export const estImage = (cle) => CLES_IMAGE.includes(cle) || /_(photo|image)$|^image_(accueil|pied)$/.test(cle);
/** Garde l'écriture habituelle des fichiers : [a, b] et non [ a, b ]. */
const enTexte = (doc) => doc.toString(OPTIONS).replace(/\[ ([^[\]"']*) \]/g, "[$1]");

class Fichier {
  constructor(chemin, { texte, sha }) { this.chemin = chemin; this.publie(texte, sha); }
  publie(texte, sha) {
    Object.assign(this, { origine: texte, sha });
    this.analyser(texte);
    this.depart = this.texte; // l'écriture peut différer un peu de l'original : seul un vrai changement compte
  }
  /** Remplace tout le contenu, sans le considérer comme publié : sert à revenir en arrière. */
  analyser(texte) {
    Object.assign(this, { doc: null, donnees: null, corps: "" });
    if (this.chemin.endsWith(".json")) this.donnees = JSON.parse(texte);
    else if (this.chemin.endsWith(".md")) {
      const [, tete, corps] = /^---\n([\s\S]*?\n)---\n?([\s\S]*)$/.exec(texte) ?? [];
      if (tete === undefined) throw new Error(`Page illisible : ${this.chemin}`);
      this.doc = parseDocument(tete);
      this.corps = corps;
    } else this.doc = parseDocument(texte);
  }
  get texte() {
    if (this.donnees) return `${JSON.stringify(this.donnees, null, 1)}\n`;
    return this.chemin.endsWith(".md") ? `---\n${enTexte(this.doc)}---\n${this.corps}` : enTexte(this.doc);
  }
  get change() { return this.texte !== this.depart; }

  /** lire("prix", "un_jour") : une valeur, une liste ou un objet ordinaire. */
  lire(...cle) {
    const v = cle.length ? this.doc.getIn(cle) : this.doc.contents;
    return isCollection(v) || isScalar(v) ? v.toJS(this.doc) : v;
  }
  /** La même valeur, telle qu'elle était à la dernière publication. */
  lireDepart(...cle) { return new Fichier(this.chemin, { texte: this.depart }).lire(...cle); }
  /** Une valeur vide retire la ligne, sauf avec « garder ». */
  ecrire(cle, valeur, garder = false) {
    const avant = this.doc.getIn(cle);
    if (!garder && (valeur === "" || valeur == null)) { if (avant !== undefined) this.doc.deleteIn(cle); return; }
    const parent = cle.slice(0, -1);
    if (parent.length && !isCollection(this.doc.getIn(parent))) this.doc.setIn(parent, this.doc.createNode({}, { flow: this.doc.getIn(cle.slice(0, -2))?.flow === true }));
    if (typeof valeur === "object") return this.doc.setIn(cle, this.doc.createNode(valeur, { flow: isCollection(avant) ? avant.flow === true : true }));
    // Les textes écrits sur plusieurs lignes finissent par un retour à la ligne.
    this.doc.setIn(cle, typeof avant === "string" && avant.endsWith("\n") && !valeur.endsWith("\n") ? `${valeur}\n` : valeur);
  }
  liste(cle) { return cle.length ? this.doc.getIn(cle) : this.doc.contents; }
  ajouter(cle, objet, auDebut = false) {
    const liste = this.liste(cle), compact = liste.items[0]?.flow === true;
    if (!liste.items.length) liste.flow = false;
    const noeud = this.doc.createNode(objet, { flow: compact });
    if (auDebut) liste.items.unshift(noeud); else liste.items.push(noeud);
  }
  inserer(cle, rang, objet) {
    this.ajouter(cle, objet);
    const { items } = this.liste(cle);
    items.splice(rang, 0, items.pop());
  }
  retirer(cle, rang) { this.liste(cle).items.splice(rang, 1); }
  deplacer(cle, rang, pas) {
    const { items } = this.liste(cle);
    if (rang + pas < 0 || rang + pas >= items.length) return;
    items.splice(rang + pas, 0, ...items.splice(rang, 1));
  }

  /** Les images de ce fichier : { image, texte } ; « texte » décrit la photo, s'il y a une place pour l'écrire. */
  images() {
    const trouvees = [];
    this.chaqueImage((image, texte) => { trouvees.push({ image, texte }); });
    return trouvees;
  }
  /** Remplace une image partout dans ce fichier, et sa description quand il y en a une. */
  remplacerImage(ancienne, nouvelle, description) {
    this.chaqueImage((image) => image === ancienne ? { image: nouvelle, texte: description } : null);
  }
  chaqueImage(faire) {
    if (this.doc) visit(this.doc, { Map: (_, map) => {
      for (const { key, value } of map.items) {
        const cle = String(key?.value ?? key);
        if (!estImage(cle) || !isScalar(value) || !/^[\w./ -]+\.(jpe?g|png|svg|webp)$/i.test(value.value)) continue;
        // « image » et « image_texte », ou dans une galerie « image » et « texte » (ailleurs, « texte » est un vrai texte).
        const soeur = map.has(`${cle}_texte`) ? `${cle}_texte` : map.has("texte") && !map.has("titre") ? "texte" : "";
        const suite = faire(value.value, soeur ? map.get(soeur) : undefined);
        if (!suite) continue;
        value.value = suite.image;
        if (soeur && suite.texte) map.set(soeur, suite.texte);
      }
    } });
    this.corps = this.corps.replace(/!\[([^\]]*)\]\(images\/([^)\s]+)\)/g, (tout, texte, image) => {
      const suite = faire(image, texte);
      return suite ? `![${suite.texte || texte}](images/${suite.image})` : tout;
    });
  }
}

export function ouvrirContenu(sources) {
  const fichiers = new Map(Object.entries(sources.fichiers).map(([chemin, f]) => [chemin, new Fichier(chemin, f)]));
  const images = new Set(sources.images), documents = new Set(sources.documents);
  const nouveaux = new Map(); // « contenu/images/affiches/2027.jpg » : { fichier, url, sha }
  const contenu = {
    images, documents, nouveaux,
    fichier: (chemin) => fichiers.get(chemin),
    tous: () => [...fichiers.values()],
    changes: () => [...fichiers.values()].filter((f) => f.change),
    /** L'adresse d'une image pour l'afficher, même si elle n'est pas encore en ligne. */
    url: (image) => nouveaux.get(`contenu/images/${image}`)?.url ?? `images/${encodeURI(image)}`,
    /** Garde un fichier choisi sur l'ordinateur, sous un nom libre. Donne ce nom, sans le dossier. */
    garder(dossier, nom, extension, fichier) {
      const base = nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "photo";
      const pris = (n) => dossier === "documents" ? documents.has(n) : images.has(`${dossier}/${n}`);
      let libre = `${base}.${extension}`;
      for (let n = 2; pris(libre); n++) libre = `${base}-${n}.${extension}`;
      nouveaux.set(dossier === "documents" ? `contenu/documents/${libre}` : `contenu/images/${dossier}/${libre}`, { fichier, url: URL.createObjectURL(fichier) });
      if (dossier === "documents") documents.add(libre); else images.add(`${dossier}/${libre}`);
      return libre;
    },
    /** Les fichiers ajoutés dont un texte modifié se sert vraiment. */
    ajouts: () => {
      const textes = contenu.changes().map((f) => f.texte).join("\n");
      return [...nouveaux].filter(([chemin, n]) => !n.enLigne && textes.includes(chemin.split("/").pop())).map(([chemin, n]) => ({ chemin, ...n, noter: n }));
    },
    recevoir(chemin, { texte, sha }) {
      if (fichiers.has(chemin)) fichiers.get(chemin).publie(texte, sha); else fichiers.set(chemin, new Fichier(chemin, { texte, sha }));
    },
    /** L'état des modifications en cours, et le retour à cet état. */
    photographier: () => new Map(contenu.changes().map((f) => [f, f.texte])),
    remettre(etat) {
      for (const f of new Set([...contenu.changes(), ...etat.keys()])) { const voulu = etat.get(f) ?? f.depart; if (f.texte !== voulu) f.analyser(voulu); }
    },
    abandonner() { for (const f of contenu.changes()) f.publie(f.origine, f.sha); },
  };
  return contenu;
}

/** Ce qui empêcherait le site de se construire, ou laisserait un trou. pages : les adresses qui existent. */
export function verifier(contenu, pages) {
  const soucis = [];
  const f = (nom) => contenu.fichier(`reglages/${nom}.yml`);
  const dire = (vue, texte, chemin) => { if (!soucis.some((s) => s.texte === texte)) soucis.push({ vue, texte, chemin }); };
  const jour = (v) => /^20\d\d-\d\d-\d\d$/.test(v ?? "") && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v);
  const vide = (v) => !String(v ?? "").trim();

  const e = f("edition").lire();
  if (!Number.isInteger(e.numero)) dire("dates", "Le numéro de l'édition manque.");
  for (const [i, x] of [e, ...e.suivantes ?? []].entries()) {
    if (!jour(x.samedi) || !jour(x.dimanche) || x.dimanche <= x.samedi) dire("dates", i ? `Édition suivante ${i} : le dimanche doit venir après le samedi.` : "Prochaine édition : le dimanche doit venir après le samedi.");
  }
  for (const x of f("evenements").lire() ?? []) {
    if (vide(x.titre?.fr)) dire("evenements", "Un évènement n'a pas de titre.");
    if (!jour(x.date)) dire("evenements", `La date manque : ${x.titre?.fr ?? "évènement sans titre"}.`);
    if (x.fin && !x.debut) dire("evenements", `L'heure de début manque : ${x.titre?.fr}.`);
  }
  const annonce = f("annonce").lire();
  if (annonce.active && vide(annonce.texte?.fr)) dire("annonce", "L'annonce est allumée, mais son texte est vide.");
  for (const x of f("actualites").lire() ?? []) {
    if (vide(x.titre?.fr ?? x.titre)) dire("actualites", "Une actualité n'a pas de titre.");
    if (!jour(x.date)) dire("actualites", "Une actualité n'a pas de date.");
  }
  for (const [nom, liste] of Object.entries(f("horaires").lire())) for (const x of liste) {
    if (vide(x.titre?.fr ?? x.titre)) dire("horaires", `Une activité du ${nom} n'a pas de titre.`);
    if (!x.debut && vide(x.quand?.fr)) dire("horaires", `L'heure manque : ${x.titre?.fr ?? x.titre}, ${nom}.`);
  }
  if (contenu.changes().some((x) => x.chemin.endsWith("textes.yml"))) for (const [nom, v] of Object.entries(f("textes").lire())) if (nom !== "note_dessinateurs" && vide(v?.fr ?? v)) dire("page", "Un petit texte du site est vide.");
  for (const x of f("affiches").lire()) if (!x.annee || vide(x.image)) dire("affiches", "Une affiche n'a pas d'année ou pas d'image.");
  for (const x of f("photos").lire()) if (vide(x.texte)) dire("photos", "Une photo n'a pas de description.");
  for (const x of f("partenaires").lire()) if (vide(x.nom) || vide(x.logo)) dire("partenaires", "Un partenaire n'a pas de nom ou pas de logo.");
  for (const x of f("dessinateurs").lire()) if (vide(x.nom) || vide(x.photo)) dire("dessinateurs", "Un dessinateur n'a pas de nom ou pas de photo.");
  const site = f("site").lire();
  for (const nom of ["association", "rue", "code_postal", "localite", "telephone", "facebook"]) if (vide(site[nom])) dire("infos", "Une information de contact est vide.");
  for (const nom of ["adresse_general", "adresse_reservation"]) if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site[nom] ?? "")) dire("infos", "Une adresse e-mail n'est pas complète.");
  if ([...Object.values(site.prix), ...Object.values(site.chiffres)].some((n) => !(typeof n === "number" && n >= 0))) dire("infos", "Un prix ou un chiffre manque.");
  const plan = f("plan").lire(), { circuits } = contenu.fichier("reglages/plan_fond.json").donnees;
  for (const l of plan.lieux) for (const p of l.points) if (vide(p.titre?.fr)) dire("lieux", `Un point « ${l.titre.fr} » n'a pas de nom.`);
  for (const z of Object.keys(circuits)) if (vide(plan.zones[z]?.rue) || vide(plan.zones[z]?.limites?.fr)) dire("zones", `Zone ${z} : la rue ou les limites manquent.`);

  // Un lien cassé, une image absente ou un mot inconnu entre accolades arrêtent la construction du site.
  const existe = (lien) => pages.has(lien) || (lien.startsWith("documents/") && contenu.documents.has(lien.slice(10))) || (lien.startsWith("images/") && contenu.images.has(lien.slice(7)));
  for (const x of contenu.changes()) {
    if (!x.doc) continue;
    const vue = x.chemin.startsWith("contenu/") ? "pages" : x.chemin.slice(9, -4), ou = x.chemin.startsWith("contenu/") ? ` (${x.lire("menu") ?? x.lire("titre")})` : "";
    const liens = [...x.texte.matchAll(/\]\(([^)\s]+)[^)]*\)/g)].map((m) => m[1]);
    visit(x.doc, { Pair: (_, p) => { if (String(p.key?.value) === "lien" && p.value?.value) liens.push(String(p.value.value)); } });
    for (const lien of liens) {
      const cible = decodeURI(lien.replace(/[#?].*$/, ""));
      if (cible && !/^(https?:|mailto:|tel:)/.test(cible) && !existe(cible)) dire(vue, `Ce lien ne mène nulle part : ${lien}${ou}. Un lien vers un autre site commence par https://`, x.chemin);
    }
    const exemple = EXEMPLES.find((t) => x.texte.includes(t) && !x.depart.includes(t));
    if (exemple) dire(vue, `« ${exemple} » est un texte d'exemple : remplacez-le ou retirez-le${ou}.`, x.chemin);
    if (x.chemin.startsWith("contenu/")) {
      const connus = /^(adresse_general|adresse_reservation|prix_(chapiteau_)?(un_jour|deux_jours)|dates|jours|annee|numero|vendredi|samedi|dimanche)$/i;
      for (const [, mot] of x.texte.matchAll(/\{([\p{L}_]+)\}/gu)) if (!connus.test(mot)) dire(vue, `Mot inconnu entre accolades : {${mot}}${ou}.`, x.chemin);
      if (vide(x.lire("titre"))) dire(vue, `Une page n'a plus de titre : ${x.chemin.split("/").pop()}.`, x.chemin);
      // Dans ces listes, chaque élément est une image.
      for (const cle of [["galerie"], ["chine"], ["choix"], ["envol", "photos"], ["envol", "hublots"]]) {
        const liste = x.lire(...cle);
        if (Array.isArray(liste) && liste.some((i) => vide(i.image))) dire(vue, `Une photo manque${ou}.`, x.chemin);
      }
      for (const cle of ["fiches", "cartes", "choix", "deroule"]) if (x.lire(cle)?.some?.((i) => vide(i.titre))) dire(vue, `Un élément n'a pas de titre${ou}.`, x.chemin);
    }
  }
  return soucis;
}
export { isMap, isSeq };
