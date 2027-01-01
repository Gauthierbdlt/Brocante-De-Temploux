// Écrit les e-mails. Le site ne les envoie pas lui-même : il ajoute une ligne au tableau « E-mails » de Baserow, et
// le workflow de Baserow qui porte le nom de cet e-mail l'envoie avec la boîte réglée sur le serveur du comité.
import { installeVendredi } from "./agenda.js";
import { MODELES } from "./modeles-courrier.js";
import { communication, euros, lienPaiement } from "./paiement.js";
import { adresseCalculee, lienCarte } from "./regles.js";

export const MOTS = {
  fr: { agenda: "Ajouter à mon calendrier (Apple, Outlook)", agenda_google: "Ajouter à Google Agenda", agenda_vendredi: "Google Agenda : ajouter aussi le vendredi soir (installation)", paye_le: "Payé le", telecharger: "Télécharger ma confirmation (PDF)", avant_le_jour: "Téléchargez ce document avant la brocante.", sans_wifi: "Il reprend toutes vos informations. Gardez-le sur votre téléphone ou imprimez-le : le jour J, vous pourrez le consulter sans wifi ni internet.", nom: "Nom", adresse: "Adresse", email: "E-mail", telephone: "Téléphone", societe: "Société", tva: "N° TVA", marchandises: "Marchandises", present: "Présent l'année passée", meme: "Garder le même emplacement", places: "Emplacement(s)", changer: "Agrandir ou diminuer", circuit: "Circuit", longueur: "Longueur", profondeur: "Profondeur", duree: "Jours", remarques: "Remarques", numero: "Votre référence", demande: "Référence de la demande", surface: "Superficie", prix: "Prix", oui: "Oui", non: "Non", m: "mètres", m2: "mètres carrés", jours: { deux_jours: "Samedi et dimanche", samedi: "Samedi", dimanche: "Dimanche" }, montant: "Montant", compte: "Compte", beneficiaire: "Bénéficiaire", communication: "Communication", bouton: "Payer avec un QR code", essai: "ESSAI, NE PAS PAYER", etapes: ["Demande", "Emplacement", "Paiement", "À Temploux"], ouvrir: "Ouvrir la demande", equipe: "Équipe Réservations", permanence: "Permanences tous les mercredis de 17 h à 19 h, de mars à août" },
  en: { agenda: "Add to my calendar (Apple, Outlook)", agenda_google: "Add to Google Calendar", agenda_vendredi: "Google Calendar: also add Friday evening (setting up)", paye_le: "Paid on", telecharger: "Download my confirmation (PDF)", avant_le_jour: "Download this document before the event.", sans_wifi: "It contains all your information. Keep it on your phone or print it: on the day, you can read it without Wi-Fi or internet.", nom: "Name", adresse: "Address", email: "Email", telephone: "Phone", societe: "Company", tva: "VAT number", marchandises: "Goods", present: "Here last year", meme: "Keep the same place", places: "Place(s)", changer: "Larger or smaller", circuit: "Circuit", longueur: "Length", profondeur: "Depth", duree: "Days", remarques: "Remarks", numero: "Your reference", demande: "Request reference", surface: "Area", prix: "Price", oui: "Yes", non: "No", m: "metres", m2: "square metres", jours: { deux_jours: "Saturday and Sunday", samedi: "Saturday", dimanche: "Sunday" }, montant: "Amount", compte: "Account", beneficiaire: "Payee", communication: "Reference", bouton: "Pay with a QR code", essai: "TEST, DO NOT PAY", etapes: ["Request", "Stand", "Payment", "In Temploux"], equipe: "Bookings team", permanence: "Office hours every Wednesday from 5 to 7 pm, March to August" },
  nl: { agenda: "Toevoegen aan mijn agenda (Apple, Outlook)", agenda_google: "Toevoegen aan Google Agenda", agenda_vendredi: "Google Agenda: ook vrijdagavond toevoegen (opbouw)", paye_le: "Betaald op", telecharger: "Mijn bevestiging downloaden (PDF)", avant_le_jour: "Download dit document vóór de brocante.", sans_wifi: "Het bevat al uw gegevens. Bewaar het op uw telefoon of druk het af: op de dag zelf kunt u het lezen zonder wifi of internet.", nom: "Naam", adresse: "Adres", email: "E-mail", telephone: "Telefoon", societe: "Bedrijf", tva: "Btw-nummer", marchandises: "Koopwaar", present: "Vorig jaar aanwezig", meme: "Dezelfde plaats behouden", places: "Standplaats(en)", changer: "Groter of kleiner", circuit: "Circuit", longueur: "Lengte", profondeur: "Diepte", duree: "Dagen", remarques: "Opmerkingen", numero: "Uw referentie", demande: "Referentie van de aanvraag", surface: "Oppervlakte", prix: "Prijs", oui: "Ja", non: "Nee", m: "meter", m2: "vierkante meter", jours: { deux_jours: "Zaterdag en zondag", samedi: "Zaterdag", dimanche: "Zondag" }, montant: "Bedrag", compte: "Rekening", beneficiaire: "Begunstigde", communication: "Mededeling", bouton: "Betalen met een QR-code", essai: "TEST, NIET BETALEN", etapes: ["Aanvraag", "Standplaats", "Betaling", "In Temploux"], equipe: "Team Reserveringen", permanence: "Permanentie elke woensdag van 17 tot 19 uur, van maart tot augustus" },
};
/** La référence de la personne, Nom_Prénom_adresse-mail : celle de son profil (REF_BROCANTEUR), ou la même avant que le profil existe. */
export const referenceDe = (qui) => qui.ref || [qui.nom, qui.prenom, qui.email].filter(Boolean).join("_");
/** La référence de la demande : la colonne REF_DEMANDE telle quelle. Une réservation sans demande n'a que la sienne. */
export const demandeDe = ({ demande, reservation }) => demande?.numero || reservation.numero;
/** L'objet commence toujours par elle, entre crochets. Un texte de Baserow qui la cite encore ne la répète pas. */
const objetAvec = (numero, texte) => `[${numero}] ${texte.replace(/,?\s*(?:réservation|booking|reservering)\s*\{numero\}/gi, "").replace(/\s*\{numero\}/g, "")}`;
export const LOCALES = { fr: "fr-BE", en: "en-GB", nl: "nl-BE" };
const proteger = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/\n/g, "<br>");

