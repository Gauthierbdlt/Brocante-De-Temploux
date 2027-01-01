// Le seul fichier du site qui parle au serveur des réservations. Ce que chaque adresse reçoit et répond : RESERVATIONS.md.
/** « adresse » est celle du serveur, ou une fonction qui répond à sa place : la version d'essai (exemples.js). */
export function ouvrirServeur(adresse) {
  let jeton = "";
  const envoyer = typeof adresse === "function" ? adresse : (chemin, options) => fetch(adresse.replace(/\/$/, "") + chemin, options);
  const appeler = async (methode, chemin, corps) => {
    const reponse = await envoyer(chemin, {
      method: methode,
      headers: { ...(corps && { "Content-Type": corps instanceof Blob ? corps.type : "application/json" }), ...(jeton && { Authorization: `Bearer ${jeton}` }) },
      body: corps instanceof Blob ? corps : corps && JSON.stringify(corps),
    });
    const contenu = await reponse.json().catch(() => ({}));
    if (!reponse.ok) throw Object.assign(new Error(contenu.erreur || `Erreur ${reponse.status}`), { code: reponse.status });
    return contenu;
  };
  /** Le serveur ne répond pas toujours du premier coup. Refaire le même envoi est sans danger : la référence évite les doublons. */
  const insister = async (action, essais) => {
    for (let n = 1; ; n++) {
      try { return await action(); } catch (e) {
        if (n >= essais || (e.code && e.code < 500)) throw e; // un refus du serveur reste un refus
        await new Promise((ok) => setTimeout(ok, n * 2000));
      }
    }
  };
  return {
    // Exposants
    deposer: (demande) => insister(() => appeler("POST", "/demandes", demande), 3),
    inscrireBenevole: (benevole) => insister(() => appeler("POST", "/benevoles", benevole), 2),
    // Connexion, pour comite.html et administration.html
  
    prete: async () => (await insister(() => appeler("GET", "/acces"), 2)).prete,
    connecter: async (email, motDePasse) => (jeton = (await appeler("POST", "/connexion", { email, mot_de_passe: motDePasse })).jeton),
    reprendre: (ancienJeton) => (jeton = ancienJeton),
    // Comité. Chaque écriture répond { maj, efface } : les lignes changées et celles qui ont disparu.
    liste: (tableau) => insister(() => appeler("GET", tableau === "courriers" ? "/courriers" : `/liste/${tableau}`), 2),
    /** Le compte, les prix et les règles du comité. « quoi » : regles, compte, tarifs ou differents. Répond les réglages à jour. */
    reglages: () => insister(() => appeler("GET", "/reglages"), 2),
    changerReglages: (quoi, valeurs) => appeler("PATCH", `/reglages/${quoi}`, valeurs),
    historique: (references) => appeler("GET", `/historique/${encodeURIComponent(references.join("|"))}`),
    creer: (tableau, valeurs) => appeler("POST", `/${tableau}`, valeurs),
    modifier: (tableau, id, changements) => appeler("PATCH", `/${tableau}/${id}`, changements),
    supprimer: (tableau, id) => appeler("DELETE", `/${tableau}/${id}`),
    faire: (tableau, id, action, corps = {}) => appeler("POST", `/${tableau}/${id}/${action}`, corps),
    /** L'argent reçu d'un relevé de banque → { maj, connus }. */
    importerReleve: (lignes) => appeler("POST", "/releves", { lignes }),
    changerModele: (genre, valeurs) => appeler("PATCH", `/modeles/${genre}`, valeurs),
    essayerModele: (genre, valeurs) => appeler("POST", `/modeles/${genre}/essai`, valeurs),
    deposerPhoto: async (photo) => (await appeler("POST", "/photos", photo)).adresse,
    /** « places » : { id, adresse, carte, avant }, 400 au plus. */
    ecrireAdresses: (places) => appeler("POST", "/emplacements/adresses", { places }),
    /** Une nouvelle année : l'état des places suit l'édition en préparation → { maj, edition_prete }. */
    ouvrirEdition: () => appeler("POST", "/edition"),
    /** Recopie les bénévoles et les tâches de l'année « de » dans l'édition en préparation. */
    reprendreEquipe: (de) => appeler("POST", "/benevoles/reprendre", { de }),
    /** À relancer tant que « fini » vaut faux : l'hébergeur limite le nombre d'actions par appel. */
    installer: (email, motDePasse, { envois, arreter, annuler, apercu } = {}) => appeler("POST", "/installation", { email, mot_de_passe: motDePasse, envois, arreter, annuler, apercu }),
  };
}
