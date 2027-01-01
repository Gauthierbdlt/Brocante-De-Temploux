// Page comite.html : tout faire au clavier. Ctrl + K (ou ⌘ + K) ouvre la recherche, les autres touches servent à traiter les fiches à la suite.
// Une touche ne fait jamais une action seule : elle place le curseur sur le bouton, et Entrée confirme.
import { $, $$, el, fenetre, parNumero, simple, titreCircuit } from "./comite-outils.js";
import { personnesDe } from "./comite-etapes.js";
import { badge } from "./comite-statut.js";
import { etatDe } from "./regles.js";
import { couleurDe } from "./comite-place.js";

const PAR_GROUPE = 6;
const MAC = /mac|iphone|ipad/i.test(navigator.platform);
const touche = (t) => el("kbd", {}, t);
export const CTRL_K = MAC ? "⌘ K" : "Ctrl K";
/** « a12 » trouve A012 : les zéros ne comptent pas. */
const numero = (t) => simple(t).replace(/[\s-]/g, "").replace(/^([a-z]*)0+(?=\d)/, "$1");
const AIDE = [
  ["Partout", [[CTRL_K, "Chercher une personne, une place, une page"], ["?", "Montrer cette aide"]]],
  ["Dans le suivi", [["↓ ↑", "Passer d'une ligne à l'autre"], ["Entrée", "Ouvrir la fiche"]]],
  ["Dans une fiche", [["→", "Fiche suivante"], ["←", "Fiche précédente"], ["V", "Aller au bouton de l'étape, puis Entrée pour confirmer"], ["N", "Écrire une note"], ["Échap", "Fermer la fiche"]]],
];