const tableau = (lignes) => `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-top:1px solid #dcdedf;font-size:16px;">${lignes
  .filter(([, v]) => v !== "" && v != null).map(([titre, v]) => `<tr><td valign="top" width="34%" style="padding:9px 8px 9px 0;border-bottom:1px solid #dcdedf;">${proteger(titre)}</td><td valign="top" style="padding:9px 0;border-bottom:1px solid #dcdedf;color:#2b1b33;font-weight:700;word-break:break-word;">${proteger(v).replace(/^(\+{3}\d+\/\d+\/)/, "$1<wbr>")}</td></tr>`).join("")}</table>`;

const boutonVers = (adresse, texte) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="#cf2a1e" style="border-radius:99px;background:#cf2a1e;"><a href="${proteger(adresse)}" style="display:inline-block;padding:15px 28px;border-radius:99px;color:#ffffff;font-weight:700;line-height:1.2;text-decoration:none;">${texte}</a></td></tr></table>`;

/** Le texte du comité : **gras** et adresses de sites. Les valeurs entre accolades s'ajoutent après, sans mise en forme. */
const mettreEnForme = (t) => proteger(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/https:\/\/[^\s<]*[^\s<.,;:!?)]/g, (a) => `<a href="${a}" style="color:#cf2a1e;">${a}</a>`);

/** « reglages » vient de reglages/*.yml, à la publication du site. */
export function ouvrirCourrier(reglages) {
  const { site } = reglages;

  const donneesDemande = (d, t, nombre) => {
    const ouiNon = (v) => v ? t.oui : t.non;
    return tableau([
      [t.numero, referenceDe(d)], [t.demande, d.numero], [t.nom, `${d.nom} ${d.prenom}`], [t.adresse, [d.rue, `${d.code_postal} ${d.localite}`.trim()].filter(Boolean).join(", ")], [t.email, d.email], [t.telephone, d.telephone],
      [t.societe, d.societe], [t.tva, d.tva], [t.marchandises, d.marchandises], [t.present, ouiNon(d.present)], [t.meme, d.present ? ouiNon(d.meme_place) : ""],
      [t.places, d.places_precedentes], [t.changer, d.meme_place ? ouiNon(d.changer_taille) : ""], [t.circuit, d.circuit], [t.longueur, d.longueur ? `${nombre(d.longueur)} ${t.m}` : ""],
      [t.profondeur, d.profondeur ? `${nombre(d.profondeur)} ${t.m}` : ""], [t.duree, t.jours[d.duree]], [t.remarques, d.remarques],
    ]);
  };
  /** L'adresse de chaque place et son point sur la carte. Rien pour les places qui n'en ont pas encore. */
  const adresses = (places, langue) => {
    const lignes = places.filter((p) => p.adresse?.trim() || lienCarte(p)), c = reglages.confirmation, dire = (v) => v[langue] ?? v.fr;
    if (!lignes.length) return "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;"><tr><td bgcolor="#f4f1f8" style="padding:16px 18px;background:#f4f1f8;">${lignes.map((p) => `<p style="margin:0 0 12px;"><strong style="color:#2b1b33;">${proteger([p.numero, p.adresse?.trim()].filter(Boolean).join(langue === "fr" ? " : " : ": "))}</strong>${lienCarte(p) ? `<br><a href="${proteger(lienCarte(p))}" style="color:#a51f15;font-weight:700;">${dire(c.voir_carte)}</a>` : ""}</p>`).join("")}${lignes.some(adresseCalculee) ? `<p style="margin:0;font-size:15px;line-height:1.5;">${proteger(dire(c.adresse_calculee))}</p>` : ""}</td></tr></table>`;
  };
  const profondeurs = (places, nombre) => [...new Set(places.map((p) => p.profondeur))].map(nombre).join(" / ");
  const donneesReservation = (r, ref, qui, places, t, nombre, langue) => tableau([
    [t.numero, referenceDe(qui)], [t.demande, ref], [t.nom, `${qui.nom} ${qui.prenom}`], [t.places, places.map((p) => p.numero).join(" ; ")], [t.longueur, `${nombre(r.longueur)} ${t.m}`],
    [t.profondeur, `${profondeurs(places, nombre)} ${t.m}`], [t.surface, `${nombre(r.surface)} ${t.m2}`], [t.prix, r.prix == null ? "" : euros(r.prix, langue)], [t.duree, t.jours[r.duree]],
  ]) + adresses(places, langue);
  /** La place, puis le montant : ce que l'exposant cherche en premier. */
  const grand = (titre, valeur) => `<p style="margin:0 0 4px;font-size:15px;">${titre}</p><p style="margin:0 0 20px;font-size:${valeur.length > 16 ? 24 : 38}px;line-height:1.15;font-weight:700;color:#2b1b33;">${proteger(valeur)}</p>`;
  const donneesPaiement = (r, ref, qui, places, t, nombre, langue, paiement) => {
    const montant = Math.round((r.prix - (r.montant_paye || 0)) * 100) / 100;
    const memes = new Set(places.map((p) => p.profondeur)).size === 1;
    const adresse = lienPaiement(site.adresse + paiement.pages[langue], {
      numero: ref, communication: communication(r), montant, prenom: qui.prenom, nom: qui.nom, facade: memes ? r.longueur : 0, profondeur: memes ? places[0].profondeur : 0,
      jours: r.duree, zone: "", emplacement: places.map((p) => p.numero).join(", "),
    });
    return `${paiement.essai ? `<p style="margin:0 0 20px;padding:12px 16px;background:#fff1c9;color:#4d3a08;"><strong>${t.essai}</strong></p>` : ""}${grand(t.places, places.map((p) => p.numero).join(", "))}${adresses(places, langue)}${tableau([
      [t.longueur, `${nombre(r.longueur)} ${t.m}`], [t.profondeur, `${profondeurs(places, nombre)} ${t.m}`], [t.duree, t.jours[r.duree]],
    ])}${grand(t.montant, euros(montant, langue))}${boutonVers(adresse, t.bouton)}${tableau([
      [t.compte, paiement.provisoire ? "À indiquer dans « Règles et prix »" : paiement.compte], [t.beneficiaire, paiement.beneficiaire], [t.communication, communication(r)], [t.numero, referenceDe(qui)], [t.demande, ref],
    ])}`;
  };

  /** Baserow n'envoie pas de pièce jointe : le bouton ouvre le PDF, que l'exposant garde pour le jour J. Les liens ajoutent la brocante à son calendrier. */
  const donneesConfirmation = (adresse, duree, t) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="#e3f3f4" style="padding:20px 20px 0;background:#e3f3f4;"><p style="margin:0 0 16px;"><strong style="color:#2b1b33;">${t.avant_le_jour}</strong> ${t.sans_wifi}</p>${boutonVers(adresse, t.telecharger)}<p style="margin:0 0 20px;line-height:2;"><a href="${proteger(`${adresse}/agenda`)}" style="color:#a51f15;font-weight:700;">${t.agenda}</a><br><a href="${proteger(`${adresse}/google`)}" style="color:#a51f15;font-weight:700;">${t.agenda_google}</a>${installeVendredi(duree, reglages) ? `<br><a href="${proteger(`${adresse}/google-vendredi`)}" style="color:#a51f15;font-weight:700;">${t.agenda_vendredi}</a>` : ""}</p></td></tr></table>`;

  /** Où en est l'exposant : quatre étapes, celles déjà faites en foncé. */
  const chemin = (etape, t) => `<tr><td bgcolor="#ffffff" style="padding:24px 28px 0;background:#ffffff;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${t.etapes.map((nom, i) => {
    const fait = i < etape;
    return `<td width="25%" valign="top" style="padding:10px 6px 0 0;border-top:4px solid ${fait ? "#2b1b33" : "#dcdedf"};font-size:13px;line-height:1.3;color:${fait ? "#2b1b33" : "#6b6173"};font-weight:${i === etape - 1 ? 700 : 400};">${i + 1}. ${nom}</td>`;
  }).join("")}</tr></table></td></tr>`;

  /** Tableaux et styles dans les balises : c'est ce que les messageries savent lire. Le même aspect que les newsletters. */
  function habiller(corps, t, { titre, photo, etape }) {
    const images = `${proteger(site.adresse)}images/`;
    const blanc = 'bgcolor="#ffffff" style="padding:28px 28px 20px;background:#ffffff;"';
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f1f8" style="background:#f4f1f8;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:17px;line-height:1.6;color:#51445a;">
<tr><td bgcolor="#e3f3f4" style="padding:26px 28px 24px;background:#e3f3f4;"><img src="${images}logo/logo-horizontal.png" width="144" height="52" alt="${proteger(site.nom)}" style="display:block;border:0;"><h1 style="margin:26px 0 0;font-family:'Trebuchet MS',Arial,sans-serif;font-size:32px;line-height:1.12;font-weight:700;letter-spacing:-0.5px;color:#2b1b33;">${proteger(titre)}</h1></td></tr>
${photo ? `<tr><td bgcolor="#e3f3f4" style="background:#e3f3f4;"><img src="${/^https:/i.test(photo) ? proteger(photo) : `${images}newsletter/${proteger(photo)}`}" width="600" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>` : ""}
${etape ? chemin(etape, t) : ""}
<tr><td ${blanc}>${corps}</td></tr>
<tr><td bgcolor="#2b1b33" style="padding:26px 28px 28px;background:#2b1b33;font-size:14px;line-height:1.6;color:#e2dce9;"><strong style="color:#ffffff;">${proteger(site.association)}</strong><br>${t.equipe}<br>${proteger(site.rue)}, ${proteger(site.code_postal)} ${proteger(site.localite)}<br><a href="mailto:${proteger(site.adresse_reservation)}" style="color:#ffffff;">${proteger(site.adresse_reservation)}</a><br>${proteger(site.telephone)}<br>${t.permanence}</td></tr>
</table></td></tr></table>`;
  }

  /**
   * Compose un e-mail : { a, objet, message }. « modeles » contient les lignes du tableau de Baserow.
   * Pour une demande : { demande }. Pour une réservation : { reservation, demande, brocanteur, places }, avec « paiement », le compte à montrer, si elle doit payer.
   */
  function composer(genre, modeles, { demande, reservation, brocanteur, places = [], date = "", paiement = reglages.paiement, confirmation = site.adresse }) {
    const qui = brocanteur ?? demande;
    const ref = demandeDe({ demande, reservation });
    const pourComite = genre === "nouvelle_demande";
    const langue = !pourComite && MOTS[qui.langue] ? qui.langue : "fr", t = MOTS[langue];
    const nombre = (n) => new Intl.NumberFormat(LOCALES[langue], { maximumFractionDigits: 2 }).format(n ?? 0);
    const depart = MODELES[genre], choisi = modeles.find((m) => m.cle === genre) ?? {};
    const dire = (quoi) => choisi[`${quoi}_${langue}`]?.trim() || (langue !== "fr" && depart[quoi][langue]) || choisi[`${quoi}_fr`]?.trim() || depart[quoi].fr;
    const valeurs = {
      prenom: qui.prenom, nom: qui.nom, reference: referenceDe(qui), numero: ref, annee: String((reservation ?? demande).edition),
      date: date ? new Intl.DateTimeFormat(LOCALES[langue], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date)) : "",
    };
    const remplir = (texte, mettre = (v) => v) => texte.replace(/\{(\w+)\}/g, (tout, nom) => valeurs[nom] == null ? tout : mettre(valeurs[nom]));
    const donnees = !reservation ? donneesDemande(demande, t, nombre) + (pourComite && demande.id ? boutonVers(`${site.adresse}comite.html#demandes/${demande.id}`, t.ouvrir) : "")
      : ["paiement", "rappel"].includes(genre) ? donneesPaiement(reservation, ref, qui, places, t, nombre, langue, paiement) : donneesReservation(reservation, ref, qui, places, t, nombre, langue) + (genre === "paiement_recu" ? donneesConfirmation(confirmation, reservation.duree, t) : "");
    // Le comité peut avoir retiré {donnees} de son texte : le PDF reste dans l'e-mail.
    const ecrit = dire("texte"), texte = genre === "paiement_recu" && !ecrit.includes("{donnees}") ? `${ecrit}\n\n{donnees}` : ecrit;
    const sansTableau = !pourComite && !texte.includes("{donnees}") ? tableau([[t.numero, referenceDe(qui)], [t.demande, ref]]) : ""; // il voit toujours ses deux références
    const corps = texte.replace(/\s*\{donnees\}\s*/g, "\n\n{donnees}\n\n").trim().split(/\n\s*\n/).map((p) => p.trim() === "{donnees}" ? donnees : `<p style="margin:0 0 16px;">${remplir(mettreEnForme(p.trim()), proteger)}</p>`).join("") + sansTableau;
    return { a: pourComite ? site.adresse_reservation : qui.email, objet: ((paiement.essai && ["paiement", "rappel"].includes(genre) ? `[${t.essai}] ` : "") + remplir(objetAvec(ref, dire("objet")))).replace(/\s+/g, " ").slice(0, 200), message: habiller(corps, t, { titre: remplir(dire("titre")), photo: choisi.titre_fr?.trim() ? choisi.photo?.trim() : depart.photo, etape: depart.etape }) };
  }
  return { composer };
}
