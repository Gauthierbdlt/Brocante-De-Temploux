// Le PDF de confirmation : tout ce que l'exposant doit savoir le jour J, à garder sur son téléphone. Les phrases viennent de reglages/confirmation.yml.
import { demandeDe, MOTS, LOCALES, referenceDe } from "./courrier.js";
import { communication, euros } from "./paiement.js";
import { ouvrirPdf } from "./pdf.js";
import { adresseCalculee, lienCarte } from "./regles.js";

const ENCRE = "#2b1b33", GAUCHE = 56, LARGEUR = 483, DROITE = 316, DEMI = 223;
/** Quelles lignes du week-end concernent cette personne. */
const CONCERNE = { tous: () => true, samedi: (d) => d !== "dimanche", dimanche: (d) => d !== "samedi", samedi_seul: (d) => d === "samedi", deux_jours: (d) => d === "deux_jours" };

/** Donne { nom, contenu }. « contexte » est celui des e-mails : { reservation, brocanteur, places }. */
export function creerConfirmation({ reservation: r, demande, brocanteur: qui, places }, { site, edition, samedi, dimanche, confirmation: c }) {
  const langue = MOTS[qui.langue] ? qui.langue : "fr", t = MOTS[langue], dire = (v) => typeof v === "object" ? v[langue] ?? v.fr : v;
  const nombre = (n) => new Intl.NumberFormat(LOCALES[langue], { maximumFractionDigits: 2 }).format(n ?? 0);
  const jour = (d, options = { dateStyle: "long" }) => new Intl.DateTimeFormat(LOCALES[langue], { timeZone: "UTC", ...options }).format(new Date(d));
  const complet = (d) => jour(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const ref = demandeDe({ demande, reservation: r });
  const pdf = ouvrirPdf({ titre: `${dire(c.titre)} ${ref}`, langue, logo: c.logo });
  const fort = { gras: true, teinte: ENCRE };
  let y = 0;
  const tenir = (h) => { if (y + h > 800) { pdf.page(); y = 64; } };
  const titre = (texte, x = GAUCHE, largeur = LARGEUR) => { pdf.ecrire(texte, x, y, { corps: 14, ...fort, largeur }); return y + 20; };
  /** Des lignes « titre, valeur ». Donne le « y » qui suit. */
  const lignes = (liste, x, debut, largeur, premiere) => {
    let bas = debut;
    for (const [nom, valeur] of liste.filter(([, v]) => v !== "" && v != null)) {
      const a = pdf.ecrire(nom, x, bas, { corps: 9.5, largeur: premiere - 8, interligne: 13 }), b = pdf.ecrire(valeur, x + premiere, bas, { corps: 10.5, ...fort, largeur: largeur - premiere, interligne: 13.5 });
      bas = Math.max(a, b) + 3;
    }
    return bas;
  };

  pdf.page();
  pdf.fond(0, 0, 595, 132, "#e3f3f4");
  pdf.logo(GAUCHE, 28, 118);
  pdf.ecrire(`${site.nom} ${r.edition}`, DROITE, 46, { corps: 11, ...fort });
  pdf.ecrire(ref, DROITE, 62, { corps: 9.5, interligne: 12 });
  pdf.ecrire(dire(c.titre), GAUCHE, 112, { corps: 24, ...fort });
  y = pdf.ecrire(dire(c.garder), GAUCHE, 158, { corps: 10.5 }) + 14;

  // La place d'abord, en grand : c'est ce qu'on cherche en arrivant.
  const numeros = places.map((p) => p.numero).join(", "), jours = r.edition === edition ? { deux_jours: [samedi, dimanche], samedi: [samedi], dimanche: [dimanche] }[r.duree] : null;
  const long = numeros.length > 16;
  y = titre(dire(places.length > 1 ? c.vos_places : c.votre_place)) + (long ? 6 : 16);
  y = pdf.ecrire(numeros, GAUCHE, y, { corps: long ? 18 : 32, ...fort, interligne: long ? 23 : 30 }) - 4;
  for (const d of jours ? jours.map(complet) : [t.jours[r.duree]]) y = pdf.ecrire(d[0].toUpperCase() + d.slice(1), GAUCHE, y, { corps: 13, ...fort, interligne: 18 });
  y += 4;
  for (const p of places) {
    tenir(36);
    y = pdf.ecrire([`${p.numero} : ${nombre(p.longueur)} x ${nombre(p.profondeur)} m`, /chapiteau/i.test(p.circuit ?? "") ? p.circuit : p.circuit && `${t.circuit} ${p.circuit}`, p.adresse].filter(Boolean).join(", "), GAUCHE, y, { corps: 10.5, interligne: 15 });
    if (!lienCarte(p)) continue;
    const texte = dire(c.voir_carte);
    pdf.lien(GAUCHE, y - 11, pdf.largeur(texte, 10.5, true), 15, lienCarte(p));
    y = pdf.ecrire(texte, GAUCHE, y, { corps: 10.5, gras: true, teinte: "#a51f15", interligne: 18 });
  }
  if (places.some(adresseCalculee)) { tenir(40); y = pdf.ecrire(dire(c.adresse_calculee), GAUCHE, y + 2, { corps: 9.5, largeur: LARGEUR, interligne: 13 }) + 4; }

  tenir(170);
  pdf.trait(GAUCHE, y, LARGEUR);
  y += 24;
  const bas = titre(dire(c.vos_donnees), GAUCHE, DEMI);
  titre(dire(c.paiement), DROITE, DEMI);
  const a = lignes([
    [t.nom, `${qui.prenom} ${qui.nom}`], [t.societe, qui.societe], [t.adresse, [qui.rue, `${qui.code_postal ?? ""} ${qui.localite ?? ""}`.trim()].filter(Boolean).join(", ")],
    [t.telephone, qui.telephone], [t.email, qui.email], [t.tva, qui.tva],
  ], GAUCHE, bas, DEMI, 76);
  const b = lignes([
    [dire(c.paye), euros(r.montant_paye ?? 0, langue)], [t.paye_le, r.paye_le && jour(r.paye_le)], [t.surface, r.surface && `${nombre(r.surface)} m²`], [t.communication, communication(r)],
  ], DROITE, bas, DEMI, 92);
  y = lignes([[t.numero, referenceDe(qui)], [t.demande, ref]], GAUCHE, Math.max(a, b) + 6, LARGEUR, 130) + 8;

  const horaires = c.horaires.filter((h) => CONCERNE[h.jours](r.duree));
  tenir(50 + horaires.length * 18);
  pdf.trait(GAUCHE, y, LARGEUR);
  y += 24;
  y = lignes(horaires.map((h) => [dire(h.titre), dire(h.texte)]), GAUCHE, titre(dire(c.le_week_end)), LARGEUR, 150);
  if (!c.confirme) y = pdf.ecrire(dire(c.a_confirmer), GAUCHE, y + 2, { corps: 9.5, interligne: 13 });
  y += 8;

  tenir(46 + c.contacts.length * 16);
  pdf.trait(GAUCHE, y, LARGEUR);
  y += 24;
  lignes(c.contacts.map((x) => [dire(x.titre), dire(x.texte).replace(/\{(\w+)\}/g, (tout, nom) => site[nom] ?? tout)]), GAUCHE, titre(dire(c.aide)), LARGEUR, 190);
  return { nom: `${dire(c.fichier)}-${ref.normalize("NFD").replace(/[^\w-]+/g, "")}.pdf`, contenu: pdf.finir() };
}