/** « pages » : [{ titre, aller }], « actions » aussi. « texteDe » donne tout ce qui permet de retrouver une personne. */
export function ouvrirCommande(c, { pages, actions, texteDe }) {
  // ---------- La recherche ----------
  let index = null, choisi = 0, resultats = [];
  const saisie = el("input", { type: "text", placeholder: "Un nom, un e-mail, une place…", role: "combobox", autocomplete: "off", spellcheck: false, "aria-label": "Chercher partout", "aria-controls": "commande-liste", "aria-expanded": "true", "aria-autocomplete": "list" });
  const liste = el("div", { id: "commande-liste", role: "listbox", "aria-label": "Résultats" }), rien = el("p", { className: "vide", role: "status" });
  const d = el("dialog", { className: "comite-commande", "aria-label": "Recherche" }, saisie, liste, rien, el("p", { className: "commande-pied" }, touche("↓"), touche("↑"), " choisir ", touche("Entrée"), " ouvrir ", touche("Échap"), " fermer"));
  document.body.append(d);

  /** Tout ce qui se cherche, préparé une fois par changement : il y a des centaines de personnes et près de deux mille places. */
  function preparer() {
    if (index?.version === c.version && index.edition === c.edition) return index;
    const gens = personnesDe(c), presents = new Set(gens.map((p) => p.b?.id)), prises = c.prises();
    return index = { version: c.version, edition: c.edition, prises,
      gens: gens.map((p) => ({ texte: simple(texteDe(p)), nom: simple(p.nom), titre: p.nom, detail: [p.places.map((x) => x.numero).join(", "), p.email].filter(Boolean).join(" · "), signe: () => badge(p), ou: p.fiche })),
      profils: c.donnees.brocanteurs.filter((b) => !presents.has(b.id)).map((b) => ({ texte: simple([b.nom_complet, b.prenom, b.email, b.telephone, b.localite, b.societe].join(" ")), nom: simple(b.nom_complet), titre: b.nom_complet, detail: [b.localite, b.email].filter(Boolean).join(" · "), ou: `brocanteurs/${b.id}` })),
      places: [...c.donnees.emplacements].sort(parNumero).map((p) => ({ cle: numero(p.numero), titre: `Place ${p.numero}`, p, ou: `emplacements/${p.id}` })) };
  }
  function chercher(t) {
    const i = preparer(), mots = simple(t).split(/\s+/).filter(Boolean), n = numero(t);
    const parNom = (l) => l.filter((x) => mots.every((m) => x.texte.includes(m))).sort((a, b) => b.nom.startsWith(mots[0]) - a.nom.startsWith(mots[0]) || a.nom.localeCompare(b.nom));
    const menu = (l) => l.filter((x) => mots.every((m) => simple(`${x.titre} ${x.aussi ?? ""}`).includes(m)));
    if (!mots.length) return [["Faire", actions], ["Aller à", pages]];
    const places = /\d/.test(n) ? i.places.filter((x) => x.cle.startsWith(n)).sort((a, b) => (b.cle === n) - (a.cle === n)) : [];
    const gens = parNom(i.gens), groupes = [["Exposants", gens], ["Places", places], ["Profils sans demande cette année", parNom(i.profils)], ["Faire", menu(actions)], ["Aller à", menu(pages)]];
    // Un numéro de place tapé en entier : la place d'abord.
    return places[0]?.cle === n ? [groupes[1], groupes[0], ...groupes.slice(2)] : groupes;
  }
  const signeDe = (x) => { if (x.signe) return x.signe(); if (!x.p) return ""; const e = etatDe(x.p, index.prises); return el("span", { className: `commande-etat ton-${couleurDe(e.etat)}` }, e.titre); };
  function montrer() {
    resultats = [];
    liste.replaceChildren(...chercher(saisie.value).filter(([, l]) => l.length).map(([titre, l]) => el("div", { role: "group", "aria-label": titre }, el("p", {}, titre, l.length > PAR_GROUPE && saisie.value.trim() ? ` (${l.length})` : ""),
      l.slice(0, saisie.value.trim() ? PAR_GROUPE : 20).map((x) => {
        const rang = resultats.push(x) - 1;
        const o = el("div", { id: `commande-${rang}`, role: "option", onclick: () => ouvrir(rang) }, el("span", {}, el("strong", {}, x.titre), (x.detail || x.p) && el("small", {}, x.detail ?? titreCircuit(x.p.circuit))), signeDe(x));
        o.addEventListener("pointermove", () => { if (choisi !== rang) designer(rang, false); });
        return o;
      }))));
    rien.textContent = resultats.length ? "" : "Rien ne correspond.";
    designer(0);
  }
  function designer(rang, defiler = true) {
    choisi = rang;
    for (const o of $$("[role=option]", liste)) o.setAttribute("aria-selected", String(o.id === `commande-${rang}`));
    if (!resultats.length) return saisie.removeAttribute("aria-activedescendant");
    saisie.setAttribute("aria-activedescendant", `commande-${rang}`);
    if (rang === 0) liste.scrollTop = 0; else if (defiler) $(`#commande-${rang}`).scrollIntoView({ block: "nearest" });
  }
  function ouvrir(rang) {
    const x = resultats[rang];
    if (!x) return;
    d.close();
    if (x.faire) x.faire(); else c.aller(x.ou);
  }
  saisie.addEventListener("input", montrer);
  saisie.addEventListener("keydown", (e) => {
    const pas = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (pas && resultats.length) { e.preventDefault(); designer((choisi + pas + resultats.length) % resultats.length); } else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); ouvrir(choisi); }
  });
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  function demander() {
    if (d.open) return d.close();
    saisie.value = "";
    d.showModal();
    montrer();
    saisie.focus();
  }
  const aider = () => fenetre({ titre: "Raccourcis clavier", classe: "etroite", contenu: AIDE.map(([titre, lignes]) => el("section", { className: "comite-touches" }, el("h3", {}, titre), el("dl", {}, lignes.map(([t, quoi]) => [el("dt", {}, t === CTRL_K ? touche(t) : t.split(" ").map(touche)), el("dd", {}, quoi)])))) });

  // ---------- Les touches ----------
  /** ↓ et ↑ dans le suivi : la ligne voisine, ou la première. */
  function ligneVoisine(pas) {
    const noms = $$("[data-fiche] .qui a"), ici = noms.indexOf(document.activeElement);
    const suivant = ici < 0 ? noms[0] : noms[ici + pas];
    suivant?.focus();
    suivant?.closest("[data-fiche]").scrollIntoView({ block: "nearest" });
    return Boolean(suivant);
  }
  addEventListener("keydown", (e) => {
    if ($(".comite-contenu").hidden) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (d.open || !$("dialog[open]")) demander(); return; }
    const cible = e.target, tiroir = $("[data-tiroir]");
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || $("dialog[open]") || cible.closest?.("input, textarea, select")) return;
    if (e.key === "?") { e.preventDefault(); return void aider(); }
    if (!tiroir.hidden) {
      const but = { v: ".fiche-suite .bouton:not(.clair):not(:disabled)", n: ".fiche-notes textarea" }[e.key.toLowerCase()];
      const trouve = but && $(but, tiroir);
      if (trouve) { e.preventDefault(); trouve.focus({ focusVisible: true }); trouve.scrollIntoView({ block: "center" }); }
      return;
    }
    // Une page qui défile garde ses flèches, sauf si l'on est déjà dans le tableau ou que rien n'est choisi.
    if (["ArrowDown", "ArrowUp"].includes(e.key) && !$('[data-page="suivi"]').hidden && (cible === document.body || cible.matches("[data-fiche] .qui a")) && ligneVoisine(e.key === "ArrowDown" ? 1 : -1)) e.preventDefault();
  });
  return { demander, aider };
}
