// Écrit les e-mails. Le site ne les envoie pas lui-même : il ajoute une ligne au tableau « E-mails » de Baserow, et
// l'automatisation « Envoi des e-mails » de Baserow l'envoie avec la boîte réglée sur le serveur du comité.
import { MODELES } from "./modeles-courrier.js";
import { communication, euros, lienPaiement } from "./paiement.js";

const L = {
  fr: { nom: "Nom", adresse: "Adresse", email: "E-mail", telephone: "Téléphone", societe: "Société", tva: "N° TVA", marchandises: "Marchandises", present: "Présent l'année passée", meme: "Garder le même emplacement", places: "Emplacement(s)", changer: "Agrandir ou diminuer", circuit: "Circuit", longueur: "Longueur", profondeur: "Profondeur", duree: "Jours", remarques: "Remarques", numero: "Réservation n°", surface: "Superficie", prix: "Prix", oui: "Oui", non: "Non", m: "mètres", m2: "mètres carrés", jours: { deux_jours: "Samedi et dimanche", samedi: "Samedi", dimanche: "Dimanche" }, montant: "Montant", compte: "Compte", beneficiaire: "Bénéficiaire", communication: "Communication", bouton: "Payer avec un QR code", essai: "ESSAI, NE PAS PAYER", equipe: "Équipe Réservations", permanence: "Permanences tous les mercredis de 17 h à 19 h, de mars à août" },
  en: { nom: "Name", adresse: "Address", email: "Email", telephone: "Phone", societe: "Company", tva: "VAT number", marchandises: "Goods", present: "Here last year", meme: "Keep the same place", places: "Place(s)", changer: "Larger or smaller", circuit: "Circuit", longueur: "Length", profondeur: "Depth", duree: "Days", remarques: "Remarks", numero: "Booking no.", surface: "Area", prix: "Price", oui: "Yes", non: "No", m: "metres", m2: "square metres", jours: { deux_jours: "Saturday and Sunday", samedi: "Saturday", dimanche: "Sunday" }, montant: "Amount", compte: "Account", beneficiaire: "Payee", communication: "Reference", bouton: "Pay with a QR code", essai: "TEST, DO NOT PAY", equipe: "Bookings team", permanence: "Office hours every Wednesday from 5 to 7 pm, March to August" },
  nl: { nom: "Naam", adresse: "Adres", email: "E-mail", telephone: "Telefoon", societe: "Bedrijf", tva: "Btw-nummer", marchandises: "Koopwaar", present: "Vorig jaar aanwezig", meme: "Dezelfde plaats behouden", places: "Standplaats(en)", changer: "Groter of kleiner", circuit: "Circuit", longueur: "Lengte", profondeur: "Diepte", duree: "Dagen", remarques: "Opmerkingen", numero: "Reservering nr.", surface: "Oppervlakte", prix: "Prijs", oui: "Ja", non: "Nee", m: "meter", m2: "vierkante meter", jours: { deux_jours: "Zaterdag en zondag", samedi: "Zaterdag", dimanche: "Zondag" }, montant: "Bedrag", compte: "Rekening", beneficiaire: "Begunstigde", communication: "Mededeling", bouton: "Betalen met een QR-code", essai: "TEST, NIET BETALEN", equipe: "Team Reserveringen", permanence: "Permanentie elke woensdag van 17 tot 19 uur, van maart tot augustus" },
};
const LOCALES = { fr: "fr-BE", en: "en-GB", nl: "nl-BE" };
const proteger = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/\n/g, "<br>");

const tableau = (lignes) => `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-top:1px solid #dcdedf;font-size:16px;">${lignes
  .filter(([, v]) => v !== "" && v != null).map(([titre, v]) => `<tr><td valign="top" width="40%" style="padding:9px 8px 9px 0;border-bottom:1px solid #dcdedf;">${proteger(titre)}</td><td valign="top" style="padding:9px 0;border-bottom:1px solid #dcdedf;color:#2b1b33;font-weight:700;">${proteger(v)}</td></tr>`).join("")}</table>`;

