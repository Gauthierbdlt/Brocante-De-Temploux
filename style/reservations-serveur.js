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
  /** Google ne répond pas toujours du premier coup. Refaire le même envoi est sans danger : la référence évite les doublons. */
  const insister = async (action, essais) => {
    for (let n = 1; ; n++) {
      try { return await action(); } catch (e) {
        if (n >= essais || (e.code && e.code < 500)) throw e; // un refus du serveur reste un refus
        await new Promise((ok) => setTimeout(ok, n * 2000));
      }
    }
  };
  const une = (numero) => `/demandes/${encodeURIComponent(numero)}`;
  return {
    // Exposants
    deposer: (demande) => insister(() => appeler("POST", "/demandes", demande), 3),
    inscrireBenevole: (benevole) => insister(() => appeler("POST", "/benevoles", benevole), 2),
    envoyerPdf: async (numero, reference, fichier) =>
      (await appeler("POST", `${une(numero)}/envoi`, { reference, pdf: await enBase64(fichier) })).envoye,
    // Comité
    acces: async () => (await appeler("GET", "/acces")).connexion, // « code » (Google Sheet) ou « mot_de_passe » (Baserow)
    demanderCode: (email) => appeler("POST", "/code", { email }),
    connecter: async (email, secret) => (jeton = (await appeler("POST", "/connexion", { email, mot_de_passe: secret, code: secret })).jeton),
    reprendre: (ancienJeton) => (jeton = ancienJeton),
    choisirMotDePasse: (motDePasse) => appeler("POST", "/mot-de-passe", { mot_de_passe: motDePasse }),
    /** Les demandes et les places. Avec le Google Sheet, tout arrive en une fois, avec les réglages et les opérations à classer. */
    ouvrir: async () => {
      const demandes = [];
      let tout = {};
      for (let page = 1; page;) {
        const reponse = await insister(() => appeler("GET", `/demandes?page=${page}`), 2);
        tout = Array.isArray(reponse) ? { demandes: reponse } : reponse; // Supabase donne tout en une fois
        demandes.push(...tout.demandes);
        page = tout.suite;
      }
      return { ...tout, demandes, emplacements: tout.zones ? [] : tout.emplacements ?? await appeler("GET", "/emplacements") };
    },
    // Avec le Google Sheet seulement. Chaque réponse contient « etat » : la liste à jour.
    voirCourrier: (numero, type) => appeler("POST", `${une(numero)}/courrier`, { type, apercu: true }),
    courrier: (numero, type) => appeler("POST", `${une(numero)}/courrier`, { type }),
    recu: (numero, paiement) => appeler("POST", `${une(numero)}/recu`, paiement),
    annulerRecu: (numero) => appeler("POST", `${une(numero)}/annuler-recu`, {}),
    ranger: async (numero, fichier) => appeler("POST", `${une(numero)}/dossier`, { pdf: await enBase64(fichier) }),
    benevole: (benevole) => appeler("POST", "/benevole", benevole),
    effacerBenevole: (id) => appeler("POST", "/benevole-effacer", { id }),
    tache: (tache) => appeler("POST", "/tache", tache),
    effacerTache: (id) => appeler("POST", "/tache-effacer", { id }),
    releve: (texte, fichier) => appeler("POST", "/releve", { texte, fichier }),
    importerPlaces: (texte) => appeler("POST", "/places", { texte }), // la liste officielle, en CSV
    classer: (id, numero) => appeler("POST", "/classer", { id, numero }),
    modifier: (numero, changements) => appeler("PATCH", une(numero), changements),
    envoyerPaiement: async (numero, { objet, html, fichier }) =>
      (await appeler("POST", `${une(numero)}/paiement`, { objet, html, pdf: await enBase64(fichier) })).envoye,
    supprimer: (numero) => appeler("DELETE", une(numero)),
  };
}

// Le lien d'une invitation, ou d'un mot de passe oublié, ramène sur comite.html avec un jeton après le « # » de l'adresse.
export function lireInvitation(ancre) {
  const p = new URLSearchParams(ancre.replace(/^#/, ""));
  if (p.has("error")) return { perimee: true };
  return p.has("access_token") && ["invite", "recovery"].includes(p.get("type")) ? { jeton: p.get("access_token") } : null;
}

const enBase64 = (fichier) => new Promise((ok, non) => {
  const lecteur = new FileReader();
  lecteur.onload = () => ok(lecteur.result.split(",")[1]);
  lecteur.onerror = () => non(lecteur.error);
  lecteur.readAsDataURL(fichier);
});
