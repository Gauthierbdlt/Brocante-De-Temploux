// Page newsletters.html : choisir un message et le copier avec sa mise en page.
const choix = document.querySelector("#choix");
const messages = [...document.querySelectorAll("[data-message]")];
const afficher = () => messages.forEach((m) => (m.hidden = m.dataset.message !== choix.value));
choix.addEventListener("change", afficher);
afficher();

// Le texte d'aperçu caché est retiré : collé dans une messagerie, il risquerait de s'afficher.
async function lire(fichier) {
  const reponse = await fetch(fichier);
  if (!reponse.ok) throw new Error(reponse.status);
  const page = new DOMParser().parseFromString(await reponse.text(), "text/html");
  page.querySelector("[data-apercu]")?.remove();
  return page.body;
}
const morceau = (type, promesse) => promesse.then((texte) => new Blob([texte], { type }));

document.addEventListener("click", async (e) => {
  const bouton = e.target.closest("[data-copier]");
  if (!bouton) return;
  const message = bouton.closest("[data-message]");
  const etat = message.querySelector(".atelier-etat");
  try {
    if (bouton.dataset.copier === "objet") {
      await navigator.clipboard.writeText(message.querySelector(".copie-objet").textContent);
      etat.textContent = "Objet copié.";
      return;
    }
    const corps = lire(message.dataset.message);
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": morceau("text/html", corps.then((c) => c.innerHTML)),
      "text/plain": morceau("text/plain", corps.then((c) => c.textContent.replace(/\s*\n\s*/g, "\n").trim())),
    })]);
    etat.textContent = "Message copié. Collez-le dans un nouvel e-mail.";
  } catch (erreur) {
    console.error(erreur);
    etat.textContent = "La copie n'a pas marché. Cliquez dans l'aperçu, sélectionnez tout (Ctrl + A), puis copiez (Ctrl + C).";
  }
});
