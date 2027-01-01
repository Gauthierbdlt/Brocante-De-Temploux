// Ce que administration.html a le droit de changer. Tout le reste (programme, compte bancaire, modèles) lui est fermé.
const REGLAGES = ["actualites", "annonce", "affiches", "dessinateurs", "edition", "evenements", "horaires", "partenaires", "photos", "plan", "site", "textes", "videos"];

/** Un fichier de texte modifiable : il doit déjà exister. */
export const estTexte = (chemin) =>
  chemin === "reglages/plan_fond.json"
  || (/^reglages\/[a-z]+\.yml$/.test(chemin) && REGLAGES.includes(chemin.slice(9, -4)))
  || /^contenu\/(fr|en|nl|newsletters)\/[a-z0-9-]+\.md$/.test(chemin);

/** Une image ou un PDF que la page peut ajouter, jamais remplacer. */
export const estAjout = (chemin) =>
  /^contenu\/images\/(affiches|photos|partenaires|dessinateurs|videos|ajouts)\/[a-z0-9][a-z0-9-]{0,80}\.(jpg|png)$/.test(chemin)
  || /^contenu\/documents\/[a-z0-9][a-z0-9-]{0,80}\.pdf$/.test(chemin);
