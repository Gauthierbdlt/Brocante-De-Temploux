// Le seul fichier du site qui parle au serveur des réservations. Ce que chaque adresse reçoit et répond : RESERVATIONS.md.
export function ouvrirServeur(adresse) {
  const base = adresse.replace(/\/$/, "");
  let jeton = "";
  const appeler = async (methode, chemin, corps) => {
    const reponse = await fetch(base + chemin, {
      method: methode,
      headers: { ...(corps && { "Content-Type": "application/json" }), ...(jeton && { Authorization: `Bearer ${jeton}` }) },
      body: corps && JSON.stringify(corps),
    });
    const contenu = await reponse.json().catch(() => ({}));
    if (!reponse.ok) throw Object.assign(new Error(contenu.erreur || `Erreur ${reponse.status}`), { code: reponse.status });
    return contenu;
  };
  const une = (numero) => `/demandes/${encodeURIComponent(numero)}`;
  return {
    // Exposants
    deposer: (demande) => appeler("POST", "/demandes", demande),
    envoyerPdf: async (numero, reference, fichier) =>
      (await appeler("POST", `${une(numero)}/envoi`, { reference, pdf: await enBase64(fichier) })).envoye,
    // Comité
    connecter: async (email, motDePasse) => (jeton = (await appeler("POST", "/connexion", { email, mot_de_passe: motDePasse })).jeton),
    reprendre: (ancienJeton) => (jeton = ancienJeton),
    lister: () => appeler("GET", "/demandes"),
    modifier: (numero, changements) => appeler("PATCH", une(numero), changements),
    supprimer: (numero) => appeler("DELETE", une(numero)),
  };
}

const enBase64 = (fichier) => new Promise((ok, non) => {
  const lecteur = new FileReader();
  lecteur.onload = () => ok(lecteur.result.split(",")[1]);
  lecteur.onerror = () => non(lecteur.error);
  lecteur.readAsDataURL(fichier);
});