/** « reglages » vient de reglages/*.yml, à la publication du site. */
export function ouvrirCourrier(reglages) {
  const { site, paiement } = reglages;

  const donneesDemande = (d, t, nombre) => {
    const ouiNon = (v) => v ? t.oui : t.non;
    return tableau([
      [t.nom, `${d.nom} ${d.prenom}`], [t.adresse, [d.rue, `${d.code_postal} ${d.localite}`.trim()].filter(Boolean).join(", ")], [t.email, d.email], [t.telephone, d.telephone],
      [t.societe, d.societe], [t.tva, d.tva], [t.marchandises, d.marchandises], [t.present, ouiNon(d.present)], [t.meme, d.present ? ouiNon(d.meme_place) : ""],
      [t.places, d.places_precedentes], [t.changer, d.meme_place ? ouiNon(d.changer_taille) : ""], [t.circuit, d.circuit], [t.longueur, d.longueur ? `${nombre(d.longueur)} ${t.m}` : ""],
      [t.profondeur, d.profondeur ? `${nombre(d.profondeur)} ${t.m}` : ""], [t.duree, t.jours[d.duree]], [t.remarques, d.remarques],
    ]);
  };
  const profondeurs = (places, nombre) => [...new Set(places.map((p) => p.profondeur))].map(nombre).join(" / ");
  const donneesReservation = (r, qui, places, t, nombre, langue) => tableau([
    [t.numero, r.numero], [t.nom, `${qui.nom}, ${qui.prenom}`], [t.places, places.map((p) => p.numero).join(" ; ")], [t.longueur, `${nombre(r.longueur)} ${t.m}`],
    [t.profondeur, `${profondeurs(places, nombre)} ${t.m}`], [t.surface, `${nombre(r.surface)} ${t.m2}`], [t.prix, r.prix == null ? "" : euros(r.prix, langue)], [t.duree, t.jours[r.duree]],
  ]);
  const donneesPaiement = (r, qui, places, t, langue) => {
    const montant = Math.round((r.prix - (r.montant_paye || 0)) * 100) / 100;
    const memes = new Set(places.map((p) => p.profondeur)).size === 1;
    const adresse = lienPaiement(site.adresse + paiement.pages[langue], {
      numero: r.numero, montant, prenom: qui.prenom, nom: qui.nom, facade: memes ? r.longueur : 0, profondeur: memes ? places[0].profondeur : 0,
      jours: r.duree, zone: "", emplacement: places.map((p) => p.numero).join(", "),
    });
    return `${paiement.essai ? `<p style="margin:0 0 20px;padding:12px 16px;background:#fff1c9;color:#4d3a08;"><strong>${t.essai}</strong></p>` : ""}${tableau([
      [t.places, places.map((p) => p.numero).join(" ; ")], [t.montant, euros(montant, langue)], [t.compte, paiement.compte], [t.beneficiaire, paiement.beneficiaire], [t.communication, communication(r.numero)],
    ])}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="#cf2a1e" style="border-radius:99px;background:#cf2a1e;"><a href="${proteger(adresse)}" style="display:inline-block;padding:15px 28px;border-radius:99px;color:#ffffff;font-weight:700;line-height:1.2;text-decoration:none;">${t.bouton}</a></td></tr></table>`;
  };

  function habiller(corps, t) {
    const signature = `<p style="margin:28px 0 0;padding:20px 0 0;border-top:1px solid #dcdedf;font-size:15px;line-height:1.6;"><strong style="color:#2b1b33;">${proteger(site.association)}</strong><br>${t.equipe}<br>${proteger(site.rue)}<br>${proteger(site.code_postal)} ${proteger(site.localite)}<br><a href="mailto:${proteger(site.adresse_reservation)}" style="color:#a51f15;">${proteger(site.adresse_reservation)}</a><br>${proteger(site.telephone)}<br>${t.permanence}</p>`;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f1f8" style="background:#f4f1f8;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:17px;line-height:1.6;color:#51445a;"><tr><td bgcolor="#ffffff" style="padding:28px 24px 8px;background:#ffffff;"><img src="${proteger(site.adresse)}images/logo/logo-horizontal.png" width="144" height="52" alt="${proteger(site.nom)}" style="display:block;border:0;"></td></tr><tr><td bgcolor="#ffffff" style="padding:16px 24px 32px;background:#ffffff;">${corps}${signature}</td></tr></table></td></tr></table>`;
  }

  /**
   * Compose un e-mail : { a, objet, message }. « modeles » contient les lignes du tableau de Baserow.
   * Pour une demande : { demande }. Pour une réservation : { reservation, brocanteur, places }.
   */
  function composer(genre, modeles, { demande, reservation, brocanteur, places = [], date = "" }) {
    const qui = brocanteur ?? demande;
    const pourComite = genre === "nouvelle_demande";
    const langue = !pourComite && L[qui.langue] ? qui.langue : "fr", t = L[langue];
    const nombre = (n) => new Intl.NumberFormat(LOCALES[langue], { maximumFractionDigits: 2 }).format(n ?? 0);
    const depart = MODELES[genre], choisi = modeles.find((m) => m.cle === genre) ?? {};
    const dire = (quoi) => choisi[`${quoi}_${langue}`]?.trim() || (langue !== "fr" && depart[quoi][langue]) || choisi[`${quoi}_fr`]?.trim() || depart[quoi].fr;
    const valeurs = {
      prenom: qui.prenom, nom: qui.nom, numero: (reservation ?? demande).numero, annee: String((reservation ?? demande).edition),
      date: date ? new Intl.DateTimeFormat(LOCALES[langue], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date)) : "",
    };
    const remplir = (texte) => texte.replace(/\{(\w+)\}/g, (tout, nom) => valeurs[nom] ?? tout);
    const donnees = !reservation ? donneesDemande(demande, t, nombre)
      : ["paiement", "rappel"].includes(genre) ? donneesPaiement(reservation, qui, places, t, langue) : donneesReservation(reservation, qui, places, t, nombre, langue);
    const corps = dire("texte").trim().split(/\n\s*\n/).map((p) => p.trim() === "{donnees}" ? donnees : `<p style="margin:0 0 16px;">${proteger(remplir(p.trim()))}</p>`).join("");
    return { a: pourComite ? site.adresse_reservation : qui.email, objet: remplir(dire("objet")).replace(/\s+/g, " ").slice(0, 200), message: habiller(corps, t) };
  }
  return { composer };
}
