// Page comite.html : glisser-déposer. Déposer n'enregistre jamais rien : cela ouvre la fiche ou la fenêtre où l'on confirme.
// Tout ce qui se glisse se fait aussi par un clic : les téléphones et le clavier n'en ont pas besoin.
let enMain = null; // ce qui est en train d'être glissé

/** « chose » décrit ce qu'on glisse. Les endroits qui l'acceptent s'éclairent pendant le geste. */
export function glissable(element, chose) {
  element.draggable = true;
  element.addEventListener("dragstart", (e) => {
    enMain = chose;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", chose.nom);
    element.classList.add("en-main");
    // Le navigateur prend d'abord l'image de ce qu'on glisse, puis la page change.
    setTimeout(() => { if (enMain === chose) for (const c of document.querySelectorAll("[data-depot]")) c.classList.toggle("accepte", Boolean(c.accepte?.(chose))); });
  });
  element.addEventListener("dragend", () => {
    enMain = null;
    element.classList.remove("en-main");
    for (const c of document.querySelectorAll(".accepte, .survol")) c.classList.remove("accepte", "survol");
  });
  return element;
}
/** « accepte » dit si la chose peut être déposée ici, « deposer » ouvre la confirmation. */
export function depot(element, accepte, deposer) {
  element.setAttribute("data-depot", "");
  element.accepte = accepte;
  element.addEventListener("dragover", (e) => { if (enMain && accepte(enMain)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; element.classList.add("survol"); } });
  element.addEventListener("dragleave", (e) => { if (!element.contains(e.relatedTarget)) element.classList.remove("survol"); });
  element.addEventListener("drop", (e) => {
    if (!enMain || !accepte(enMain)) return;
    e.preventDefault();
    const chose = enMain;
    element.classList.remove("survol");
    setTimeout(() => deposer(chose)); // après la fin du geste : la page peut alors se redessiner
  });
  return element;
}
