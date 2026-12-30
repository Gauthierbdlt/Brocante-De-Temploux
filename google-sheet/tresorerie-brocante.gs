/**
 * Trésorerie de la Brocante de Temploux
 * D'après le script de la Troupe de l'Alezan, adapté aux demandes de stand.
 *
 * Ce qu'il fait : reçoit les demandes du site, ou les récupère dans Baserow (lecture seule),
 * donne au comité sa page (comite.html), importe un relevé bancaire CSV, reconnaît les paiements, prépare ou envoie les e-mails.
 * Il range aussi dans Google Drive un dossier par demande, avec ses PDF (menu Brocante > Dossiers Drive).
 * Il ne se connecte pas à la banque et n'écrit rien dans Baserow.
 * Relier le site : menu Brocante > Relier le site, et RESERVATIONS.md dans le dépôt du site.
 *
 * Installation : Extensions > Apps Script, remplacer tout par ce fichier, enregistrer,
 * recharger le Google Sheet. Le menu « Brocante » apparaît.
 */

// ============================================================ Adresses du classeur
var L1 = 5;            // première ligne de données dans tous les onglets
var D_NB = 41;         // Demandes : colonnes A à AO
var D_CALC = 12;       // Demandes : première colonne calculée (L)
var D_SUITE = 17;      // Demandes : première colonne Baserow après les calculs (Q)
var J_NB = 12;         // Journal : colonnes A à L
var C_ACCUSE = 38, C_ENVOIS = 39, C_ORIGINE = 40, C_REFERENCE = 41; // Demandes : suivi du site
var DEMANDES_PAR_JOUR = 400; // au-delà, c'est sans doute un robot
var ETATS = { recu: 'Reçu', incomplet: 'Incomplet', a_payer: 'À payer', paye: 'Payé', place: 'Placé', annule: 'Annulé' };
var TYPES = { riverain: 'Habitant de Temploux', ancien: 'Ancien, même emplacement', ancien_change: 'Ancien, autre emplacement', nouveau: 'Nouveau' };
var JOURS = { deux_jours: 'Deux jours', samedi: 'Samedi', dimanche: 'Dimanche' };
var GENRES = { brocante: 'Brocante', collections: 'Collections', les_deux: 'Les deux' };

// ============================================================ Lecture des textes, montants et dates
function norm_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function has_(texte, mot) { return !!mot && (' ' + texte + ' ').indexOf(' ' + mot + ' ') >= 0; }
function round2_(x) { return Math.round(x * 100) / 100; }
function eq_(a, b) { return Math.abs(a - b) < 0.005; }
function eur_(x) { return Number(x).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }
function deux_(n) { return ('0' + n).slice(-2); }
function ymd_(d) { return d.getFullYear() + '-' + deux_(d.getMonth() + 1) + '-' + deux_(d.getDate()); }
function dmy_(d) { return d ? deux_(d.getDate()) + '/' + deux_(d.getMonth() + 1) + '/' + d.getFullYear() : ''; }

function parseAmount_(v) {
  if (typeof v === 'number') return v;
  var s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f€]|EUR/gi, '');
  if (!s) return null;
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else s = s.replace(',', '.');
  if (/-$/.test(s)) s = '-' + s.slice(0, -1);
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null;
}
function parseDate_(v) {
  if (v instanceof Date) return v;
  var s = String(v == null ? '' : v).trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return new Date(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/))) {
    var y = +m[3]; if (y < 100) y += 2000;
    return new Date(y, +m[2] - 1, +m[1]);
  }
  return null;
}

// ============================================================ Lecture du relevé bancaire
function parseCsv_(text) {
  text = String(text).replace(/^\uFEFF/, '');
  var debut = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 25).join('\n');
  var delim = ';', best = -1;
  [';', ',', '\t'].forEach(function (d) { var c = debut.split(d).length; if (c > best) { best = c; delim = d; } });
  var rows = [], row = [], cur = '', q = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"' && !cur.trim()) { q = true; cur = ''; }
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
}

/** Trouve la ligne des titres et les colonnes utiles. Fonctionne en français et en néerlandais. */
function detectColumns_(rows, choix) {
  choix = choix || {};
  for (var h = 0; h < Math.min(rows.length, 25); h++) {
    var H = rows[h].map(norm_);
    var tous = function (re, sauf) {
      var out = [];
      H.forEach(function (t, i) { if (re.test(t) && !(sauf && sauf.test(t))) out.push(i); });
      return out;
    };
    var un = function (re, sauf) { var t = tous(re, sauf); return t.length ? t[0] : -1; };
    var nomme = function (n) { return n ? H.indexOf(norm_(n)) : -1; };
    var date = nomme(choix.date);
    if (date < 0) date = un(/(date|datum).*(execution|comptab|operation|transaction|boeking|uitvoering)|boekingsdatum|uitvoeringsdatum/);
    if (date < 0) date = un(/date|datum/, /valeur|valuta/);
    var amount = nomme(choix.montant);
    if (amount < 0) amount = un(/montant|bedrag|amount/, /devise|currency|munt/);
    var debit = un(/debit|debet/), credit = un(/credit/, /carte|kaart/);
    if (date < 0 || (amount < 0 && (debit < 0 || credit < 0))) continue;
    var name = nomme(choix.contrepartie);
    if (name < 0) name = un(/(nom|naam).*(contrepartie|tegenpartij|beneficiaire|donneur)/);
    if (name < 0) name = un(/contrepartie|tegenpartij/, /compte|iban|numero|bic|rekening|adresse|adres|pays|land/);
    if (name < 0) name = un(/^nom$|^naam$|beneficiaire|donneur d ordre/);
    var comm = nomme(choix.communication) >= 0 ? [nomme(choix.communication)]
      : tous(/communication|mededeling|message|libelle|description|details|omschrijving|motif/, /type/);
    return {
      header: h, date: date, amount: amount, debit: debit, credit: credit, name: name,
      comm: comm.filter(function (i) { return i !== name; }),
      balance: un(/solde|saldo|balance/), headers: rows[h]
    };
  }
  return null;
}

function toTransactions_(rows, map) {
  var out = [], vus = {};
  for (var r = map.header + 1; r < rows.length; r++) {
    var row = rows[r], date = parseDate_(row[map.date]);
    var amt = map.amount >= 0 ? parseAmount_(row[map.amount])
      : Math.abs(parseAmount_(row[map.credit]) || 0) - Math.abs(parseAmount_(row[map.debit]) || 0);
    if (!date || !amt) continue;
    var comm = map.comm.map(function (i) { return String(row[i] || '').replace(/\s+/g, ' ').trim(); })
      .filter(function (s, i, a) { return s && a.indexOf(s) === i; }).join(' | ');
    var tx = {
      idx: r, date: date, amount: round2_(amt), comm: comm,
      name: map.name >= 0 ? String(row[map.name] || '').replace(/\s+/g, ' ').trim() : '',
      balance: map.balance >= 0 ? parseAmount_(row[map.balance]) : null
    };
    // Deux opérations identiques le même jour gardent chacune leur identifiant (|1, |2).
    var cle = ymd_(date) + '|' + tx.amount.toFixed(2) + '|' + norm_(comm).slice(0, 60) + '|' + norm_(tx.name).slice(0, 20);
    vus[cle] = (vus[cle] || 0) + 1;
    tx.id = cle + '|' + vus[cle];
    out.push(tx);
  }
  return out;
}
/** Du plus ancien au plus récent, quel que soit l'ordre du fichier. */
function chronoSort_(txs) {
  if (!txs.length) return txs;
  var desc = txs[0].date > txs[txs.length - 1].date;
  return txs.slice().sort(function (a, b) { return (a.date - b.date) || (desc ? b.idx - a.idx : a.idx - b.idx); });
}
function closingBalance_(txs) {
  var c = chronoSort_(txs).filter(function (t) { return t.balance != null; });
  return c.length ? { v: c[c.length - 1].balance, d: c[c.length - 1].date } : null;
}

// ============================================================ Reconnaissance des paiements
/** 261227-001 donne +++261/2270/00155+++ : la date, l'ordre du jour sur 4 chiffres, puis le reste par 97. */
function communication_(numero) {
  var base = Number(String(numero).replace('-', '0')), c = base % 97 || 97;
  var d = ('0000000000' + base).slice(-10) + deux_(c);
  return '+++' + d.slice(0, 3) + '/' + d.slice(3, 7) + '/' + d.slice(7) + '+++';
}
/** Numéros de demande trouvés dans les communications structurées valables d'un texte. */
function numerosStructures_(texte) {
  var re = /(?:^|\D)(\d{3})\s*[\/\-. ]?\s*(\d{4})\s*[\/\-. ]?\s*(\d{5})(?!\d)/g, m, out = [], s = String(texte || '');
  while ((m = re.exec(s))) {
    var d = m[1] + m[2] + m[3], base = Number(d.slice(0, 10));
    if ((base % 97 || 97) !== Number(d.slice(10)) || d[6] !== '0') continue;
    var n = d.slice(0, 6) + '-' + d.slice(7, 10);
    if (out.indexOf(n) < 0) out.push(n);
  }
  return out;
}
/** Numéros écrits tels quels : 261227-001, 261227 001 ou 261227001. */
function numerosEcrits_(texte) {
  var re = /(?:^|\D)(\d{6})\s?[-\/. ]?\s?(\d{3})(?!\d)/g, m, out = [], s = String(texte || '');
  while ((m = re.exec(s))) { var n = m[1] + '-' + m[2]; if (out.indexOf(n) < 0) out.push(n); }
  return out;
}

/** Une opération bancaire donne une ou plusieurs lignes de journal. ctx.demandes[].reste est mis à jour. */
function matchTransaction_(tx, ctx) {
  var commN = norm_(tx.comm), textN = norm_(tx.comm + ' ' + tx.name), entree = tx.amount > 0;
  var ligne = function (plus) {
    return Object.assign({
      date: tx.date, libelle: (tx.name + (tx.comm ? ' : ' + tx.comm : '')).slice(0, 90), compte: 'Banque',
      entree: entree ? tx.amount : '', sortie: entree ? '' : -tx.amount, cat: '', numero: '', tiers: tx.name,
      comm: tx.comm, statut: 'À classer', remarque: '', id: tx.id
    }, plus);
  };
  var paiement = function (d, montant, statut, remarque) {
    d.reste = round2_(d.reste - montant);
    return ligne({ entree: montant, cat: 'Stands', numero: d.numero, statut: statut, remarque: remarque || '',
      libelle: 'Stand ' + d.numero + ', ' + d.prenom + ' ' + d.nom });
  };
  var finir = function (lignes) {
    if (lignes.length > 1) lignes.forEach(function (l, i) { l.id = tx.id + '#' + (i + 1); });
    return lignes;
  };
  var ecart = function (d) {
    if (d.statut === 'Annulé') return 'La demande est annulée : à rembourser ?';
    if (!d.montant) return 'Aucun montant n\'est fixé pour cette demande';
    if (d.reste <= 0.005) return 'Rien n\'est dû : double paiement ?';
    return eq_(tx.amount, d.reste) ? '' : 'Montant différent du reste dû (' + eur_(d.reste) + ')';
  };

  // 1 et 2. Communication structurée, puis numéro de demande écrit en toutes lettres
  var structures = numerosStructures_(tx.comm), cites = structures.concat(numerosEcrits_(tx.comm));
  var trouves = cites.filter(function (n, i, a) { return ctx.parNumero[n] && a.indexOf(n) === i; })
    .map(function (n) { return ctx.parNumero[n]; });
  if (!entree && trouves.length === 1) {
    var r = trouves[0];
    return [ligne({ cat: 'Stands', numero: r.numero, statut: 'À vérifier', remarque: 'Remboursement ?',
      libelle: 'Remboursement ' + r.numero + ', ' + r.prenom + ' ' + r.nom })];
  }
  if (entree && trouves.length === 1) {
    var pb = ecart(trouves[0]);
    return [paiement(trouves[0], tx.amount, pb ? 'À vérifier' : 'Auto ✓', pb)];
  }
  if (entree && trouves.length > 1) {
    var total = round2_(trouves.reduce(function (t, d) { return t + Math.max(0, d.reste); }, 0));
    var net = trouves.every(function (d) { return d.statut !== 'Annulé' && d.montant && d.reste > 0.005; });
    if (net && eq_(total, tx.amount))
      return finir(trouves.map(function (d) { return paiement(d, d.reste, 'Auto ✓', 'Payé en un seul virement'); }));
    return [ligne({ cat: 'Stands', remarque: 'Plusieurs demandes citées, montant différent : ' + trouves.map(function (d) { return d.numero; }).join(', ') })];
  }
  if (entree && structures.length)
    return [ligne({ cat: 'Stands', remarque: 'Demande ' + structures[0] + ' absente du classeur : récupérez les demandes de Baserow' })];

  // 3. Règles par mots-clés (la plus longue l'emporte)
  var sens = entree ? 'Entrée' : 'Sortie', regle = null;
  ctx.regles.forEach(function (x) {
    if ((x.sens === 'Les deux' || x.sens === sens) && has_(textN, x.mot) && (!regle || x.mot.length > regle.mot.length)) regle = x;
  });

  // 4. Nom de l'exposant : jamais accepté sans vérification
  if (entree && !regle) {
    var complets = [], familles = [];
    ctx.demandes.forEach(function (d) {
      if (d.statut === 'Annulé') return;
      var p = norm_(d.prenom), n = norm_(d.nom);
      if (n.length < 2) return;
      if (p && (has_(textN, p + ' ' + n) || has_(textN, n + ' ' + p) || (has_(commN, p) && has_(commN, n)))) complets.push(d);
      else if (has_(textN, n)) familles.push(d);
    });
    var liste = complets.length ? complets : familles;
    var exacts = liste.filter(function (d) { return d.reste > 0.005 && eq_(d.reste, tx.amount); });
    if (exacts.length === 1)
      return [paiement(exacts[0], tx.amount, 'À vérifier', complets.length ? 'Reconnu par le nom et le montant' : 'Reconnu par le nom de famille et le montant')];
    if (liste.length)
      return [ligne({ cat: 'Stands', remarque: 'Demande à préciser : ' + liste.slice(0, 5).map(function (d) { return d.numero + ' ' + d.prenom + ' ' + d.nom; }).join(', ') })];
  }
  if (regle)
    return [ligne({ cat: regle.cat, statut: 'À vérifier', libelle: ((regle.label || regle.cat) + (tx.comm ? ' : ' + tx.comm : '')).slice(0, 90),
      remarque: 'Classé par le mot « ' + regle.motBrut + ' »' })];
  return [ligne({})];
}

// ============================================================ E-mails
function ibanValable_(iban) {
  var s = String(iban || '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  var n = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, function (c) { return c.charCodeAt(0) - 55; }), r = 0;
  for (var i = 0; i < n.length; i++) r = (r * 10 + Number(n[i])) % 97;
  return r === 1;
}
function emailValable_(e) { return /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(String(e || '')); }
function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function fill_(modele, vars) {
  return String(modele || '').replace(/\{([A-Z_]+)\}/g, function (m, k) { return k in vars ? vars[k] : m; });
}
var BOUTON = { fr: 'Payer et télécharger le PDF', en: 'Pay and download the PDF', nl: 'Betalen en de pdf downloaden' };

function lienPaiement_(d, montant, site) {
  var page = { en: 'pay.html', nl: 'betalen.html' }[d.langue] || 'payer.html', e = encodeURIComponent;
  var code = Object.keys(JOURS).filter(function (k) { return JOURS[k] === d.jours; })[0] || '';
  return String(site).replace(/\/?$/, '/') + page + '#demande=' + d.numero + '&montant=' + montant.toFixed(2) +
    '&nom=' + e(d.prenom + ' ' + d.nom) + '&facade=' + Number(d.facade || 0).toFixed(2) + '&profondeur=' + Number(d.profondeur || 0).toFixed(2) +
    '&jours=' + code + '&zone=' + e(d.zone) + '&emplacement=' + e(d.emplacement);
}
function mailHtml_(texte, lien, langue, P) {
  var corps = texte.split(/\n\s*\n/).map(function (b) {
    if (b.trim() === lien) return '<p style="margin:0 0 24px"><a href="' + esc_(lien) + '" style="display:inline-block;padding:13px 24px;border-radius:4px;background:#c4261a;color:#ffffff;font-weight:700;text-decoration:none">' + BOUTON[langue] + '</a></p>';
    return '<p style="margin:0 0 18px">' + b.split('\n').map(esc_).join('<br>') + '</p>';
  }).join('');
  return '<div style="max-width:600px;margin:0 auto;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#4a4a47">' +
    '<div style="padding:24px 20px;border-bottom:1px solid #dcdedf"><img src="' + esc_(String(P.site).replace(/\/?$/, '/')) + 'images/logo/logo-horizontal.png" width="144" height="52" alt="Brocante de Temploux"></div>' +
    '<div style="padding:28px 20px 10px">' + corps + '</div>' +
    '<div style="padding:20px;border-top:1px solid #dcdedf;font-size:14px">' + esc_(P.beneficiaire) + '<br>' + esc_(P.adresse_reservation) + '<br>' + esc_(P.adresse_general) + '</div></div>';
}

/** Le nombre de places d'une demande. La colonne Emplacement contient « 2 places », ou un ancien code comme « A-07 », qui en vaut une. */
function placesDe_(d) {
  if (!String(d.zone).trim()) return 0;
  var n = /^\s*(\d+)(\s*places?)?\s*$/i.exec(d.emplacement);
  if (n) return Number(n[1]);
  return String(d.emplacement).toUpperCase().split(/[,;|]+/).map(function (c) { return c.trim(); }).filter(function (c, i, t) { return c && t.indexOf(c) === i; }).length;
}
function zoneDe_(d, zones) { var z = String(d.zone).split(/[,;|]/)[0].trim().toUpperCase(); return zones.filter(function (x) { return x.zone === z; })[0] || null; }
/** La rue de la zone, avec le nombre de places s'il y en a plusieurs : pour les e-mails et la confirmation. */
var MOT_PLACES = { fr: 'places', en: 'pitches', nl: 'plaatsen' };
function lieu_(d, zones, langue) {
  var z = zoneDe_(d, zones), n = placesDe_(d);
  return (z ? z.rue : d.emplacement) + (z && n > 1 ? ' (' + n + ' ' + MOT_PLACES[langue] + ')' : '');
}
/** Pourquoi cette demande ne peut pas garder ses places, ou « ». Une place peut servir le samedi à l'un et le dimanche à l'autre. */
function complet_(d, demandes, zones) {
  var z = zoneDe_(d, zones);
  if (!z) return 'La zone ' + d.zone + ' n\'existe pas dans l\'onglet Paramètres';
  if (z.places === null) return ''; // le comité n'a pas encore rempli le nombre de places
  var pris = Math.max.apply(null, [JOURS.samedi, JOURS.dimanche].filter(function (j) { return d.jours === JOURS.deux_jours || d.jours === j; }).map(function (j) {
    return demandes.reduce(function (n, o) {
      return o.numero !== d.numero && o.statut !== 'Annulé' && zoneDe_(o, zones) === z && (o.jours === JOURS.deux_jours || o.jours === j) ? n + placesDe_(o) : n;
    }, 0);
  }).concat(0));
  var reste = z.places - pris, faut = placesDe_(d);
  if (reste >= faut) return '';
  return reste > 0 ? 'Il reste ' + reste + (reste > 1 ? ' places' : ' place') + ' dans la zone ' + z.zone + ', et il en faut ' + faut : 'La zone ' + z.zone + ' est complète';
}
/** Un e-mail à partir du modèle de la bonne langue. */
function composer_(ctx, type, d, montant) {
  var P = ctx.params, langue = BOUTON[d.langue] ? d.langue : 'fr';
  var modele = ctx.modeles[type + '|' + langue] || ctx.modeles[type + '|fr'];
  if (!modele) throw new Error('Modèle absent dans « Modèles e-mails » : ' + type + ', ' + langue);
  var lien = lienPaiement_(d, montant, P.site);
  var vars = {
    PRENOM: d.prenom, NUMERO: d.numero, MONTANT: eur_(montant), COMPTE: P.iban, BENEFICIAIRE: P.beneficiaire,
    COMMUNICATION: communication_(d.numero), STAND: d.facade + ' m sur ' + d.profondeur + ' m', ZONE: d.zone,
    EMPLACEMENT: lieu_(d, ctx.zones, langue), LIEN: lien, SIGNATURE: P.signature
  };
  var texte = fill_(modele.message, vars);
  return { type: type, numero: d.numero, ligne: d.ligne, to: d.email, montant: montant, objet: fill_(modele.objet, vars).replace(/\s+/g, ' '), texte: texte, html: mailHtml_(texte, lien, langue, P) };
}

/** type : Demande, Rappel ou Confirmation. envois[numero][type] = date du dernier e-mail. */
function buildEmails_(ctx, type, today, rappelsMax) {
  var P = ctx.params, out = [], ecartes = [], trop = 0;
  ctx.demandes.forEach(function (d) {
    var deja = ctx.envois[d.numero] || {}, montant;
    var demandeLe = [d.demandeLe, deja.Demande].filter(Boolean).sort(function (a, b) { return b - a; })[0];
    if (type === 'Confirmation') {
      if (d.paiement !== 'Payé' || !(d.recu > 0) || deja.Confirmation) return;
      if (ctx.aVerifier[d.numero]) { ecartes.push(d.numero + ' : paiement encore à vérifier dans le Journal'); return; }
      montant = d.recu;
    } else {
      if (d.statut === 'Annulé' || (d.montant && d.reste <= 0.005)) return;
      if (type === 'Demande') { // dire pourquoi une demande ne part pas, au lieu de se taire
        if (deja.Demande) return;
        if (demandeLe) { if (d.origine === 'Site' || d.statut === 'À payer') ecartes.push(d.numero + ' : « Paiement demandé le » est déjà rempli (colonne AD), videz la case pour envoyer l\'e-mail'); return; }
        var manque = [!d.montant && 'montant', !d.zone && 'zone', !d.emplacement && 'emplacement', d.statut !== 'À payer' && 'statut « À payer »'].filter(Boolean);
        if (manque.length) { ecartes.push(d.numero + ' : manque ' + manque.join(', ')); return; }
      }
      if (d.statut !== 'À payer' || !(d.reste > 0.005)) return;
      if (type === 'Rappel') {
        if (!demandeLe || (rappelsMax && (deja.nbRappels || 0) >= rappelsMax)) return;
        var dernier = [demandeLe, d.rappelLe, deja.Rappel].filter(Boolean).sort(function (a, b) { return b - a; })[0];
        if ((today - dernier) / 864e5 < P.jours_rappel) { trop++; return; }
      }
      montant = d.reste;
    }
    if (!d.zone || !d.emplacement) { ecartes.push(d.numero + ' : zone ou emplacement manquant'); return; }
    if (!emailValable_(d.email)) { ecartes.push(d.numero + ' : adresse e-mail manquante ou incorrecte'); return; }
    var refus = type === 'Demande' && complet_(d, ctx.demandes, ctx.zones);
    if (refus) { ecartes.push(d.numero + ' : ' + refus); return; }
    out.push(composer_(ctx, type, d, montant));
  });
  return { emails: out, ecartes: ecartes, trop: trop };
}

// ============================================================ Lecture du classeur
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sh_(nom) {
  var s = ss_().getSheetByName(nom);
  if (!s) throw new Error('Onglet « ' + nom + ' » introuvable.');
  return s;
}
function lire_(nom, nbCol) {
  var s = sh_(nom), n = s.getMaxRows() - L1 + 1;
  return n > 0 ? s.getRange(L1, 1, n, nbCol).getValues() : [];
}
/** Nombre de lignes jusqu'à la dernière où l'une des colonnes indiquées est remplie. */
function remplies_(valeurs, colonnes) {
  for (var i = valeurs.length - 1; i >= 0; i--)
    if (colonnes.some(function (c) { return valeurs[i][c] !== '' && valeurs[i][c] != null; })) return i + 1;
  return 0;
}
function assezDeLignes_(s, derniere) {
  var max = s.getMaxRows();
  if (derniere > max) s.insertRowsAfter(max, derniere - max + 100);
}
/** Un texte venu de l'extérieur qui commence par = ou + ne doit jamais devenir une formule. */
function texte_(v) {
  var t = String(v == null ? '' : v);
  return /^[=+\-@']/.test(t) ? "'" + t : t;
}
function params_() {
  var P = {};
  lire_('Paramètres', 4).forEach(function (r) { if (r[3]) P[String(r[3]).trim()] = r[1]; });
  P.jours_rappel = Number(P.jours_rappel) || 14;
  P.import_depuis = P.import_depuis instanceof Date ? P.import_depuis : null;
  return P;
}
function noterParam_(cle, valeur) {
  lire_('Paramètres', 4).some(function (r, i) {
    if (String(r[3]).trim() !== cle) return false;
    sh_('Paramètres').getRange(L1 + i, 2).setValue(valeur); return true;
  });
}
/** Les zones, une ligne chacune dans Paramètres : « Zone A : la rue », et le nombre de places. Le comité peut changer la rue, le nombre, ou ajouter une zone. */
var RUES = { A: 'Rue Arsène Grosjean', B: 'Route de Spy', C: 'Rue Saint-Fargeau Ponthierry', D: 'Rue Lieutenant-Colonel Maniette', E: 'Rue Lieutenant-Colonel Maniette, fin de la rue',
  F: 'Rue Visart de Bocarmé', G: 'Rue Saint-Antoine', H: 'Rue Sainte-Wivinne', I: 'Rue de Geugnet', J: 'Route de Spy', M: 'Rue Commandant Materne', CH: 'Chapiteau, place Jacques Madelin' };
function zones_() {
  var lire = function () {
    var chapiteau = {};
    // Le type reste dans Emplacements : le prix calculé de l'onglet Demandes le lit là aussi.
    lire_('Emplacements', 3).forEach(function (r) { var z = String(r[1]).trim().toUpperCase(); if (z && !(z in chapiteau)) chapiteau[z] = r[2] === 'Chapiteau'; });
    var vues = {}, zones = [];
    lire_('Paramètres', 2).forEach(function (r) {
      var m = /^\s*zone\s+([a-z]{1,2})\s*:\s*(.*)$/i.exec(r[0]), n = /^\s*(\d+)/.exec(r[1]); if (!m) return;
      var z = m[1].toUpperCase(); if (vues[z]) return;
      vues[z] = true; zones.push({ zone: z, rue: m[2].trim(), places: n ? Number(n[1]) : null, type: chapiteau[z] ? 'Chapiteau' : 'Circuit' });
    });
    return zones.sort(function (a, b) { return a.zone < b.zone ? -1 : 1; });
  };
  var zones = lire(); if (zones.length) return zones;
  // Première fois : les lignes s'ajoutent sous les réglages, avec un nombre à remplir.
  var s = sh_('Paramètres'), noms = Object.keys(RUES), avant = remplies_(lire_('Paramètres', 4), [0, 3]), ligne = L1 + avant + 1;
  assezDeLignes_(s, ligne + noms.length);
  if (avant) s.getRange(L1, 1, 1, 4).copyTo(s.getRange(ligne + 1, 1, noms.length, 4)); // même présentation que les autres réglages
  s.getRange(ligne + 1, 2, noms.length, 1).setNumberFormat('0').setBackground('#fff5b8');
  s.getRange(ligne, 1, 1 + noms.length, 4).setValues([['Zones et nombre de places', '', '', '']].concat(noms.map(function (z) {
    return ['Zone ' + z + ' : ' + RUES[z], '', 'Écrivez le nombre de places. Vous pouvez aussi corriger la rue, après les deux-points.', 'places_' + z];
  })));
  s.getRange(ligne, 1).setFontWeight('bold');
  return lire();
}
function date_(v) { return v instanceof Date ? v : null; }

function contexte_() {
  SpreadsheetApp.flush();
  var ctx = { params: params_(), zones: zones_(), demandes: [], parNumero: {}, regles: [], modeles: {}, envois: {}, aVerifier: {} };
  lire_('Demandes', D_NB).forEach(function (r, i) {
    if (!r[0]) return;
    var d = {
      ligne: L1 + i, brut: r, recueLe: date_(r[28]), accuseLe: date_(r[C_ACCUSE - 1]), origine: r[C_ORIGINE - 1],
      numero: String(r[0]).trim(), statut: r[1], nom: String(r[2]), prenom: String(r[3]), jours: r[5], facade: r[6], profondeur: r[7],
      zone: String(r[8]), emplacement: String(r[9]), montant: Number(r[10]) || 0, recu: Number(r[12]) || 0, reste: round2_(Number(r[13]) || 0),
      paiement: r[14], email: String(r[16]).trim(), langue: String(r[18]), demandeLe: date_(r[29]), rappelLe: date_(r[31])
    };
    ctx.demandes.push(d); ctx.parNumero[d.numero] = d;
  });
  lire_('Règles', 4).forEach(function (r) {
    if (r[0] && r[2]) ctx.regles.push({ mot: norm_(r[0]), motBrut: r[0], sens: r[1] || 'Les deux', cat: r[2], label: r[3] });
  });
  lire_('Modèles e-mails', 4).forEach(function (r) { if (r[0]) ctx.modeles[r[0] + '|' + r[1]] = { objet: r[2], message: r[3] }; });
  lire_('Envois', 6).forEach(function (r) {
    if (!(r[0] instanceof Date) || !r[3]) return;
    var e = ctx.envois[r[3]] = ctx.envois[r[3]] || {};
    if (!e[r[1]] || e[r[1]] < r[0]) { e[r[1]] = r[0]; e.modes = e.modes || {}; e.modes[r[1]] = String(r[2]); e.montants = e.montants || {}; e.montants[r[1]] = Number(r[5]) || 0; }
    if (r[1] === 'Rappel') e.nbRappels = (e.nbRappels || 0) + 1;
  });
  lire_('Journal', J_NB).forEach(function (r) { if (r[6] && /^À/.test(r[9])) ctx.aVerifier[String(r[6]).trim()] = true; });
  return ctx;
}

// ============================================================ Menu
function onOpen() {
  // Un compte Google réglé sur un autre pays décale les dates d'un jour.
  try { if (ss_().getSpreadsheetTimeZone() !== 'Europe/Brussels') ss_().setSpreadsheetTimeZone('Europe/Brussels'); } catch (e) { console.error(e); }
  try { zones_(); } catch (e) { console.error(e); } // ajoute les zones dans Paramètres si elles manquent
  SpreadsheetApp.getUi().createMenu('Brocante')
    .addItem('Récupérer les demandes de Baserow', 'menuBaserow')
    .addItem('Importer un relevé bancaire (CSV)…', 'menuImport')
    .addItem('Contrôler le Journal avec un relevé (CSV)…', 'menuControle')
    .addSeparator()
    .addItem('E-mails : demandes de paiement…', 'menuDemandes')
    .addItem('E-mails : rappels…', 'menuRappels')
    .addItem('E-mails : confirmations de paiement…', 'menuConfirmations')
    .addSeparator()
    .addItem('E-mails automatiques : activer ou arrêter…', 'menuAutomatique')
    .addItem('Dossiers Drive et sauvegardes…', 'menuDossiers')
    .addItem('Relier le site…', 'menuSite')
    .addItem('Clé Baserow…', 'menuCle')
    .addToUi();
}
function menuImport() { fenetreFichier_('Importer un relevé bancaire', 'Importer', 'importCsvText'); }
function menuControle() { fenetreFichier_('Contrôler le Journal avec un relevé', 'Contrôler', 'checkCsvText'); }
function menuDemandes() { envoyer_('Demande'); }
function menuRappels() { envoyer_('Rappel'); }
function menuConfirmations() { envoyer_('Confirmation'); }

// ------------------------------------------------------------ Baserow (lecture seule)
function menuCle() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Clé Baserow', 'Collez le « database token » de Baserow, avec le seul droit de lecture. Laissez vide pour effacer la clé.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var cle = r.getResponseText().trim(), props = PropertiesService.getUserProperties();
  if (cle) props.setProperty('BASEROW_CLE', cle); else props.deleteProperty('BASEROW_CLE');
  ui.alert(cle ? 'Clé enregistrée pour votre compte Google. Elle n\'est pas écrite dans le classeur.' : 'Clé effacée.');
}
function lireBaserow_(P, table) {
  var cle = PropertiesService.getUserProperties().getProperty('BASEROW_CLE');
  if (!cle) throw new Error('Donnez d\'abord la clé : menu Brocante > Clé Baserow.');
  var out = [], page = 1, suite = true;
  while (suite) {
    var rep = UrlFetchApp.fetch(String(P.baserow).replace(/\/$/, '') + '/api/database/rows/table/' + Number(table) +
      '/?user_field_names=true&size=200&page=' + page, { headers: { Authorization: 'Token ' + cle }, muteHttpExceptions: true });
    if (rep.getResponseCode() !== 200) throw new Error('Baserow a refusé la lecture de la table ' + table + ' (code ' + rep.getResponseCode() + '). Vérifiez la clé et ses droits.');
    var corps = JSON.parse(rep.getContentText());
    out = out.concat(corps.results); suite = !!corps.next; page++;
  }
  return out;
}
/** Une demande de Baserow ou du site devient [colonnes A à K, colonnes Q à AO]. */
function ligneDemande_(r, origine) {
  var c = function (v) { return v && typeof v === 'object' ? v.value : v || ''; }, t = texte_;
  var n = function (v) { return v === null || v === undefined || v === '' ? '' : Number(v); };
  var d = function (v) { return v ? (/T/.test(v) ? new Date(v) : parseDate_(v)) : ''; };
  return [
    [t(r.numero), ETATS[c(r.statut)] || c(r.statut), t(r.nom), t(r.prenom), TYPES[c(r.situation)] || c(r.situation), JOURS[c(r.jours)] || c(r.jours),
      n(r.facade), n(r.profondeur), t(r.zone), t(r.emplacement), n(r.montant)],
    [t(r.email), t(r.gsm), c(r.langue), GENRES[c(r.genre)] || c(r.genre), t([r.rue, r.numero_maison].filter(Boolean).join(' ')),
      t(r.code_postal), t(r.localite), t(r.tva), n(r.laissez_passer), t(r.remarque), t(r.note), n(r.edition),
      d(r.recue_le), d(r.paiement_demande_le), d(r.paye_le), d(r.rappel_le),
      t(r.circuits), t(r.collections), t(r.emplacements_souhaites), t(r.telephone), d(r.modifiee_le), '', n(r.envois), origine || 'Baserow', t(r.reference)]
  ];
}
function menuBaserow() {
  var ui = SpreadsheetApp.getUi(), lock = LockService.getDocumentLock(); lock.waitLock(20000);
  try {
    var P = params_();
    var demandes = lireBaserow_(P, P.table_demandes).filter(function (r) { return r.numero && (!P.edition || Number(r.edition) === Number(P.edition)); })
      .sort(function (a, b) { return a.numero < b.numero ? -1 : 1; });
    var places = lireBaserow_(P, P.table_emplacements).filter(function (r) { return r.Name; });
    var actuelles = lire_('Demandes', D_NB), avant = remplies_(actuelles, [0]), n = demandes.length, note = '';
    if (!n && avant) { ui.alert('Baserow ne donne aucune demande pour l\'édition ' + P.edition + '. Le classeur n\'a pas été changé.'); return; }
    if (actuelles.some(function (r) { return r[C_ORIGINE - 1] === 'Site'; })) {
      // Le site écrit déjà ici : on ajoute ce qui manque, sans toucher aux lignes présentes.
      var refs = {}, nums = {};
      actuelles.forEach(function (r) { if (r[0]) { nums[r[0]] = r[C_REFERENCE - 1] || '?'; if (r[C_REFERENCE - 1]) refs[r[C_REFERENCE - 1]] = true; } });
      var memes = demandes.filter(function (r) { return nums[r.numero] && nums[r.numero] !== r.reference; });
      demandes = demandes.filter(function (r) { return !nums[r.numero] && !refs[r.reference]; });
      n = demandes.length;
      note = '\n\nLe site écrit déjà dans ce classeur : les lignes présentes n\'ont pas été changées.' +
        (memes.length ? '\nNuméro déjà pris par une autre demande, à recopier à la main : ' + memes.map(function (r) { return r.numero; }).join(', ') : '');
      if (n) ecrireDemandes_(L1 + avant, demandes.map(function (r) { return ligneDemande_(r); }), n);
      demandes = actuelles.filter(function (r) { return r[0]; }).map(function (r) { return { numero: r[0] }; }).concat(demandes);
    } else if (n) ecrireDemandes_(L1, demandes.map(function (r) { return ligneDemande_(r); }), Math.max(n, avant));
    if (places.length) ecrirePlaces_(places);
    noterParam_('derniere_synchro', new Date());
    var connus = {}, perdus = {};
    demandes.forEach(function (r) { connus[r.numero] = true; });
    lire_('Journal', J_NB).forEach(function (r) { var x = String(r[6]).trim(); if (x && !connus[x]) perdus[x] = true; });
    ui.alert(n + ' demande(s) et ' + places.length + ' emplacement(s) récupérés.' + note +
      (Object.keys(perdus).length ? '\n\nLe Journal cite des demandes absentes de Baserow : ' + Object.keys(perdus).join(', ') : ''));
  } finally { lock.releaseLock(); }
}
/** Écrit des demandes à partir d'une ligne. Les lignes en plus, jusqu'à « total », sont vidées. */
function ecrireDemandes_(ligne, demandes, total) {
  var s = sh_('Demandes'), max = s.getMaxRows(), suite = D_NB - D_SUITE + 1;
  if (ligne + total - 1 > max) { // recopie formats et formules sur les nouvelles lignes
    assezDeLignes_(s, ligne + total - 1);
    var plus = s.getMaxRows() - max;
    var toutes = s.getMaxColumns(); // après AO : la communication, calculée
    s.getRange(L1, 1, 1, toutes).copyTo(s.getRange(max + 1, 1, plus, toutes));
    s.getRange(max + 1, 1, plus, D_CALC - 1).clearContent();
    s.getRange(max + 1, D_SUITE, plus, suite).clearContent();
  }
  var bloc = function (k, largeur) {
    var v = demandes.map(function (l) { return l[k]; });
    while (v.length < total) v.push(new Array(largeur).fill(''));
    return v;
  };
  s.getRange(ligne, 1, total, D_CALC - 1).setValues(bloc(0, D_CALC - 1));
  s.getRange(ligne, D_SUITE, total, suite).setValues(bloc(1, suite));
}
function ecrirePlaces_(places) {
  var s = sh_('Emplacements'), avant = remplies_(lire_('Emplacements', 1), [0]), max = s.getMaxRows();
  if (L1 + places.length - 1 > max) {
    assezDeLignes_(s, L1 + places.length - 1);
    s.getRange(L1, 1, 1, 9).copyTo(s.getRange(max + 1, 1, s.getMaxRows() - max, 9));
    s.getRange(max + 1, 1, s.getMaxRows() - max, 7).clearContent();
  }
  var v = places.map(function (r) {
    var type = r['Type d’emplacement'];
    return [texte_(r.Name), texte_(r.Zone), type ? type.value : '', texte_([r.Rue, r.Adresse].filter(Boolean).join(' ')),
      r['Largeur (m)'] ? Number(r['Largeur (m)']) : '', r['Profondeur (m)'] ? Number(r['Profondeur (m)']) : '', r.Active ? 'Oui' : 'Non'];
  });
  var carte = places.map(function (r) { return [r.Latitude ? Number(r.Latitude) : '', r.Longitude ? Number(r.Longitude) : '', texte_(r.Notes)]; });
  while (v.length < avant) { v.push(['', '', '', '', '', '', '']); carte.push(['', '', '']); }
  s.getRange(L1, 1, v.length, 7).setValues(v);
  s.getRange(L1, 10, v.length, 3).setValues(carte); // J à L : position sur la carte du comité, remarque
}

// ------------------------------------------------------------ Relevé bancaire
function fenetreFichier_(titre, bouton, fonction) {
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial;font-size:13px"><p>Téléchargez les opérations sur le site de la banque, au format <b>CSV</b>, puis choisissez le fichier :</p>' +
    '<input type="file" id="f" accept=".csv,.txt"><br><br><button id="b" onclick="go()">' + bouton + '</button> <span id="s"></span>' +
    '<pre id="r" style="white-space:pre-wrap"></pre></div><script>' +
    'function el(i){return document.getElementById(i)}' +
    'function lire(f,e){return new Promise(function(ok){var r=new FileReader();r.onload=function(){ok(r.result)};r.readAsText(f,e)})}' +
    'function fin(t){el("s").textContent="";el("r").textContent=t;el("b").disabled=false}' +
    'async function go(){var f=el("f").files[0];if(!f)return;el("b").disabled=true;el("s").textContent="En cours…";' +
    'var t=await lire(f,"utf-8");if(t.indexOf("\\ufffd")>=0)t=await lire(f,"windows-1252");' +
    'google.script.run.withSuccessHandler(fin).withFailureHandler(function(e){fin("Erreur : "+e.message)}).' + fonction + '(t,f.name)}' +
    '</script>').setWidth(560).setHeight(420);
  SpreadsheetApp.getUi().showModalDialog(html, titre);
}
function lireReleve_(text, P) {
  var rows = parseCsv_(text);
  var map = detectColumns_(rows, { date: P.csv_date, montant: P.csv_montant, communication: P.csv_communication, contrepartie: P.csv_contrepartie });
  if (!map) throw new Error('Colonnes non reconnues. Première ligne lue : ' + (rows[0] || []).join(' | ') + '\nRecopiez les titres des colonnes dans Paramètres.');
  return { map: map, txs: chronoSort_(toTransactions_(rows, map)) };
}
function noterSolde_(fin, P) {
  if (!fin || (P.solde_reel_date instanceof Date && P.solde_reel_date > fin.d)) return; // un ancien relevé ne remplace pas un solde récent
  noterParam_('solde_reel', fin.v); noterParam_('solde_reel_date', fin.d);
}
function importCsvText(text, fichier) {
  var lock = LockService.getDocumentLock(); lock.waitLock(20000);
  try { return importer_(text, fichier); } finally { lock.releaseLock(); }
}
/** Un virement déjà noté depuis la page du comité : la ligne du relevé prend sa place, l'argent ne compte pas deux fois. */
function dejaNote_(tx, notes, ctx) {
  var cites = numerosStructures_(tx.comm).concat(numerosEcrits_(tx.comm)), texte = norm_(tx.name + ' ' + tx.comm);
  var memes = notes.filter(function (x) { return !x.pris && eq_(x.montant, tx.amount); });
  var parNom = memes.filter(function (x) {
    var d = ctx.parNumero[x.numero]; return d && !cites.length && has_(texte, norm_(d.nom)) && has_(texte, norm_(d.prenom));
  });
  return memes.filter(function (x) { return cites.indexOf(x.numero) >= 0; })[0] || (parNom.length === 1 ? parNom[0] : null);
}
function importer_(text, fichier) {
  var ctx = contexte_(), P = ctx.params, rel = lireReleve_(text, P), map = rel.map, s = sh_('Journal');
  var journal = lire_('Journal', J_NB), n = remplies_(journal, [0, 1, 3, 4, 6, 11]), connus = {}, out = [], deja = 0, avant = 0, remplaces = 0;
  var notes = [];
  var compte = { 'Auto ✓': 0, 'À vérifier': 0, 'À classer': 0 };
  journal.forEach(function (r, i) {
    if (/^page\|/.test(r[11]) && r[2] === 'Banque') notes.push({ ligne: L1 + i, numero: String(r[6]).trim(), montant: Number(r[3]) || 0 });
  });
  journal.forEach(function (r) { if (r[11]) connus[String(r[11]).split('#')[0]] = true; });
  rel.txs.forEach(function (tx) {
    if (P.import_depuis && tx.date < P.import_depuis) { avant++; return; }
    if (connus[tx.id]) { deja++; return; }
    var note = tx.amount > 0 && dejaNote_(tx, notes, ctx);
    if (note) {
      note.pris = true; remplaces++;
      s.getRange(note.ligne, 1).setValue(tx.date);
      s.getRange(note.ligne, 8, 1, 5).setValues([[texte_(tx.name), texte_(tx.comm), 'Auto ✓', 'Noté par le comité, retrouvé dans le relevé', tx.id]]);
      return;
    }
    matchTransaction_(tx, ctx).forEach(function (l) {
      compte[l.statut]++;
      out.push([l.date, texte_(l.libelle), l.compte, l.entree, l.sortie, l.cat, l.numero, texte_(l.tiers), texte_(l.comm), l.statut, texte_(l.remarque), l.id]);
    });
  });
  if (out.length) {
    assezDeLignes_(s, L1 + n + out.length - 1);
    [2, 3, 6, 7, 8, 9, 10, 11, 12].forEach(function (c) { s.getRange(L1 + n, c, out.length, 1).setNumberFormat('@'); });
    s.getRange(L1 + n, 1, out.length, J_NB).setValues(out);
  }
  var fin = closingBalance_(rel.txs); noterSolde_(fin, P);
  var titre = function (i) { return i >= 0 ? map.headers[i] : 'aucune'; };
  return fichier + ' : ' + rel.txs.length + ' opération(s) lue(s), ' + out.length + ' ligne(s) ajoutée(s) au Journal.\n' +
    '  Reconnues seules : ' + compte['Auto ✓'] + '\n  À vérifier : ' + compte['À vérifier'] + '\n  À classer : ' + compte['À classer'] + '\n' +
    (remplaces ? '  Déjà notées par le comité, retrouvées : ' + remplaces + '\n' : '') +
    (deja ? deja + ' déjà importée(s), ignorée(s).\n' : '') + (avant ? avant + ' antérieure(s) au ' + dmy_(P.import_depuis) + ', ignorée(s).\n' : '') +
    (fin ? 'Solde de la banque au ' + dmy_(fin.d) + ' : ' + eur_(fin.v) + '\n' : 'Pas de colonne solde dans ce relevé.\n') +
    '\nColonnes utilisées : date « ' + titre(map.date) + ' », montant « ' + (map.amount >= 0 ? titre(map.amount) : titre(map.credit) + ' / ' + titre(map.debit)) +
    ' », communication « ' + (map.comm.map(titre).join(' + ') || 'aucune') + ' », contrepartie « ' + titre(map.name) + ' »';
}

/** Compare un relevé au Journal. N'écrit que dans l'onglet « Contrôle relevé ». */
function comparer_(txs, journal) {
  var parId = {}, manque = [], montant = [], enTrop = [], vus = {};
  if (!txs.length) return { manque: manque, montant: montant, enTrop: enTrop };
  journal.forEach(function (r, i) {
    if (r[2] !== 'Banque' || (r[3] === '' && r[4] === '')) return;
    var id = String(r[11] || '').split('#')[0] || 'main' + i;
    var g = parId[id] = parId[id] || { net: 0, lignes: [], date: r[0], lib: r[1] };
    g.net = round2_(g.net + (Number(r[3]) || 0) - (Number(r[4]) || 0)); g.lignes.push(L1 + i);
  });
  txs.forEach(function (t) {
    vus[t.id] = true;
    var g = parId[t.id];
    if (!g) manque.push([dmy_(t.date), t.amount, t.name, t.comm]);
    else if (!eq_(g.net, t.amount)) montant.push([dmy_(t.date), t.amount, 'Journal : ' + eur_(g.net), 'lignes ' + g.lignes.join(', ')]);
  });
  Object.keys(parId).forEach(function (id) {
    var g = parId[id];
    if (!vus[id] && g.date instanceof Date && g.date >= txs[0].date && g.date <= txs[txs.length - 1].date)
      enTrop.push([dmy_(g.date), g.net, g.lib, 'lignes ' + g.lignes.join(', ')]);
  });
  return { manque: manque, montant: montant, enTrop: enTrop };
}
function checkCsvText(text, fichier) {
  var P = params_(), rel = lireReleve_(text, P);
  var txs = rel.txs.filter(function (t) { return !P.import_depuis || t.date >= P.import_depuis; });
  if (!txs.length) throw new Error('Aucune opération dans la période.');
  var c = comparer_(txs, lire_('Journal', J_NB)), out = [['Contrôle du ' + dmy_(new Date()) + ', relevé ' + fichier, '', '', '']];
  [['Opérations du relevé absentes du Journal', c.manque], ['Montant différent dans le Journal', c.montant], ['Lignes Banque du Journal absentes du relevé', c.enTrop]].forEach(function (x) {
    out.push(['', '', '', ''], [x[0] + ' : ' + x[1].length, '', '', '']);
    x[1].forEach(function (l) { out.push([l[0], l[1], texte_(l[2]), texte_(l[3])]); });
  });
  noterSolde_(closingBalance_(rel.txs), P);
  var s = ss_().getSheetByName('Contrôle relevé') || ss_().insertSheet('Contrôle relevé');
  s.clear(); s.getRange(1, 1, out.length, 4).setValues(out);
  [330, 110, 240, 420].forEach(function (w, i) { s.setColumnWidth(i + 1, w); });
  s.activate();
  return 'Résultat dans l\'onglet « Contrôle relevé » :\n  absentes du Journal : ' + c.manque.length + '\n  montants différents : ' + c.montant.length + '\n  en trop : ' + c.enTrop.length;
}

// ------------------------------------------------------------ Envoi des e-mails
function envoyer_(type) {
  var ui = SpreadsheetApp.getUi(), lock = LockService.getDocumentLock(); lock.waitLock(20000);
  try {
    var ctx = contexte_(), P = ctx.params, res = buildEmails_(ctx, type, new Date()), n = res.emails.length;
    var ibanOk = ibanValable_(P.iban), envoi = /envoi/i.test(P.mode) && (ibanOk || type === 'Confirmation');
    var details = (res.ecartes.length ? '\n\nNon préparés :\n' + res.ecartes.slice(0, 15).join('\n') : '') +
      (res.trop ? '\n\n' + res.trop + ' exposant(s) déjà contacté(s) il y a moins de ' + P.jours_rappel + ' jours.' : '');
    if (!n) { ui.alert({ Demande: 'Aucune demande de paiement à envoyer.', Rappel: 'Aucun rappel à envoyer.', Confirmation: 'Aucune confirmation à envoyer.' }[type] + details); return; }
    var pv = ss_().getSheetByName('Aperçu e-mails') || ss_().insertSheet('Aperçu e-mails');
    pv.clear();
    pv.getRange(1, 1, n + 1, 4).setValues([['Adresse', 'Objet', 'Message', 'Montant']].concat(res.emails.map(function (e) { return [texte_(e.to), texte_(e.objet), texte_(e.texte), e.montant]; })));
    pv.getRange(1, 1, 1, 4).setFontWeight('bold'); pv.getRange(2, 1, n, 4).setWrap(true).setVerticalAlignment('top');
    [220, 280, 560, 90].forEach(function (w, i) { pv.setColumnWidth(i + 1, w); });
    pv.activate(); SpreadsheetApp.flush();
    if (envoi && MailApp.getRemainingDailyQuota() < n) {
      ui.alert('Google permet encore ' + MailApp.getRemainingDailyQuota() + ' envoi(s) aujourd\'hui, il en faut ' + n + '. Rien n\'est parti. Passez en mode Brouillon, ou recommencez demain.'); return;
    }
    var question = n + ' e-mail(s) prêt(s), à relire dans l\'onglet « Aperçu e-mails ».' + details +
      (!ibanOk && type !== 'Confirmation' ? '\n\nLe compte (IBAN) de Paramètres n\'est pas valable : seuls des brouillons sont possibles, ne les envoyez pas.' : '') +
      '\n\n' + (envoi ? 'ENVOYER maintenant ?' : 'Créer ces brouillons dans Gmail ?');
    if (ui.alert(type, question, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    var log = sh_('Envois'), ligne = L1 + remplies_(lire_('Envois', 1), [0]), faits = 0;
    assezDeLignes_(log, ligne + n - 1);
    res.emails.forEach(function (e) {
      var opt = { htmlBody: e.html, name: P.signature, replyTo: P.adresse_reservation };
      try { opt.attachments = [document_(ctx, ctx.parNumero[e.numero], e.type, new Date(), e.montant)]; } catch (err) { console.error(err); }
      if (envoi) GmailApp.sendEmail(e.to, e.objet, e.texte, opt); else GmailApp.createDraft(e.to, e.objet, e.texte, opt);
      noterEnvoi_(log, ligne + faits, e, envoi ? 'Envoi' : 'Brouillon');
      faits++;
    });
    ui.alert(faits + (envoi ? ' e-mail(s) envoyé(s).' : ' brouillon(s) créé(s) dans Gmail.'));
  } finally { lock.releaseLock(); }
}

/** Noté un par un : si l'envoi s'arrête au milieu, on sait qui a déjà reçu l'e-mail. */
function noterEnvoi_(log, ligne, e, mode) {
  assezDeLignes_(log, ligne);
  log.getRange(ligne, 1, 1, 6).setValues([[new Date(), e.type, mode, e.numero, texte_(e.to), e.montant]]);
}

// ------------------------------------------------------------ E-mails automatiques, toutes les heures
function menuAutomatique() {
  var ui = SpreadsheetApp.getUi();
  var actifs = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'chaqueHeure'; });
  if (actifs.length) {
    if (ui.alert('E-mails automatiques', 'Ils sont activés. Les arrêter ?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    actifs.forEach(function (t) { ScriptApp.deleteTrigger(t); });
    ui.alert('Arrêtés.'); return;
  }
  if (ui.alert('E-mails automatiques', 'Toutes les heures, le classeur enverra les e-mails permis par le réglage « E-mails automatiques » de Paramètres (actuellement : ' +
    params_().emails_auto + '). Ils partiront de votre adresse Google. Activer ?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  ScriptApp.newTrigger('chaqueHeure').timeBased().everyHours(1).create();
  ui.alert('Activés. Une seule personne du comité doit le faire.');
}
function chaqueHeure() {
  emailsAutomatiques_();
  try { rangerTout_(60); } catch (e) { console.error(e); } // un dossier manqué se rattrape ici
  if (heuresDepuisSauvegarde_() > 30) try { sauvegarder_(); } catch (e) { console.error(e); } // la nuit a manqué
}
function emailsAutomatiques_() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return; // le même verrou que les demandes du site
  try {
    var ctx = contexte_(), P = ctx.params, mode = String(P.emails_auto || 'Non'), maintenant = new Date();
    if (mode === 'Non') return;
    // Accusés de réception restés en attente : page fermée trop tôt, ou limite du jour atteinte
    ctx.demandes.forEach(function (d) {
      var age = d.recueLe ? (maintenant - d.recueLe) / 6e4 : 0;
      if (d.origine !== 'Site' || d.accuseLe || d.statut === 'Annulé' || age < 15 || age > 7 * 1440 || !emailValable_(d.email)) return;
      if (MailApp.getRemainingDailyQuota() > 0) envoyerUn_(ctx, composer_(ctx, 'Accusé', d, 0));
    });
    if (mode !== 'Tous') return;
    ['Confirmation', 'Demande', 'Rappel'].forEach(function (type) {
      if (type !== 'Confirmation' && !ibanValable_(P.iban)) return;
      buildEmails_(ctx, type, maintenant, Number(P.rappels_max) || 2).emails.forEach(function (e) {
        if (MailApp.getRemainingDailyQuota() > 20) envoyerUn_(ctx, e); // 20 envois restent libres pour les nouvelles demandes
      });
    });
  } finally { lock.releaseLock(); }
}
function envoyerUn_(ctx, e, mode) {
  var P = ctx.params, log = sh_('Envois'), ligne = L1 + remplies_(lire_('Envois', 1), [0]), ok = true;
  var options = { htmlBody: e.html, name: P.signature, replyTo: P.adresse_reservation };
  if (DOC[e.type]) try { options.attachments = [document_(ctx, ctx.parNumero[e.numero], e.type, new Date(), e.montant)]; } catch (err) { console.error(err); } // sans PDF plutôt que pas d'e-mail
  try { MailApp.sendEmail(e.to, e.objet, e.texte, options); }
  catch (err) { ok = false; console.error(err); }
  noterEnvoi_(log, ligne, e, ok ? mode || 'Automatique' : 'Échec');
  if (e.type === 'Accusé' && ok) sh_('Demandes').getRange(e.ligne, C_ACCUSE).setValue(new Date());
  return ok;
}

// ------------------------------------------------------------ Le site
// Le site n'appelle jamais ce classeur directement : son petit serveur le fait, avec une clé secrète.
// Pour un exposant, il peut seulement ajouter une demande, corriger une demande « Reçu » et faire partir l'accusé de réception.
// Le reste (COMITE) sert à la page du comité, et demande en plus l'adresse d'un membre de la liste.
function menuSite() {
  var ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties(), cle = props.getProperty('CLE_SITE');
  if (cle) {
    var r = ui.alert('Relier le site', 'Une clé existe déjà. En créer une nouvelle ? L\'ancienne ne marchera plus.', ui.ButtonSet.YES_NO_CANCEL);
    if (r === ui.Button.YES) cle = null; else if (r !== ui.Button.NO) return;
  }
  if (!cle) { cle = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); props.setProperty('CLE_SITE', cle); }
  ui.alert('Relier le site', 'Clé à coller dans Cloudflare, sous le nom SHEET_CLE :\n\n' + cle +
    '\n\nNe l\'envoyez pas par e-mail et ne la mettez pas dans GitHub.\n\nL\'adresse (SHEET_ADRESSE) vient de Apps Script : Déployer > Nouveau déploiement > Application Web, ' +
    'exécuter en tant que « Moi », accès « Tout le monde ».', ui.ButtonSet.OK);
}
function doPost(e) {
  var rep;
  try {
    var c = JSON.parse(e.postData.contents), cle = PropertiesService.getScriptProperties().getProperty('CLE_SITE');
    var actions = { chercher: siteChercher_, creer: siteCreer_, corriger: siteCorriger_, envoi: siteEnvoi_, benevole: siteBenevole_, code: siteCode_, entrer: siteEntrer_ };
    var comite = { tout: comiteTout_, modifier: comiteModifier_, supprimer: comiteSupprimer_, courrier: comiteCourrier_, recu: comiteRecu_, annuler_recu: comiteAnnulerRecu_, releve: comiteReleve_, classer: comiteClasser_, dossier: comiteDossier_,
      benevole_noter: comiteBenevole_, benevole_effacer: comiteEffacerBenevole_, tache_noter: comiteTache_, tache_effacer: comiteEffacerTache_ };
    var possede = function (o) { return Object.prototype.hasOwnProperty.call(o, c.action); };
    if (!cle || c.cle !== cle) rep = { erreur: 'cle' };
    else if (!possede(actions) && !possede(comite)) rep = { erreur: 'action' };
    else {
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        if (possede(actions)) rep = actions[c.action](c);
        else if (!estMembre_(c.membre)) rep = { erreur: 'membre' };
        else {
          rep = comite[c.action](c) || {};
          // La page reçoit le nouvel état avec la réponse : elle n'a pas à redemander la liste.
          if (c.action !== 'tout' && !rep.erreur && !rep.refus && !c.apercu) rep.etat = comiteTout_();
        }
        SpreadsheetApp.flush();
      } finally { lock.releaseLock(); }
    }
  } catch (err) { console.error(err); rep = { erreur: 'interne' }; }
  return ContentService.createTextOutput(JSON.stringify(rep)).setMimeType(ContentService.MimeType.JSON);
}
function ligneOu_(colonne, valeur) {
  var v = lire_('Demandes', D_NB);
  for (var i = 0; i < v.length; i++) if (valeur && String(v[i][colonne - 1]).trim() === String(valeur)) return { ligne: L1 + i, r: v[i] };
  return null;
}
function siteChercher_(c) {
  var x = ligneOu_(C_REFERENCE, c.reference);
  if (!x) return { demande: null };
  var statut = Object.keys(ETATS).filter(function (k) { return ETATS[k] === x.r[1]; })[0] || '';
  return { demande: { numero: String(x.r[0]), statut: statut, recue_le: x.r[28] instanceof Date ? x.r[28].toISOString() : null, envois: Number(x.r[C_ENVOIS - 1]) || 0 } };
}
/** 261227-001 : la date, puis l'ordre du jour. Le dernier numéro donné est retenu : un numéro effacé n'est jamais redonné. */
function numeroSuivant_(jour, dernier, numeros) {
  var ordre = 0;
  [dernier].concat(numeros).forEach(function (n) {
    var m = /^(\d{6})-(\d{3})$/.exec(String(n || ''));
    if (m && m[1] === jour) ordre = Math.max(ordre, Number(m[2]));
  });
  return ordre >= DEMANDES_PAR_JOUR ? null : jour + '-' + ('00' + (ordre + 1)).slice(-3);
}
function siteCreer_(c) {
  if (!/^[0-9a-f]{64}$/.test(String(c.reference)) || !c.demande) return { erreur: 'demande' };
  var deja = ligneOu_(C_REFERENCE, c.reference);
  if (deja) return { numero: String(deja.r[0]) }; // la même page a envoyé deux fois
  var props = PropertiesService.getScriptProperties(), v = lire_('Demandes', 1), maintenant = new Date();
  var numero = numeroSuivant_(Utilities.formatDate(maintenant, 'Europe/Brussels', 'yyMMdd'), props.getProperty('DERNIER_NUMERO'), v.map(function (r) { return r[0]; }));
  if (!numero) return { erreur: 'trop' };
  props.setProperty('DERNIER_NUMERO', numero);
  var d = Object.assign({}, c.demande, { numero: numero, statut: 'recu', envois: 0, reference: c.reference, recue_le: maintenant.toISOString(), modifiee_le: maintenant.toISOString() });
  ecrireDemandes_(L1 + remplies_(v, [0]), [ligneDemande_(d, 'Site')], 1);
  return { numero: numero };
}
function siteCorriger_(c) {
  var x = ligneOu_(1, c.numero);
  if (!x || !c.demande) return { erreur: 'absente' };
  if (x.r[1] !== ETATS.recu) return { erreur: 'traitee' };
  var l = ligneDemande_(Object.assign({}, c.demande, { numero: c.numero, statut: 'recu', modifiee_le: new Date().toISOString() }), x.r[C_ORIGINE - 1]);
  // Ce que le comité ou le script a déjà noté reste : zone, emplacement, montant, note, dates, suivi.
  [9, 10, 11].forEach(function (col) { l[0][col - 1] = texteOuValeur_(x.r[col - 1]); });
  [27, 29, 30, 31, 32, C_ACCUSE, C_ENVOIS, C_REFERENCE].forEach(function (col) { l[1][col - D_SUITE] = texteOuValeur_(x.r[col - 1]); });
  ecrireDemandes_(x.ligne, [l], 1);
  return { numero: c.numero };
}
function texteOuValeur_(v) { return typeof v === 'string' ? texte_(v) : v; }
/** Prévient le comité, avec le PDF, puis confirme à l'exposant. « envoye: false » : l'exposant devra envoyer son PDF lui-même. */
function siteEnvoi_(c) {
  var ctx = contexte_(), P = ctx.params, d = ctx.parNumero[c.numero];
  if (!d) return { erreur: 'absente' };
  var rep = prevenir_(c, ctx, d);
  if (c.pdf) sansCasser_(function () { rangerFormulaire_(ctx, d, c.pdf); }); // après l'e-mail : Drive est plus lent
  return rep;
}
function prevenir_(c, ctx, d) {
  var P = ctx.params;
  var comite = !/^non/i.test(String(P.prevenir_comite)), cell = sh_('Demandes').getRange(d.ligne, C_ENVOIS), deja = Number(cell.getValue()) || 0;
  if (deja >= 3 || String(P.emails_auto || 'Non') === 'Non' || MailApp.getRemainingDailyQuota() < (comite ? 2 : 1)) return { envoye: false };
  cell.setValue(deja + 1);
  if (comite) {
    if (!emailValable_(P.adresse_reservation)) return { envoye: false };
    try {
      MailApp.sendEmail(P.adresse_reservation, '[STAND ' + P.edition + '] ' + d.numero + ' ' + d.prenom + ' ' + d.nom + ', ' + d.jours,
        'Nouvelle demande ' + d.numero + ' de ' + d.prenom + ' ' + d.nom + '.\n' + d.jours + ', ' + d.facade + ' m sur ' + d.profondeur + ' m.\n\nTout est dans le classeur : ' + ss_().getUrl() +
        '\n\nLe formulaire complété est en pièce jointe. « Répondre » écrit à l\'exposant.',
        { name: P.signature, replyTo: emailValable_(d.email) ? d.email : P.adresse_reservation,
          attachments: [Utilities.newBlob(Utilities.base64Decode(c.pdf), 'application/pdf', 'reservation-' + d.numero + '.pdf')] });
    } catch (err) { console.error(err); return { envoye: false }; }
  }
  envoyerUn_(ctx, composer_(ctx, 'Accusé', d, 0));
  return { envoye: true };
}

// ------------------------------------------------------------ Les dossiers Drive
// Un dossier par demande : le formulaire reçu, les demandes de paiement, les rappels et la confirmation, en PDF.
// Rien ne se passe avant « Brocante > Dossiers Drive et sauvegardes » : c'est là que Google demande l'autorisation.
// L'onglet « Dossiers » retient l'adresse de chaque dossier et les documents déjà faits : rien n'est créé deux fois.
var DO_NB = 5, DO_TITRES = ['N° demande', 'Exposant', 'Dossier', 'Identifiant (script)', 'Documents'];
var FORMULAIRES_MAX = 3; // un exposant ne peut pas remplir le Drive
var NOM_RACINE = 'Brocante de Temploux, demandes de stand';

/** Drive ne doit jamais empêcher une réservation ou un e-mail. */
function sansCasser_(faire) { try { if (racineNotee_()) faire(); } catch (e) { console.error(e); } }
function racineNotee_() { return PropertiesService.getScriptProperties().getProperty('DOSSIER_RACINE') || ''; }
function lireDossiers_() { return ss_().getSheetByName('Dossiers') ? lire_('Dossiers', DO_NB) : []; }
function dossierVivant_(id) {
  if (!id) return null;
  try { var f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; }
}
function sousDossier_(parent, nom) {
  var trouves = parent.getFoldersByName(nom);
  return trouves.hasNext() ? trouves.next() : parent.createFolder(nom);
}
function nomDeFichier_(t) { return String(t).replace(/[\\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120); }

/** La ligne de l'onglet « Dossiers » et le dossier Drive de cette demande. Les crée s'ils manquent. */
function dossierDe_(d) {
  var v = lireDossiers_(), i = -1, qui = d.prenom + ' ' + d.nom;
  v.forEach(function (r, k) { if (String(r[0]).trim() === d.numero) i = k; });
  var dossier = i >= 0 ? dossierVivant_(String(v[i][3])) : null, documents = dossier ? String(v[i][4]).split('\n').filter(Boolean) : [];
  if (!dossier) {
    var racine = dossierVivant_(racineNotee_());
    if (!racine) throw new Error('Le dossier Drive des demandes n\'existe plus : menu Brocante > Dossiers Drive et sauvegardes.');
    dossier = sousDossier_(sousDossier_(racine, String(d.brut[27] || '20' + d.numero.slice(0, 2))), nomDeFichier_(d.numero + ' ' + qui));
    // Un dossier retrouvé garde ses documents, même si l'onglet a été effacé.
    for (var f = dossier.getFiles(); f.hasNext();) documents.push(f.next().getName().replace(/\.pdf$/, ''));
  }
  var ligne = L1 + (i >= 0 ? i : remplies_(v, [0])), s = sh_('Dossiers');
  assezDeLignes_(s, ligne);
  var noter = function () { s.getRange(ligne, 1, 1, DO_NB).setValues([[d.numero, texte_(qui), dossier.getUrl(), dossier.getId(), documents.join('\n')]]); };
  noter();
  return { documents: documents, ajouter: function (blob, nom) { dossier.createFile(blob.setName(nom + '.pdf')); documents.push(nom); noter(); } };
}
function rangerFormulaire_(ctx, d, pdf) {
  var x = dossierDe_(d), deja = x.documents.filter(function (n) { return n.indexOf('Demande de stand') === 0; }).length;
  if (deja >= FORMULAIRES_MAX) return;
  x.ajouter(Utilities.newBlob(Utilities.base64Decode(pdf), 'application/pdf', 'x'), 'Demande de stand ' + d.numero + (deja ? ', correction ' + deja : ''));
}
/** Ce qui manque dans le dossier : un PDF par e-mail de paiement vraiment parti. */
function manquants_(ctx, d, documents) {
  var e = ctx.envois[d.numero] || {};
  return ['Demande', 'Rappel', 'Confirmation'].filter(function (type) { return e[type] && !/Brouillon|Échec/.test(e.modes[type]); })
    .map(function (type) { return { type: type, le: e[type], montant: e.montants[type], nom: DOC[type].fr + ' ' + d.numero + ', ' + dmy_(e[type]).replace(/\//g, '-') }; })
    .filter(function (x) { return documents.indexOf(x.nom) < 0; });
}
function ranger_(ctx, d) {
  var x = dossierDe_(d);
  manquants_(ctx, d, x.documents).forEach(function (m) { x.ajouter(document_(ctx, d, m.type, m.le, m.montant), m.nom); });
}
/** Toutes les demandes, une par une : le site peut réserver entre deux. Renvoie ce qui reste à faire. */
function rangerTout_(secondes) {
  if (!racineNotee_()) return { faits: 0, restent: 0 };
  var debut = new Date(), ctx = contexte_(), faits = 0, connus = {};
  lireDossiers_().forEach(function (r) { if (r[3]) connus[String(r[0]).trim()] = String(r[4]).split('\n'); });
  var aFaire = ctx.demandes.filter(function (d) { return !connus[d.numero] ? d.statut !== 'Annulé' : manquants_(ctx, d, connus[d.numero]).length; });
  for (var i = 0; i < aFaire.length && new Date() - debut < secondes * 1000; i++) {
    var lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) break;
    try {
      var frais = contexte_(), d = frais.parNumero[aFaire[i].numero]; // effacée ou changée entre-temps ?
      if (d) ranger_(frais, d);
      SpreadsheetApp.flush(); faits++;
    } finally { lock.releaseLock(); }
  }
  return { faits: faits, restent: aFaire.length - faits };
}
/** « Effacer pour toujours » met aussi le dossier à la corbeille de Drive, où il reste 30 jours. */
function jeterDossier_(numero) {
  lireDossiers_().some(function (r, i) {
    if (String(r[0]).trim() !== numero) return false;
    var f = dossierVivant_(String(r[3])); if (f) f.setTrashed(true);
    sh_('Dossiers').deleteRow(L1 + i); return true;
  });
}
function comiteDossier_(c) {
  var ctx = contexte_(), d = ctx.parNumero[c.numero];
  if (!d) return { erreur: 'absente' };
  if (!racineNotee_()) return { refus: 'Les dossiers Drive ne sont pas encore activés. Dans le Google Sheet : Brocante > Dossiers Drive et sauvegardes' };
  try { if (c.pdf) rangerFormulaire_(ctx, d, c.pdf); ranger_(ctx, d); } catch (e) { console.error(e); return { refus: 'Google Drive n\'a pas pu ranger ce dossier. ' + e.message }; }
}
function menuDossiers() {
  var ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties(), racine = dossierVivant_(racineNotee_());
  if (!racine) {
    var r = ui.prompt('Dossiers Drive', 'Laissez vide pour créer un nouveau dossier « ' + NOM_RACINE + ' » dans votre Drive.\n\nOu collez l\'adresse d\'un dossier Drive qui existe déjà : les dossiers des demandes seront créés dedans.', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    var adresse = r.getResponseText().trim(), id = (/[\w-]{25,}/.exec(adresse) || [])[0];
    racine = adresse ? dossierVivant_(id) : DriveApp.createFolder(NOM_RACINE);
    if (!racine) { ui.alert('Dossier introuvable. Ouvrez-le dans Drive, puis copiez l\'adresse affichée en haut du navigateur.'); return; }
    var acces = ''; try { acces = String(racine.getSharingAccess()); } catch (e) { console.error(e); } // refusé dans un Drive partagé
    if (/ANYONE/.test(acces)) { ui.alert('Ce dossier est ouvert à toute personne qui a le lien. Les demandes contiennent des adresses et des téléphones : limitez d\'abord son partage, puis recommencez.'); return; }
    props.setProperty('DOSSIER_RACINE', racine.getId());
  }
  if (!ss_().getSheetByName('Dossiers')) {
    var s = ss_().insertSheet('Dossiers');
    s.getRange(1, 1).setValue('Dossiers Drive');
    s.getRange(2, 1).setValue('Rempli par le script. Ne modifiez pas cet onglet.');
    s.getRange(L1 - 1, 1, 1, DO_NB).setValues([DO_TITRES]).setFontWeight('bold');
    s.setFrozenRows(L1 - 1);
    [110, 200, 420, 120, 420].forEach(function (w, i) { s.setColumnWidth(i + 1, w); });
    s.hideColumns(4);
  }
  // La sauvegarde de la nuit, même si les e-mails automatiques sont arrêtés
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'chaqueNuit'; })) ScriptApp.newTrigger('chaqueNuit').timeBased().everyDays(1).atHour(3).create();
  if (props.getProperty('DOCUMENTS_VERSION') !== DOCUMENTS_VERSION) { refaireDocuments_(); props.setProperty('DOCUMENTS_VERSION', DOCUMENTS_VERSION); }
  var bilan = rangerTout_(200), copie;
  try { sauvegarder_(); copie = 'Sauvegarde faite. La prochaine se fera seule cette nuit, puis chaque nuit.'; } catch (e) { console.error(e); copie = 'La sauvegarde n\'a pas marché : ' + e.message; }
  ui.alert('Dossiers Drive et sauvegardes', copie + '\n\n' + bilan.faits + ' dossier(s) créé(s) ou complété(s).' + (bilan.restent ? '\n' + bilan.restent + ' restent à faire : relancez ce menu.' : '') +
    '\n\nLe dossier : ' + racine.getUrl() + '\n\nIl est à vous seul. Pour le montrer au comité, partagez-le dans Drive, avec chaque adresse.', ui.ButtonSet.OK);
}
/** Les PDF faits par une version plus ancienne du script vont à la corbeille : rangerTout_ les refait. */
var DOCUMENTS_VERSION = '3'; // 3 : la zone et sa rue au lieu d'une adresse exacte
function refaireDocuments_() {
  var vieux = function (nom) { return Object.keys(DOC).some(function (t) { return nom.indexOf(DOC[t].fr) === 0; }); };
  lireDossiers_().forEach(function (r, i) {
    var f = dossierVivant_(String(r[3])); if (!f) return;
    for (var x = f.getFiles(); x.hasNext();) { var y = x.next(); if (vieux(y.getName())) y.setTrashed(true); }
    sh_('Dossiers').getRange(L1 + i, DO_NB).setValue(String(r[4]).split('\n').filter(function (n) { return n && !vieux(n); }).join('\n'));
  });
}

// ------------------------------------------------------------ Les sauvegardes
// Chaque nuit, dans le sous-dossier « Sauvegardes » : une copie complète du classeur, et un PDF lisible sans Google Sheets.
// Les 30 derniers jours sont gardés, puis la première sauvegarde de chaque mois, sans limite.
// Pour repartir d'une copie : RESERVATIONS.md, « Repartir d.une copie ».
var JOURS_GARDES = 30, NOM_SAUVEGARDE = /^(\d{4}-\d{2})-\d{2} (Copie du classeur|Tout en un PDF)/;
function chaqueNuit() { if (racineNotee_()) sauvegarder_(); } // une erreur ici : Google prévient le propriétaire par e-mail
function heuresDepuisSauvegarde_() {
  if (!racineNotee_()) return 0;
  return (new Date() - new Date(PropertiesService.getScriptProperties().getProperty('SAUVEGARDE_LE') || 0)) / 36e5;
}
function sauvegarder_() {
  var racine = dossierVivant_(racineNotee_()), props = PropertiesService.getScriptProperties(), jour = ymd_(new Date());
  if (!racine) throw new Error('Le dossier Drive n\'existe plus : menu Brocante > Dossiers Drive et sauvegardes.');
  var dossier = sousDossier_(racine, 'Sauvegardes'), anciens = [], lock = LockService.getScriptLock(), copie, pdf;
  for (var x = dossier.getFiles(); x.hasNext();) anciens.push(x.next());
  lock.waitLock(30000); // pas de copie au milieu d'une réservation
  try {
    SpreadsheetApp.flush();
    copie = DriveApp.getFileById(ss_().getId()).makeCopy(jour + ' Copie du classeur', dossier);
    pdf = recapitulatif_(contexte_()).setName(jour + ' Tout en un PDF.pdf');
  } finally { lock.releaseLock(); }
  dossier.createFile(pdf);
  props.setProperty('SAUVEGARDE_LE', new Date().toISOString()); props.setProperty('SAUVEGARDE_DOSSIER', dossier.getUrl());
  // Seulement après une sauvegarde réussie : celles du même jour et les trop vieilles partent à la corbeille.
  aJeter_(anciens.map(function (f) { return f.getName(); }), jour).forEach(function (i) { try { anciens[i].setTrashed(true); } catch (e) { console.error(e); } });
  return copie;
}
/** Les numéros des fichiers à jeter. Un fichier que le script n'a pas nommé n'est jamais touché. */
function aJeter_(noms, jour) {
  var limite = ymd_(new Date(new Date(jour + 'T12:00:00').getTime() - JOURS_GARDES * 864e5)), premiers = {};
  noms.forEach(function (n) { var m = NOM_SAUVEGARDE.exec(n); if (m && (!premiers[m[1] + m[2]] || n < premiers[m[1] + m[2]])) premiers[m[1] + m[2]] = n; });
  return noms.map(function (n, i) {
    var m = NOM_SAUVEGARDE.exec(n);
    return m && (n.slice(0, 10) === jour || (n.slice(0, 10) < limite && premiers[m[1] + m[2]] !== n)) ? i : -1;
  }).filter(function (i) { return i >= 0; });
}
/** Toutes les demandes, l'argent reçu et les bénévoles, en un seul PDF. */
function recapitulatif_(ctx) {
  var pdf = nouveauPdf_('Brocante de Temploux, sauvegarde'), y = 172, g = PAGE.gauche, maintenant = new Date(), e2 = function (x) { return euros_(x, 'fr'); };
  pdf.logo(g, 46, 138, 50).texte('Sauvegarde du ' + dmy_(maintenant), g, 146, { corps: 22, gras: true });
  var tableau = function (titre, colonnes, lignes) {
    var entete = function (suite) {
      pdf.texte(titre + (suite ? ', suite' : ' (' + lignes.length + ')'), g, y, { corps: 13, gras: true }); y += 20;
      colonnes.forEach(function (c) { pdf.texte(c[0], c[3] ? c[1] + c[2] : c[1], y, { corps: 8.5, gras: true, largeur: c[2], aDroite: c[3] }); });
      y += 6; pdf.filet(y); y += 13;
    };
    y += 18; if (y > 700) { pdf.page(); y = 60; }
    entete(false);
    if (!lignes.length) { pdf.texte('Rien pour l\'instant.', g, y, { corps: 9 }); y += 14; }
    lignes.forEach(function (l) {
      if (y > 780) { pdf.page(); y = 60; entete(true); }
      l.forEach(function (t, i) { var c = colonnes[i]; pdf.texte(couper_(t, 8.5, c[2]), c[3] ? c[1] + c[2] : c[1], y, { corps: 8.5, aDroite: c[3] }); });
      y += 14;
    });
  };
  var vivantes = ctx.demandes.filter(function (d) { return d.statut !== 'Annulé'; }), somme = function (f) { return vivantes.reduce(function (t, d) { return t + f(d); }, 0); };
  pdf.texte(vivantes.length + ' demandes, ' + e2(somme(function (d) { return d.montant; })) + ' demandés, ' + e2(somme(function (d) { return d.recu; })) + ' reçus.', g, y); y += 6;
  tableau('Demandes de stand', [['Numéro', 56, 52], ['Exposant', 110, 112], ['GSM', 226, 74], ['Stand', 304, 58], ['Place', 366, 50], ['Statut', 418, 40], ['Montant', 446, 46, true], ['Reçu', 494, 45, true]],
    ctx.demandes.map(function (d) { return [d.numero, d.nom + ' ' + d.prenom, d.brut[17], d.facade + ' x ' + d.profondeur + ' ' + { 'Deux jours': 'S+D', Samedi: 'S', Dimanche: 'D' }[d.jours], placesDe_(d) ? 'Zone ' + d.zone + (placesDe_(d) > 1 ? ' x ' + placesDe_(d) : '') : '', d.statut, d.montant ? e2(d.montant) : '', d.recu ? e2(d.recu) : '']; }));
  tableau('Places par zone', [['Zone', 56, 40], ['Rue', 110, 260], ['Places', 380, 60, true], ['Prises samedi', 440, 50, true], ['Dimanche', 490, 49, true]], ctx.zones.map(function (z) {
    var pris = function (j) { return vivantes.filter(function (d) { return zoneDe_(d, ctx.zones) === z && (d.jours === JOURS.deux_jours || d.jours === j); }).reduce(function (n, d) { return n + placesDe_(d); }, 0); };
    return [z.zone, z.rue, z.places === null ? '?' : z.places, pris(JOURS.samedi), pris(JOURS.dimanche)];
  }));
  tableau('E-mails et adresses des exposants', [['Numéro', 56, 52], ['E-mail', 110, 180], ['Adresse', 296, 243]],
    ctx.demandes.map(function (d) { return [d.numero, d.email, [d.brut[20], d.brut[21], d.brut[22]].join(' ')]; }));
  tableau('Journal de l\'argent', [['Date', 56, 50], ['Libellé', 110, 200], ['Demande', 316, 56], ['Statut', 376, 60], ['Entrée', 430, 52, true], ['Sortie', 487, 52, true]],
    lire_('Journal', J_NB).filter(function (r) { return r[0] || r[3] || r[4]; }).map(function (r) { return [dmy_(date_(r[0])), r[1] || r[7], r[6], r[9], r[3] ? e2(r[3]) : '', r[4] ? e2(r[4]) : '']; }));
  var b = lireBenevoles_(), noms = {}; b.forEach(function (x) { noms[x.id] = x.prenom + ' ' + x.nom; });
  tableau('Bénévoles', [['Nom', 56, 120], ['GSM', 180, 80], ['E-mail', 264, 160], ['Disponible', 428, 60], ['Statut', 490, 49]], b.map(function (x) { return [x.nom + ' ' + x.prenom, x.gsm, x.email, x.disponible, x.statut]; }));
  tableau('Tâches des bénévoles', [['Jour', 56, 50], ['Heures', 110, 62], ['Tâche', 176, 110], ['Lieu', 290, 76], ['Bénévoles', 370, 169]],
    lireTaches_().map(function (t) { return [t.jour ? dmy_(parseDate_(t.jour)) : '', [t.debut, t.fin].filter(Boolean).join(' à '), t.titre, t.lieu, t.inscrits.length + ' sur ' + t.besoin + ' : ' + t.inscrits.map(function (i) { return noms[i] || '?'; }).join(', ')]; }));
  var n = pdf.nombreDePages();
  for (var i = 0; i < n; i++) pdf.surPage(i).texte('Page ' + (i + 1) + ' sur ' + n, PAGE.droite, 818, { corps: 8, aDroite: true });
  return pdf.blob('Sauvegarde.pdf');
}
function couper_(t, corps, largeur) {
  t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  if (largeur_(lisible_(t), corps) <= largeur) return t;
  while (t && largeur_(lisible_(t + '…'), corps) > largeur) t = t.slice(0, -1);
  return t.trim() + '…';
}

// ------------------------------------------------------------ Les bénévoles
// Deux onglets, créés quand ils servent : les personnes, et les tâches avec qui les fait.
var B_TITRES = ['Identifiant', 'Prénom', 'Nom', 'E-mail', 'GSM', 'Disponible', 'Statut', 'Souhait', 'Note du comité', 'Inscrit le', 'Origine', 'Référence (site)'];
var T_TITRES = ['Identifiant', 'Tâche', 'Jour', 'Début', 'Fin', 'Lieu', 'Personnes', 'Responsable', 'Travail à faire', 'Bénévoles', 'Identifiants (script)'];
var B_STATUTS = { nouveau: 'À contacter', confirme: 'Confirmé', absent: 'Ne vient pas' };
var DISPONIBLE = { week_end: 'Tout le week-end', vendredi: 'Vendredi', samedi: 'Samedi', dimanche: 'Dimanche' };
var BENEVOLES_PAR_JOUR = 100; // au-delà, c'est sans doute un robot

function onglet_(nom, titres, explication) {
  var s = ss_().getSheetByName(nom);
  if (s) return s;
  s = ss_().insertSheet(nom);
  s.getRange(1, 1).setValue(nom); s.getRange(2, 1).setValue(explication);
  s.getRange(L1 - 1, 1, 1, titres.length).setValues([titres]).setFontWeight('bold');
  s.getRange(L1, 1, Math.max(1, s.getMaxRows() - L1 + 1), titres.length).setNumberFormat('@'); // « 0470… » et « 08:00 » restent du texte
  s.setFrozenRows(L1 - 1);
  return s;
}
/** Selon le format de la case, Google garde ou enlève l'apostrophe ajoutée par texte_. */
function ecrit_(v) { return v instanceof Date ? v.toISOString() : String(v == null ? '' : v).trim().replace(/^'(?=[=+\-@'])/, ''); }
function lireBenevoles_() {
  if (!ss_().getSheetByName('Bénévoles')) return [];
  return lire_('Bénévoles', B_TITRES.length).map(function (r, i) {
    var t = r.map(ecrit_);
    return { ligne: L1 + i, id: t[0], prenom: t[1], nom: t[2], email: t[3], gsm: t[4], disponible: t[5], statut: t[6], souhait: t[7], note: t[8], recu_le: t[9], origine: t[10], reference: t[11] };
  }).filter(function (b) { return b.id; });
}
function lireTaches_() {
  if (!ss_().getSheetByName('Tâches')) return [];
  var heure = function (v) { return v instanceof Date ? deux_(v.getHours()) + ':' + deux_(v.getMinutes()) : String(v == null ? '' : v).trim(); };
  return lire_('Tâches', T_TITRES.length).map(function (r, i) {
    var t = function (k) { return ecrit_(r[k]); }, jour = r[2] instanceof Date ? r[2] : r[2] ? parseDate_(r[2]) : null;
    return { ligne: L1 + i, id: t(0), titre: t(1), jour: jour ? ymd_(jour) : '', debut: heure(r[3]), fin: heure(r[4]), lieu: t(5), besoin: Number(r[6]) || 1, responsable: t(7), detail: t(8), inscrits: t(10).split(',').filter(Boolean) };
  }).filter(function (t) { return t.id; }).sort(function (a, b) { var k = function (t) { return (t.jour || '9999') + t.debut + t.titre; }; return k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0; });
}
function nouvelId_(lettre) { return lettre + Utilities.getUuid().replace(/-/g, '').slice(0, 8); }
function ligneBenevole_(b) {
  return [b.id, b.prenom, b.nom, b.email, b.gsm, b.disponible, b.statut, b.souhait, b.note, b.recu_le, b.origine, b.reference].map(texte_);
}
function ecrireLigne_(s, ligne, valeurs) { assezDeLignes_(s, ligne); s.getRange(ligne, 1, 1, valeurs.length).setNumberFormat('@').setValues([valeurs]); }
/** Le formulaire du site. La même page qui envoie deux fois ne crée qu'une personne. */
function siteBenevole_(c) {
  var x = c.benevole;
  if (!/^[0-9a-f]{64}$/.test(String(c.reference)) || !x) return { erreur: 'demande' };
  var s = onglet_('Bénévoles', B_TITRES, 'Rempli par le site et par la page du comité.'), tous = lireBenevoles_(), jour = new Date().toISOString().slice(0, 10);
  if (tous.some(function (b) { return b.reference === c.reference; })) return { recu: true };
  if (tous.filter(function (b) { return b.origine === 'Site' && b.recu_le.slice(0, 10) === jour; }).length >= BENEVOLES_PAR_JOUR) return { erreur: 'trop' };
  ecrireLigne_(s, L1 + remplies_(lire_('Bénévoles', 1), [0]), ligneBenevole_({ id: nouvelId_('b'), prenom: x.prenom, nom: x.nom, email: x.email, gsm: x.gsm, disponible: DISPONIBLE[x.disponible] || '', statut: B_STATUTS.nouveau, souhait: x.souhait, note: '', recu_le: new Date().toISOString(), origine: 'Site', reference: c.reference }));
  return { recu: true };
}
function comiteBenevole_(c) {
  var x = c.benevole, s = onglet_('Bénévoles', B_TITRES, 'Rempli par le site et par la page du comité.'), avant = lireBenevoles_().filter(function (b) { return b.id === x.id; })[0];
  if (x.id && !avant) return { refus: 'Cette personne vient d\'être effacée' };
  var b = Object.assign({ id: nouvelId_('b'), recu_le: new Date().toISOString(), origine: 'Comité', reference: '' }, avant, { prenom: x.prenom, nom: x.nom, email: x.email, gsm: x.gsm, disponible: DISPONIBLE[x.disponible] || '', statut: B_STATUTS[x.statut], souhait: x.souhait, note: x.note });
  ecrireLigne_(s, avant ? avant.ligne : L1 + remplies_(lire_('Bénévoles', 1), [0]), ligneBenevole_(b));
  if (x.statut === 'absent') retirerDesTaches_(b.id); else if (avant) ecrireNoms_();
}
function comiteEffacerBenevole_(c) {
  var b = lireBenevoles_().filter(function (x) { return x.id === c.id; })[0];
  if (!b) return;
  retirerDesTaches_(b.id); sh_('Bénévoles').deleteRow(b.ligne);
}
function ligneTache_(t, noms) {
  return [t.id, t.titre, t.jour, t.debut, t.fin, t.lieu, String(t.besoin), t.responsable, t.detail, t.inscrits.map(function (i) { return noms[i]; }).filter(Boolean).join(', '), t.inscrits.join(',')].map(texte_);
}
function nomsBenevoles_() { var n = {}; lireBenevoles_().forEach(function (b) { n[b.id] = b.prenom + ' ' + b.nom; }); return n; }
function comiteTache_(c) {
  var x = c.tache, s = onglet_('Tâches', T_TITRES, 'Rempli par la page du comité. Un nom changé ici ne change pas l\'inscription.'), noms = nomsBenevoles_();
  var avant = lireTaches_().filter(function (t) { return t.id === x.id; })[0];
  if (x.id && !avant) return { refus: 'Cette tâche vient d\'être effacée' };
  var t = Object.assign({ id: nouvelId_('t'), inscrits: [] }, avant, x, { id: avant ? avant.id : nouvelId_('t') });
  t.inscrits = t.inscrits.filter(function (i, k, tous) { return noms[i] && tous.indexOf(i) === k; });
  ecrireLigne_(s, avant ? avant.ligne : L1 + remplies_(lire_('Tâches', 1), [0]), ligneTache_(t, noms));
}
function comiteEffacerTache_(c) {
  var t = lireTaches_().filter(function (x) { return x.id === c.id; })[0];
  if (t) sh_('Tâches').deleteRow(t.ligne);
}
function retirerDesTaches_(id) {
  var noms = nomsBenevoles_();
  lireTaches_().forEach(function (t) { if (t.inscrits.indexOf(id) < 0) return; t.inscrits = t.inscrits.filter(function (i) { return i !== id; }); ecrireLigne_(sh_('Tâches'), t.ligne, ligneTache_(t, noms)); });
}
/** Un nom corrigé se corrige aussi dans l'onglet « Tâches ». */
function ecrireNoms_() {
  var noms = nomsBenevoles_();
  lireTaches_().forEach(function (t) { if (t.inscrits.length) ecrireLigne_(sh_('Tâches'), t.ligne, ligneTache_(t, noms)); });
}

// ------------------------------------------------------------ La page du comité (comite.html)
/** Le propriétaire du classeur, et les adresses du réglage « Adresses du comité ». */
function membres_() {
  var liste = String(params_().comite || '').split(/[\s,;]+/);
  try { liste.push(ss_().getOwner().getEmail()); } catch (e) { console.error(e); } // absent dans un Drive partagé
  return liste.map(function (x) { return x.trim().toLowerCase(); }).filter(emailValable_);
}
function estMembre_(adresse) { return !!adresse && membres_().indexOf(String(adresse).trim().toLowerCase()) >= 0; }
/** Envoie un code à 6 chiffres, valable 10 minutes. La réponse est la même pour une adresse inconnue. */
function siteCode_(c) {
  var a = String(c.email || '').trim().toLowerCase(), cache = CacheService.getScriptCache();
  if (!estMembre_(a) || cache.get('pause|' + a)) return { ok: true };
  var nombre = Number(cache.get('codes|' + a)) || 0;
  if (nombre >= 6 || MailApp.getRemainingDailyQuota() < 1) { console.warn('Code du comité non envoyé : limite atteinte'); return { ok: true }; }
  var code = ('00000' + parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 1000000).slice(-6);
  cache.put('codes|' + a, String(nombre + 1), 3600); cache.put('pause|' + a, '1', 45);
  cache.put('code|' + a, JSON.stringify({ code: code, essais: 0 }), 600);
  MailApp.sendEmail(a, code + ' : votre code pour la page du comité',
    'Bonjour,\n\nVotre code est ' + code + '. Il est valable 10 minutes et sert une seule fois.\n\nSi vous n\'avez rien demandé, ignorez ce message et ne donnez ce code à personne.\n\n' + params_().signature,
    { name: String(params_().signature || 'Brocante de Temploux') });
  return { ok: true };
}
function siteEntrer_(c) {
  var a = String(c.email || '').trim().toLowerCase(), cache = CacheService.getScriptCache(), x = JSON.parse(cache.get('code|' + a) || 'null');
  if (!x || !estMembre_(a)) return { membre: null };
  if (x.code === String(c.code || '').replace(/\D/g, '')) { cache.remove('code|' + a); return { membre: a }; }
  x.essais++;
  if (x.essais >= 5) cache.remove('code|' + a); else cache.put('code|' + a, JSON.stringify(x), 600);
  return { membre: null };
}
function cleDe_(noms, titre, defaut) { return Object.keys(noms).filter(function (k) { return noms[k] === titre; })[0] || defaut || ''; }

/** Tout ce que la page affiche : demandes, places, réglages utiles et opérations à vérifier. */
function comiteTout_() {
  var ctx = contexte_(), P = ctx.params, iso = function (v) { return v instanceof Date ? v.toISOString() : null; }, jour = function (v) { return v instanceof Date ? ymd_(v) : null; };
  var parPage = {}, aClasser = [], dossiers = {};
  lireDossiers_().forEach(function (r) { if (r[0]) dossiers[String(r[0]).trim()] = { lien: String(r[2]), documents: String(r[4]).split('\n').filter(Boolean) }; });
  lire_('Journal', J_NB).forEach(function (r) {
    if (/^page\|/.test(r[11])) parPage[String(r[6]).trim()] = true;
    if (/^À/.test(r[9]) && r[11] && Number(r[3]) > 0) aClasser.push({ id: String(r[11]), date: jour(r[0]), montant: Number(r[3]), de: String(r[7]), communication: String(r[8]), numero: String(r[6]).trim(), remarque: String(r[10]) });
  });
  return {
    demandes: ctx.demandes.map(function (d) {
      var r = d.brut, t = function (i) { return String(r[i] == null ? '' : r[i]); }, e = ctx.envois[d.numero] || {}, m = e.modes || {};
      var mail = function (type) { return e[type] ? { le: iso(e[type]), mode: m[type] } : null; };
      return {
        numero: d.numero, statut: cleDe_(ETATS, r[1], 'recu'), nom: d.nom, prenom: d.prenom, situation: cleDe_(TYPES, r[4]), jours: cleDe_(JOURS, r[5]),
        facade: Number(r[6]) || 0, profondeur: Number(r[7]) || 0, zone: t(8).trim(), emplacement: t(9).trim(), montant: r[10] === '' ? null : Number(r[10]),
        email: d.email, gsm: t(17), langue: BOUTON[d.langue] ? d.langue : 'fr', genre: cleDe_(GENRES, r[19]), rue: t(20), numero_maison: '', code_postal: t(21), localite: t(22),
        tva: t(23), laissez_passer: Number(r[24]) || 0, remarque: t(25), note: t(26), edition: Number(r[27]) || Number(P.edition), recue_le: iso(r[28]),
        paiement_demande_le: jour(r[29]), paye_le: jour(r[30]), circuits: t(32), collections: t(33), emplacements_souhaites: t(34), telephone: t(35), modifiee_le: iso(r[36]),
        recu: d.recu, reste: d.reste, paiement: String(d.paiement), note_page: !!parPage[d.numero], dossier: dossiers[d.numero] || null,
        courriers: { demande: mail('Demande'), rappel: mail('Rappel'), confirmation: mail('Confirmation'), rappels: e.nbRappels || 0 }
      };
    }),
    zones: ctx.zones,
    emplacements: lire_('Emplacements', 12).filter(function (r) { return r[0]; }).map(function (r) {
      return { code: String(r[0]).trim(), zone: String(r[1]).trim(), type: r[2] || 'Circuit', rue: String(r[3]), adresse: '', largeur: Number(r[4]) || 0, profondeur: Number(r[5]) || 0,
        actif: !/^non/i.test(String(r[6])), latitude: r[9] === '' ? null : Number(r[9]), longitude: r[10] === '' ? null : Number(r[10]), description: String(r[11]), demo: /ficti/i.test(String(r[11])) };
    }),
    a_classer: aClasser,
    benevoles: lireBenevoles_().map(function (b) { return { id: b.id, prenom: b.prenom, nom: b.nom, email: b.email, gsm: b.gsm, disponible: cleDe_(DISPONIBLE, b.disponible), statut: cleDe_(B_STATUTS, b.statut, 'nouveau'), souhait: b.souhait, note: b.note, recu_le: b.recu_le, origine: b.origine }; }),
    taches: lireTaches_().map(function (t) { delete t.ligne; return t; }),
    reglages: { compte_valable: ibanValable_(P.iban), facade_place: Number(String(P.facade_place || '').replace(',', '.')) || 2, jours_rappel: P.jours_rappel, envois_restants: MailApp.getRemainingDailyQuota(), automatique: String(P.emails_auto || 'Non'), dossiers: !!racineNotee_(),
      sauvegarde_le: PropertiesService.getScriptProperties().getProperty('SAUVEGARDE_LE'), sauvegarde_dossier: PropertiesService.getScriptProperties().getProperty('SAUVEGARDE_DOSSIER') }
  };
}
var SUIVI = { statut: 2, situation: 5, zone: 9, emplacement: 10, montant: 11, note: 27, paiement_demande_le: 30, paye_le: 31 };
function comiteModifier_(c) {
  var ctx = contexte_(), d = ctx.parNumero[c.numero], x = c.changements || {}, s = sh_('Demandes');
  if (!d) return { erreur: 'absente' };
  var final = Object.assign({}, d, { zone: 'zone' in x ? x.zone : d.zone, emplacement: 'emplacement' in x ? x.emplacement : d.emplacement, statut: x.statut ? ETATS[x.statut] : d.statut });
  // Vérifié ici aussi, sous le verrou : deux membres peuvent prendre la dernière place d'une zone au même moment.
  if (final.statut !== 'Annulé' && final.emplacement && ('emplacement' in x || d.statut === 'Annulé')) {
    var refus = complet_(final, ctx.demandes, ctx.zones);
    if (refus) return { refus: refus };
  }
  Object.keys(SUIVI).forEach(function (nom) {
    if (!(nom in x)) return;
    var v = x[nom];
    if (nom === 'statut') v = ETATS[v]; else if (nom === 'situation') v = TYPES[v];
    else if (nom === 'montant') v = v === null ? '' : Number(v);
    else if (/_le$/.test(nom)) v = v ? parseDate_(v) : '';
    else v = texte_(v);
    if (v !== undefined) s.getRange(d.ligne, SUIVI[nom]).setValue(v);
  });
  s.getRange(d.ligne, 37).setValue(new Date());
}
function comiteSupprimer_(c) {
  var d = contexte_().parNumero[c.numero];
  if (!d) return { erreur: 'absente' };
  if (lire_('Journal', J_NB).some(function (r) { return String(r[6]).trim() === d.numero; })) return { refus: 'De l\'argent est noté pour cette demande. Choisissez plutôt « Annuler la demande »' };
  sh_('Demandes').deleteRow(d.ligne);
  sansCasser_(function () { jeterDossier_(d.numero); });
}
/** Un e-mail de paiement, à la demande d'un membre. « apercu » : le montrer sans rien envoyer. */
function comiteCourrier_(c) {
  var type = { demande: 'Demande', rappel: 'Rappel', confirmation: 'Confirmation' }[c.type], ctx = contexte_(), P = ctx.params, d = ctx.parNumero[c.numero];
  if (!type) return { erreur: 'action' };
  if (!d) return { erreur: 'absente' };
  var fin = type === 'Confirmation', montant = fin ? d.recu : d.reste, dernier = (ctx.envois[d.numero] || {})[type], mode = ((ctx.envois[d.numero] || {}).modes || {})[type];
  if (d.statut === 'Annulé') return { refus: 'Cette demande est annulée' };
  if (!d.zone || !d.emplacement) return { refus: 'Choisissez d\'abord une place' };
  if (fin ? d.paiement !== 'Payé' && d.paiement !== 'Trop payé' : !d.montant || montant <= 0.005) return { refus: fin ? 'Le paiement n\'est pas encore complet' : 'Il n\'y a rien à payer pour cette demande' };
  var mail = composer_(ctx, type, d, montant);
  if (c.apercu) return { objet: mail.objet, html: mail.html, a: d.email };
  if (!emailValable_(d.email)) return { refus: 'L\'adresse e-mail de l\'exposant est incorrecte' };
  if (!fin && !ibanValable_(P.iban)) return { refus: 'Le compte bancaire (IBAN) de l\'onglet Paramètres n\'est pas valable. Rien n\'est parti' };
  if (type === 'Rappel' && d.statut !== 'À payer') return { refus: 'Envoyez d\'abord la demande de paiement' };
  var refus = type === 'Demande' && complet_(d, ctx.demandes, ctx.zones);
  if (refus) return { refus: refus };
  if (dernier && new Date() - dernier < 6e5 && !/Brouillon|Échec/.test(mode)) return { refus: 'Cet e-mail vient déjà de partir' };
  if (MailApp.getRemainingDailyQuota() < 1) return { refus: 'Google ne permet plus d\'envoyer d\'e-mail aujourd\'hui. Recommencez demain' };
  if (!envoyerUn_(ctx, mail, 'Envoi')) return { refus: 'Google n\'a pas pu envoyer l\'e-mail' };
  var s = sh_('Demandes');
  if (type === 'Demande') s.getRange(d.ligne, 2).setValue(ETATS.a_payer);
  if (type === 'Rappel') s.getRange(d.ligne, 32).setValue(new Date());
  sansCasser_(function () { var apres = contexte_(); ranger_(apres, apres.parNumero[d.numero]); });
}
/** Argent reçu, noté par le comité. Une ligne du Journal, que l'import du relevé retrouvera. */
function comiteRecu_(c) {
  var d = contexte_().parNumero[c.numero], montant = round2_(Number(c.montant)), date = parseDate_(c.date);
  if (!d) return { erreur: 'absente' };
  if (!(montant > 0) || !date) return { refus: 'Montant ou date incorrects' };
  if (d.reste <= 0.005) return { refus: 'Tout est déjà payé pour cette demande' };
  var s = sh_('Journal'), ligne = L1 + remplies_(lire_('Journal', J_NB), [0, 1, 3, 4, 6, 11]);
  assezDeLignes_(s, ligne);
  s.getRange(ligne, 1, 1, J_NB).setValues([[date, texte_('Stand ' + d.numero + ', ' + d.prenom + ' ' + d.nom), c.moyen === 'especes' ? 'Caisse' : 'Banque', montant, '', 'Stands', d.numero,
    texte_(d.prenom + ' ' + d.nom), '', 'Vérifié', texte_('Noté sur la page du comité par ' + c.membre), 'page|' + d.numero + '|' + new Date().getTime()]]);
}
/** Efface le dernier paiement noté depuis la page, tant que le relevé ne l'a pas confirmé. */
function comiteAnnulerRecu_(c) {
  var v = lire_('Journal', J_NB);
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][11]).indexOf('page|' + c.numero + '|') === 0) {
    sh_('Journal').getRange(L1 + i, 1, 1, J_NB).setValues([new Array(J_NB).fill('')]); return;
  }
  return { refus: 'Ce paiement vient du relevé de la banque : corrigez-le dans le Journal' };
}
function comiteReleve_(c) {
  try { return { bilan: importer_(String(c.texte || ''), String(c.fichier || 'relevé')) }; }
  catch (e) { return { refus: e.message }; }
}
/** Une opération « À vérifier » ou « À classer » est le paiement de cette demande. */
function comiteClasser_(c) {
  var v = lire_('Journal', J_NB), d = contexte_().parNumero[c.numero];
  if (!d) return { erreur: 'absente' };
  for (var i = 0; i < v.length; i++) if (c.id && String(v[i][11]) === String(c.id)) {
    if (!/^À/.test(v[i][9])) return { refus: 'Cette opération est déjà vérifiée' };
    sh_('Journal').getRange(L1 + i, 6, 1, 2).setValues([['Stands', d.numero]]);
    sh_('Journal').getRange(L1 + i, 10, 1, 2).setValues([['Vérifié', texte_('Vérifié sur la page du comité par ' + c.membre)]]);
    return;
  }
  return { refus: 'Cette opération n\'est plus dans le Journal' };
}

// ------------------------------------------------------------ Les PDF
// Le script dessine lui-même ses PDF : ils sortent toujours pareils, sans service extérieur.
// La demande de paiement est la même que sur le site : style/pdf-paiement.js. Changez les deux ensemble.
var PAGE = { gauche: 56, droite: 539, haut: 842 }; // A4, en points
var ENCRE = '0.1 0.1 0.11', GRIS = '0.33 0.33 0.35', FILET = '0.78 0.78 0.78';
var WIN = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };

/** Ces polices ne connaissent que les lettres d'Europe de l'Ouest : « ł » devient « l », le reste « ? ». */
function lisible_(t) {
  var un = function (c) { var n = c.charCodeAt(0); return WIN[c] ? String.fromCharCode(WIN[c]) : (n >= 32 && n < 127) || (n >= 160 && n < 256) ? c : ''; };
  return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().replace(/ł/g, 'l').replace(/Ł/g, 'L').split('').map(function (c) {
    return un(c) || c.normalize('NFD').split('').map(un).join('') || (/[\u0300-\u036f\udc00-\udfff]/.test(c) ? '' : '?');
  }).join('');
}
function largeur_(propre, corps, gras) {
  var table = gras ? LARGEURS_GRAS : LARGEURS, n = 0;
  for (var i = 0; i < propre.length; i++) { var k = (propre.charCodeAt(i) - 32) * 2; n += parseInt(table.slice(k, k + 2), 36) || 0; }
  return n * corps / 1000;
}
/** Une feuille où écrire. y se compte depuis le haut. Un texte trop long rétrécit pour tenir dans sa largeur. */
function nouveauPdf_(titre) {
  var pages = [], ops, x2 = function (n) { return (Math.round(n * 100) / 100).toString(); };
  var pdf = {
    page: function () { ops = []; pages.push(ops); return pdf; },
    texte: function (t, x, y, o) {
      o = o || {};
      var corps = o.corps || 11, propre = lisible_(t), large = largeur_(propre, corps, o.gras), max = o.largeur || PAGE.droite - x;
      if (large > max) { corps = corps * max / large; large = max; }
      ops.push('BT ' + (o.couleur || (o.gras ? ENCRE : GRIS)) + ' rg /F' + (o.gras ? 2 : 1) + ' ' + x2(corps) + ' Tf ' + x2(o.aDroite ? x - large : x) + ' ' + x2(PAGE.haut - y) + ' Td (' + propre.replace(/[\\()]/g, '\\$&') + ') Tj ET');
      return pdf;
    },
    filet: function (y, x, fin) { ops.push(FILET + ' RG 0.75 w ' + (x || PAGE.gauche) + ' ' + x2(PAGE.haut - y) + ' m ' + (fin || PAGE.droite) + ' ' + x2(PAGE.haut - y) + ' l S'); return pdf; },
    carre: function (x, y, l, h) { ops.push(x2(x) + ' ' + x2(PAGE.haut - y - h) + ' ' + x2(l) + ' ' + x2(h) + ' re'); return pdf; },
    remplir: function () { ops.push('0 0 0 rg f'); return pdf; },
    logo: function (x, y, l, h) { ops.push('q 0 0 0 rg ' + l + ' 0 0 ' + h + ' ' + x + ' ' + (PAGE.haut - y - h) + ' cm /Logo Do Q'); return pdf; },
    nombreDePages: function () { return pages.length; },
    surPage: function (i) { ops = pages[i]; return pdf; },
    blob: function (nom) {
      var police = function (n) { return '<< /Type /Font /Subtype /Type1 /BaseFont /' + n + ' /Encoding /WinAnsiEncoding >>'; };
      var flux = function (dico, corps) { return '<< ' + dico + ' /Length ' + corps.length + ' >>\nstream\n' + corps + '\nendstream'; };
      var objets = ['<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map(function (p, i) { return (7 + i * 2) + ' 0 R'; }).join(' ') + '] >>',
        police('Helvetica'), police('Helvetica-Bold'),
        flux('/Type /XObject /Subtype /Image /Width 828 /Height 300 /ImageMask true /BitsPerComponent 1 /Filter [/ASCII85Decode /FlateDecode]', LOGO + '~>'),
        '<< /Title (' + lisible_(titre).replace(/[\\()]/g, '\\$&') + ') >>'];
      pages.forEach(function (p, i) {
        objets.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 5 0 R >> >> /Contents ' + (8 + i * 2) + ' 0 R >>', flux('', p.join('\n')));
      });
      var out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', places = [];
      objets.forEach(function (o, i) { places.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
      var debut = out.length;
      out += 'xref\n0 ' + (objets.length + 1) + '\n0000000000 65535 f \n' + places.map(function (p) { return ('000000000' + p).slice(-10) + ' 00000 n \n'; }).join('') +
        'trailer\n<< /Size ' + (objets.length + 1) + ' /Root 1 0 R /Info 6 0 R >>\nstartxref\n' + debut + '\n%%EOF\n';
      var octets = []; // Google compte les octets de -128 à 127
      for (var i = 0; i < out.length; i++) { var n = out.charCodeAt(i) & 255; octets.push(n > 127 ? n - 256 : n); }
      return Utilities.newBlob(octets, 'application/pdf', nom);
    }
  };
  return pdf.page();
}

/** Les cases noires d'un QR code : texte en octets, correction M, versions 1 à 10 (213 octets au plus). */
function qr_(texte) {
  var utf = unescape(encodeURIComponent(texte)), n = utf.length, exp = [], log = [], v, i, j, x = 1;
  for (i = 0; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  // Pour chaque version : octets de contrôle par bloc, puis tailles des blocs de données.
  var BLOCS = [[10, 16], [16, 28], [26, 44], [18, 32, 32], [24, 43, 43], [16, 27, 27, 27, 27], [18, 31, 31, 31, 31], [22, 38, 38, 39, 39], [22, 36, 36, 36, 37, 37], [26, 43, 43, 43, 43, 44]];
  var ALIGNE = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  var somme = function (b) { return b.slice(1).reduce(function (a, c) { return a + c; }, 0); };
  for (v = 1; v <= 10 && somme(BLOCS[v - 1]) * 8 < 4 + (v < 10 ? 8 : 16) + n * 8; v++);
  if (v > 10) throw new Error('Texte trop long pour le QR code');
  var bloc = BLOCS[v - 1], total = somme(bloc), bits = '', bin = function (k, l) { k = k.toString(2); while (k.length < l) k = '0' + k; return k; };
  bits = '0100' + bin(n, v < 10 ? 8 : 16);
  for (i = 0; i < n; i++) bits += bin(utf.charCodeAt(i), 8);
  bits += '0000'.slice(0, total * 8 - bits.length); while (bits.length % 8) bits += '0';
  for (i = 0; bits.length < total * 8; i++) bits += i % 2 ? '00010001' : '11101100';
  var octets = bits.match(/.{8}/g).map(function (b) { return parseInt(b, 2); });
  // Correction d'erreurs de Reed-Solomon
  var ec = bloc[0], gen = [1];
  for (i = 0; i < ec; i++) { var g = gen.concat([0]); for (j = 0; j < gen.length; j++) g[j + 1] ^= exp[(log[gen[j]] + i) % 255]; gen = g; }
  var donnees = [], controles = [], pos = 0;
  bloc.slice(1).forEach(function (t) {
    var d = octets.slice(pos, pos += t), r = d.slice(); for (i = 0; i < ec; i++) r.push(0);
    for (i = 0; i < t; i++) if (r[i]) { var f = log[r[i]]; for (j = 0; j <= ec; j++) r[i + j] ^= exp[(log[gen[j]] + f) % 255]; }
    donnees.push(d); controles.push(r.slice(t));
  });
  var suite = [];
  for (i = 0; i < 50; i++) donnees.forEach(function (d) { if (i < d.length) suite.push(d[i]); });
  for (i = 0; i < ec; i++) controles.forEach(function (c) { suite.push(c[i]); });
  bits = suite.map(function (o) { return bin(o, 8); }).join('');
  // Les repères
  var T = 17 + v * 4, m = [], fixe = [];
  for (i = 0; i < T; i++) { m.push([]); fixe.push([]); for (j = 0; j < T; j++) { m[i].push(0); fixe[i].push(false); } }
  var poser = function (l, c, noir) { if (l >= 0 && c >= 0 && l < T && c < T) { m[l][c] = noir ? 1 : 0; fixe[l][c] = true; } };
  [[3, 3], [3, T - 4], [T - 4, 3]].forEach(function (p) { for (var a = -4; a <= 4; a++) for (var b = -4; b <= 4; b++) { var r = Math.max(Math.abs(a), Math.abs(b)); poser(p[0] + a, p[1] + b, r !== 2 && r !== 4); } });
  for (i = 8; i < T - 8; i++) { poser(6, i, i % 2 === 0); poser(i, 6, i % 2 === 0); }
  ALIGNE[v - 1].forEach(function (l) { ALIGNE[v - 1].forEach(function (c) {
    if ((l === 6 && c === 6) || (l === 6 && c === T - 7) || (l === T - 7 && c === 6)) return;
    for (var a = -2; a <= 2; a++) for (var b = -2; b <= 2; b++) poser(l + a, c + b, Math.max(Math.abs(a), Math.abs(b)) !== 1);
  }); });
  if (v >= 7) { var q = v; for (i = 0; i < 12; i++) q = (q << 1) ^ ((q >> 11) * 0x1F25); q = v << 12 | q; for (i = 0; i < 18; i++) { var u = q >> i & 1; poser(Math.floor(i / 3), T - 11 + i % 3, u); poser(T - 11 + i % 3, Math.floor(i / 3), u); } }
  var format = function (masque) { // correction M : 00
    var d = masque, r = d; for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537); r = (d << 10 | r) ^ 0x5412;
    var b = function (k) { return r >> k & 1; };
    for (i = 0; i <= 5; i++) poser(i, 8, b(i)); poser(7, 8, b(6)); poser(8, 8, b(7)); poser(8, 7, b(8)); for (i = 9; i < 15; i++) poser(8, 14 - i, b(i));
    for (i = 0; i < 8; i++) poser(8, T - 1 - i, b(i)); for (i = 8; i < 15; i++) poser(T - 15 + i, 8, b(i)); poser(T - 8, 8, 1);
  };
  format(0);
  // Les données, en zigzag depuis le coin en bas à droite
  var k = 0, monte = true;
  for (var c = T - 1; c > 0; c -= 2) { if (c === 6) c--; for (i = 0; i < T; i++) { var l = monte ? T - 1 - i : i; for (j = 0; j < 2; j++) if (!fixe[l][c - j]) m[l][c - j] = Number(bits[k++] || 0); } monte = !monte; }
  var MASQUES = [function (l, c) { return (l + c) % 2; }, function (l) { return l % 2; }, function (l, c) { return c % 3; }, function (l, c) { return (l + c) % 3; }, function (l, c) { return (Math.floor(l / 2) + Math.floor(c / 3)) % 2; },
    function (l, c) { return l * c % 2 + l * c % 3; }, function (l, c) { return (l * c % 2 + l * c % 3) % 2; }, function (l, c) { return ((l + c) % 2 + l * c % 3) % 2; }];
  var masquer = function (f) { for (var l = 0; l < T; l++) for (var c = 0; c < T; c++) if (!fixe[l][c] && !f(l, c)) m[l][c] ^= 1; };
  var defauts = function () {
    var p = 0, noirs = 0, lignes = [];
    for (var a = 0; a < T; a++) { lignes.push(m[a].join('')); lignes.push(m.map(function (r) { return r[a]; }).join('')); noirs += m[a].reduce(function (s, b) { return s + b; }, 0); }
    lignes.forEach(function (s) { (s.match(/0{5,}|1{5,}/g) || []).forEach(function (r) { p += r.length - 2; }); for (var i = 0; i <= T - 11; i++) { var z = s.substr(i, 11); if (z === '10111010000' || z === '00001011101') p += 40; } });
    for (a = 0; a < T - 1; a++) for (var b = 0; b < T - 1; b++) if (m[a][b] === m[a][b + 1] && m[a][b] === m[a + 1][b] && m[a][b] === m[a + 1][b + 1]) p += 3;
    return p + Math.floor(Math.abs(noirs * 20 / T / T - 10)) * 10;
  };
  var meilleur = 0, moins = Infinity;
  MASQUES.forEach(function (f, i) { format(i); masquer(f); var p = defauts(); if (p < moins) { moins = p; meilleur = i; } masquer(f); });
  format(meilleur); masquer(MASQUES[meilleur]);
  return m;
}
/** Le texte du QR code de virement européen (norme EPC069-12, version 2), comme sur le site : style/paiement.js. */
function contenuQr_(P, montant, numero) {
  return ['BCD', '002', '1', 'SCT', '', String(P.beneficiaire).slice(0, 70), String(P.iban).replace(/\s/g, ''), 'EUR' + montant.toFixed(2), '', '', communication_(numero)].join('\n');
}

var DOC = {
  Demande: { fr: 'Demande de paiement', en: 'Payment request', nl: 'Betalingsverzoek' },
  Rappel: { fr: 'Rappel de paiement', en: 'Payment reminder', nl: 'Betalingsherinnering' },
  Confirmation: { fr: 'Confirmation de réservation', en: 'Booking confirmation', nl: 'Bevestiging van reservatie' }
};
// Les mêmes mots que reglages/paiement.yml.
var DOC_TEXTES = {
  fr: { mois: 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre', pour: 'Exposant', de: 'Organisateur', demande: 'Demande', deux_jours: 'deux jours', samedi: 'samedi', dimanche: 'dimanche', stand: 'Stand de {f} m sur {p} m, {j}',
    comment: 'Comment payer', scanner: 'À scanner dans l\'application bancaire', montant: 'Montant', compte: 'Compte', beneficiaire: 'Bénéficiaire', communication: 'Communication', recopier: 'Recopiez bien la communication : elle nous permet de retrouver votre paiement.', mention: 'Ce document est une demande de paiement, pas une facture.',
    merci: 'Votre paiement est arrivé et votre place est réservée.', place: 'Votre place', recu: 'Montant payé' },
  en: { mois: 'January February March April May June July August September October November December', pour: 'Exhibitor', de: 'Organiser', demande: 'Request', deux_jours: 'both days', samedi: 'Saturday', dimanche: 'Sunday', stand: 'Stand of {f} m by {p} m, {j}',
    comment: 'How to pay', scanner: 'Scan in your banking app', montant: 'Amount', compte: 'Account', beneficiaire: 'Payee', communication: 'Reference', recopier: 'Please copy the reference exactly: it lets us find your payment.', mention: 'This document is a payment request, not an invoice.',
    merci: 'We have received your payment and your pitch is booked.', place: 'Your pitch', recu: 'Amount paid' },
  nl: { mois: 'januari februari maart april mei juni juli augustus september oktober november december', pour: 'Standhouder', de: 'Organisator', demande: 'Aanvraag', deux_jours: 'twee dagen', samedi: 'zaterdag', dimanche: 'zondag', stand: 'Standplaats van {f} m bij {p} m, {j}',
    comment: 'Hoe betalen', scanner: 'Scan in uw bankapp', montant: 'Bedrag', compte: 'Rekening', beneficiaire: 'Begunstigde', communication: 'Mededeling', recopier: 'Neem de mededeling precies over: zo vinden wij uw betaling terug.', mention: 'Dit document is een betalingsverzoek, geen factuur.',
    merci: 'We hebben uw betaling ontvangen en uw plaats is gereserveerd.', place: 'Uw plaats', recu: 'Betaald bedrag' }
};
var ORGANISATEUR = ['Brocante Temploux A.S.B.L.', 'Place du 150ème Anniversaire', '5020 Temploux'];
function euros_(x, langue) {
  var n = Number(x).toFixed(2).split('.'), milliers = n[0].replace(/\B(?=(\d{3})+(?!\d))/g, { fr: ' ', en: ',', nl: '.' }[langue]);
  return langue === 'en' ? '€' + milliers + '.' + n[1] : langue === 'nl' ? '€ ' + milliers + ',' + n[1] : milliers + ',' + n[1] + ' €';
}
function document_(ctx, d, type, le, montant) {
  var langue = BOUTON[d.langue] ? d.langue : 'fr', t = DOC_TEXTES[langue], P = ctx.params, r = d.brut, g = PAGE.gauche, D = PAGE.droite, nb = function (x) { return String(x).replace('.', langue === 'en' ? '.' : ','); };
  var titre = DOC[type][langue], pdf = nouveauPdf_(titre + ' ' + d.numero), somme = euros_(montant, langue);
  pdf.logo(g, 46, 138, 50);
  pdf.texte(titre, g, 150, { corps: 22, gras: true });
  pdf.texte(t.demande + ' ' + d.numero + ', ' + le.getDate() + ' ' + t.mois.split(' ')[le.getMonth()] + ' ' + le.getFullYear(), g, 172, { corps: 12 });
  var bloc = function (nom, lignes, x) {
    pdf.texte(nom, x, 212, { corps: 10 });
    lignes.map(function (l) { return String(l == null ? '' : l).trim(); }).filter(Boolean).forEach(function (l, i) { pdf.texte(l, x, 230 + i * 16, { largeur: 225, gras: i === 0 }); });
  };
  bloc(t.pour, [d.prenom + ' ' + d.nom, r[20], r[21] + ' ' + r[22], r[23]], g);
  bloc(t.de, ORGANISATEUR.concat([P.adresse_reservation]), 310);
  pdf.filet(316).filet(384);
  pdf.texte('Brocante de Temploux ' + (r[27] || P.edition), g, 344, { corps: 12, gras: true, largeur: 330 });
  pdf.texte(t.stand.replace('{f}', nb(d.facade)).replace('{p}', nb(d.profondeur)).replace('{j}', t[cleDe_(JOURS, d.jours)] || d.jours) + ', zone ' + d.zone, g, 364, { largeur: 330 });
  pdf.texte(somme, D, 357, { corps: 20, gras: true, largeur: 140, aDroite: true });
  if (type === 'Confirmation') {
    pdf.texte(t.merci, g, 424, { corps: 12 });
    pdf.texte(t.place, g, 466, { corps: 15, gras: true }).texte('Zone ' + d.zone, g, 490, { corps: 14, gras: true, largeur: 90 }).texte(lieu_(d, ctx.zones, langue), 156, 490, { corps: 12 });
  } else {
    pdf.texte(t.comment, g, 432, { corps: 15, gras: true });
    var m = qr_(contenuQr_(P, montant, d.numero)), n = m.length, cote = 168 / n;
    m.forEach(function (ligne, l) { for (var c = 0; c < n; c++) if (ligne[c]) { var fin = c; while (ligne[fin + 1]) fin++; pdf.carre(g + c * cote, 458 + l * cote, (fin - c + 1) * cote + 0.1, cote + 0.1); c = fin; } });
    pdf.remplir();
    pdf.texte(t.scanner, g, 648, { corps: 10, largeur: 168 });
    [[t.montant, somme], [t.compte, P.iban], [t.beneficiaire, P.beneficiaire], [t.communication, communication_(d.numero)]].forEach(function (x, i) {
      pdf.texte(x[0], 276, 470 + i * 46, { corps: 10 }).texte(x[1], 276, 487 + i * 46, { corps: 14, gras: true });
    });
    pdf.texte(t.recopier, g, 690).filet(760).texte(t.mention, g, 780, { corps: 9 });
  }
  return pdf.blob(nomDeFichier_(titre + ' ' + d.numero) + '.pdf');
}
var LARGEURS = [
  "7q7q9vfgfgopij5b9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg7q7qg8g8g8fgs7ijijk2k2ijgzlmk27qdwijfgn5k2lmijlmk2ijgzk2ijq8ijijgz7q7q7qd1fg99fgfgdwfgfg7qfgfg6666",
  "dw66n5fgfgfgfg99dw7qfgdwk2dwdwdw9a789ag800fg0066fg99rsfgfg99rsij99rs00gz0000666699999qfgrs99rsdw99q800dwdw7q99fgfgfgfg78fg99khaafgg899kh99b4g8999999fg",
  "ex7q9999a5fgn6n6n6gzijijijijijijrsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopdwfgfgfgfg7q7q7q7qfgfgfgfgfgfgfgg8gzfgfgfgfgdwfgdw"
].join('');
var LARGEURS_GRAS = [
  "7q99d6fgfgopk26m9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg9999g8g8g8gzr3k2k2k2k2ijgzlmk27qfgk2gzn5k2lmijlmk2ijgzk2ijq8ijijgz997q99g8fg99fggzfggzfg99gzgz7q7q",
  "fg7qopgzgzgzgzatfg99gzfglmfgfgdwat7satg800fg007qfgdwrsfgfg99rsij99rs00gz00007q7qdwdw9qfgrs99rsfg99q800dwfg7q99fgfgfgfg7sfg99khaafgg899kh99b4g8999999gz",
  "fg7q9999a5fgn6n6n6gzk2k2k2k2k2k2rsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopfgfgfgfgfg7q7q7q7qgzgzgzgzgzgzgzg8gzgzgzgzgzfggzfg"
].join('');
// Le logo de la brocante, en noir, 828 sur 300 points
var LOGO = [
  "GhTjec&UShFoYnW%&,9]dn;?QiI-A#ACCPf1QO;:\"5fXcL8@?A;k$)N#kKN\\F:^+g&]0DA=^E#Qd7#nO-$dcZWIIpY1_!->h<icp,uNa^iM\"uZa[aS_Hg;1urDLrYPCJ0oS5]Cn:/b?@rWK.%go1t-",
  "4%3fiib57]f;<!CBW%-RaFbL3\\PJYKI^#Tb-[\"Gr2g(^D;tWg)lTF0rdc+B,7&T(#3k_2E<#k1F_)_D$IAdfsT?nF^3moa?S5p^\"4NB7&Pg`Umo];31?,`:h+6g\"OZT]AmFPr\\UKamq2d9T:MHH)Fp",
  "m'N1U2ic^jHZ%VNFD4)IWSqH-\\=!ICaU'31b\"\"f8YaGVHFlCV>q!d0_K?Vuai?5eGG5XmQnJAnN(.KeoZbi,Sa)B?3T8TuG\"E,JDh=O0Rffc)2UST]S#H)0BY]&@lrC[teD!^XO#CZfr=[pf=VR+gi",
  "fC7Z7(W&.%Ti92tAK)VW\\o*HHiLn$'\\'`RTDN^d1l*d*gFT/B61(?\\\".ABaM(lgnE*]^'@jJp\\NA]LDW*Q;ttTHSt(\"g7K1OaBTcjD`B#O05er(BpAMTd.ZfE(@[]-;jY)!>h7-SC55\"X8HTdG\"`X,",
  "*h(TrTH3e=eN6\"3iEIZ!8hp>nptirgQ2fVl38N)p$Wl0!1MkBl.>X#?$'[<\"mg9\"XRK'HI@`?aAUsZ.tk@;\"QmT;mo%d.04C801e/(KY#G9TJXHtUj3]:j:8Vj_\\b2&AD4\\AgUA\\5:C<Q+9h=8$=pj",
  "]`+E]'m8MpI1!(a*=e)>Iq[6oTZ-fB_#G'eRc*gJk7P;PG2?*4Z-]`@gbAn$\"\\3m4$(pV;3MD*(UIpQk*U#!/d0jX\\b'.TgA%.tKkfBGBrG+p$%h@@Ye?:4EQScjF*>+hlZncUUIA=B),Mbp[8#nYj",
  "pRL+9LAeeVNk_cM_gD\\&Np</b3@tXMd8?=\\9V(@j.>LYYlSRS;kDjLgEs%@;$k0T@DUaYtF,%HCj@`7X;Vk:BNbaK$f^KR4R!IjFrp=./,;[@f+CK^GV]Cd*^;\"rRd86m4Tu3dgZu?r2.F9doB,&,V",
  "aQ%&X9Vncn8,1XtE_LS\"(kd&l-gXeUW*aTK3jlQ?WH.09i&!ek7u'eY56.fH#+a'U@TK!#N>uW2i0<F^\\\\n,%!]rIPB6Q>H)E@\\M@rnQD.F<Yk1?T1,*PeYk/\\^KA0mr!h%SojG0HA1T]C+n<nMfjQ",
  "U=4Y1B-\"D=SDc[<%t#UO]%3kT42+SU$_/P(Ei2j``R8i%BlIg-\\f\"$)F!*S)a/N*[bh.LB<&JZa<Ta\\B5oZS*QtiJsHIE0&XWQ3h3$q,b92;bVLc#FXSo8WB\"&l=[*BnT?SF_]WBcr.ja;fq5O3f_d",
  "FM>at0ML`POfM7U,.,!HFE8\\io;qO'BD%\\12Otq18*3QRRRqC]*1\\GOjJ[2k7>D>CU>rT*.HZ%el:=[XlEFj?N:I3$E'C0kA!tC-G.1E#\\\\n'P,LRk40m!,E;_:&jq6kL]^p&@2KBR]9gF[X1N$H/9",
  "Cp/Iia(KG\\0f^q2Wm%H;o>A\"X!Wo9'd@oV1okuXH:!O.HU2oGqS5Z9FgJ^d;KK7S?e)q4qG!<fJGtK=#m@DS^5Ek1q/p5+6o3jIo\"Qu<:Fu\"hYmu6H&VpNn_ZR!*,*4>2KMb_[G3&7iq9)>%$$-=.D",
  "7tqoRf]g73jrHPLS?a,NFP_`o]%3i.:(L*08'\\$Z&?^*L]Ha`3>?de\"Kndt&OF<hOgl9@.?MSIdY$j`=s&?DgZtk\\n3*jTR`r,\\K;:1L^%Yk]Yl\\su\\[?!b)?kCqW#*.JXoV0eEqZAeSCTA\"J;p)k5",
  "f;H_2FeLUKGA?)G;4W\"l*$-Mg(KWY]33dX>1)PD`JVhnN31RN]oJt+5&\"PK!Mles_RnhY8ZbM@F;WGDgbW$q1+#Y-JjB$i#VNme7BUo*ILX.t(qVLJDin<4dNEpOMRUn-4+1IfT4S^5nWM=K(I%THU",
  "8h&OUb?!@%:(bL</rU>lcDM[X/_o`'jG'EF*PU!:jO7L&F2iKdC#tJPUJpQ!ZoSXG%qZf;8Cj;WbAe2V:L^PY5&b0IO_9]f_Jof<+(]nHFu\\=-BssT+]o'u?EV;BTe@5X*Xi#O:[,D]<Nb6cdQQ::P",
  "bAl4Qf^[\"Q3)'^[*6p:n:030!hhE@3Vn^LhG#7\\X6mjmq%h+Y;,DSdeh;QG@&!kbDcH\"9CRMeVje*V*RIbGpL%k4sNFJ0kN;^A8kcnd[tmB(`UW^0(LS2_\\g8WG)Egn2FIG;udaX9cVF(<nm?a=E;k",
  "B_\":h%i\\8E!=9e#@8<(Dd+8^I9T4T+l0trVD`^(P[\"?^3]:9ceIGS\\HS[9Z_@j7logo$Gn=3HW\\G%/RK87cuq%NO\\9Vb-!9Ve[8.G.LbMAZ\"Cm=nO1'<?+fpMJ[BurBDA[2rq>UVk%lcbGoG%f,^f<",
  ";\"h_'QF;RFmZB<n1jt06W.fYkFi;pP?c?%#=iUpjT08Bs%4Xl7*%YfdcjBOk7jb-@FZRap.D+O-Ojcas$Vj3P*BSo==q-L\\V!.!3*ZW7`\"@pj;es97lqgU(CPoRCU78=*+ZI9OPkSP*^T!S6,RB:7.",
  "E%7dsR<>fTY/qY.HnZZqE;Je*,H\"[alH0X6@\\ui1cf_4eeA6_)3p0F^,`_VePLV\\c7CY6s:,hWt3Ce5=\"sknK?l&-0G1uSH)930:1\"(B]qg%?=;\"leg`2Za;m*io`LH7'N:ka^H6N/MsFdN5\"Vro)h",
  "2]Q)CW3Nr`d:mtr:Q>iVoc;i03'7p]Ef=\\-GK,o3B\"F!'Nq)4),rnDPmoH)[Ar`@L7AkFo7MhHLMC$=*N]UPPs&:eJ\\OfNs,qN=Oo4,lkg:2AdGY87I]^Me*%.>HcR)2,OiSI_T%Bc^r/PPo3mpKY'",
  "'/d.]RLOUAEaD\\(-ol_RL]6&)L,JlTL[oBGXUA@D#id;UpDKAucW>^nFI^a`\\;VppXPo@A_a<n3d71V]KB6*-G)=G=5*;@;De\\0g7IDuY3VC15XHa1gZ!=A?.EFE2H:qhJ!02Yr3csQTrUA0]EC\"QN",
  "^@64&98Z?CiG6m]16_Q3\"_!lXZ\"<2Sd_b:YKTX7\"T7=3@J#H/<\\E](#KhnDq>%Zm7KBjc/WN^?Gb:7p!9AIqZn)!kA_SZNca,gr^,kLp:f)CX]9+3B4:8dt^Qj4>qLG`Go(m9@AJrL\"[R.fE)j*1n[",
  "7>a[FS1Emb>:@c[qnd#4WS[dt\"#H7_ofkDl0uXaM2[fc*WZb\\Q\\:qZQg'Nb]7pfB2V9?5bFu/<2).pAT2i<KmMF3mpjQokG<`0^!<O[0o!MPnIhFY:D@7l#ZV^Y6:4_ZE4eTHt_qKcA$8TJ:j)l-&t",
  "DsY8d.#jk7nSB`&1![\\#msF?$s8$bGVkX,;kI?rq('BV;I'P@Vb7q5Ro&`\\]Zh9%70Lq%_iT2LK.ZSLZ(tkN0W4TH9PCo9\\.OK@WlTF0!)4i;2an/8PV->sX2E>>Tj`$l69$?G#lI8P!#Fujldnh3u",
  "]WkDAZu#8sPrXZo+@j;)6OiIgX`!Dd29@R227Vd<i=7loB=]4i(`XJ743/\"9g-?+M36(K&jj:peDsJfl^1E<uj^M;-igtL2D)lc3XRaA[kR+60B$l+GNM`sEOdpAr\"Ke$0No;o9n(m*]a\\S.0Vpp%W",
  "X.sYHBC'RWg2IQK3h\\m1_&TV:@im7(;!oW(^'dS\\3,9\"^.lGRIU[q$UnLX&LldBNM4RM?gWfIh,kST\\@6dd7p&VSblc<#$-.$VT'/TM)o_^u\"</NEk[q3@coCiUYt*p<4DC$7rLAkn\\2]e%%Gcg](g",
  "T.^_QWb\"W^%I6]OF8hK%&'sL?c8[BAr.HnK.eJW/j0aBKfFD@F(?ThT[H(;3n*2b80>/:Rl9H0I1HcpC*0SLm1#s0ln-0dm`P;dAO>4?Q:@G6'bKOZ9*/,CQp=Qq9l\\'QDQ[9*t?2W*eY0@07:E:eY",
  "i4?_X/Pf-\"3uZ#P&0)Z\\Tk+sf;ZR814EXb,L79[J5@kM/\"!M1';S@d78&Yn,O\"(SIq:8hjGS@QLR]tS:3MO@.>QKh'jPWd%Eo*cP0RtB'V[Qc8EQ`)#l)^HrT1+Wtp'r$'F`Ja,WVVVZqOH!RGD2'1",
  "XeZ<T<4_.pgaV2n/3$PeOf?6Q)\\r?c-B8MVV<Cn+BnhY@b#WQ$BC%E7*W-3o@\"P/Ke'C*fi2B)BXDo]aJXgd4G8W@ugbg7)NK/i7;aY%J@pN&SFEDb5J^_t?@ku*>k#,h%Ugu&;1-07<K\\X%n:/S(k",
  "?`CdPYsZ<t5b^hFXXp<9(EG5Mmc(6,3r\\X<oRi#b\\Q4l3=]LdYX3hO?ps\"=VVha!)h\"bqDLP%(%RiL'Wl5*U@1$]RP>]D64>++8/0Wb#9JqkYc.Mb??Vd+FFEpfIhDq#r#.)_\"r\\'-R,/F8lfh7V4a",
  "\\D?#R^YDcKEJe&p3B8(M5A6I,`SnqD@u%=9MKhm9V>bc*=F,hb[(&C1lh#6g7u-Z>DdP6mRNdk7%b(dOFCaM^EZ/tiZReOgI;nA<=`]JEWCMt+D^p\\W*b32f/3-tu:-jns:-EPEme,Ul#05Obd>>3s",
  "M8Ru2Nr/MXlt\"Htfb6b+FP+qPESja]@gm>11-'=i4E0XUNaG:oPN2Z=;Sb[L3j*CZou)1t^#5.&EP_IsnEO.s[(X$155dE\"[0\"C.#nK*<[dKALbW4[FWeU;V:,R'fM%t.G$R\"K)h`@%bDL7pdlKD&5",
  "(\\8gL+WruJI_ha'dt6+o3fV;Vh8!cGI)&K1CGg,,23)#O9jp)J1[uBSIqJCX7ua%]:n:Z;BB!#Ue7HhLhr,Don7R,WXpG7`]Vg$m3Tl36*#fp5'Poa&ghFl-c8Zi'/aU`9:+tV&\\Me)6A/aX[eVqtO",
  "o6.;>O-:D?XheZX!_%\"):19ds(8\"qimW[6PNm8SZ5?(HDc7tYKFf<a^1<6S%LfbnIgo(R,6CG7!a-^EJ<\"?6Pip_)g$l;Mom^flG^k\"rO@a->SEa7C2:E#Du5I'pY\"NR^?&*fp2VokNA^[ju+/)!nn",
  "Pe%_r%s$\\!.if_2(G.l1,9t(<D:s2WL%BEcr<,&X@JDWRZPa]GkVRM=]^]j+jWoVBgRB0D+un);\\pNIrNYthC2;)#.j`d_\\h2XckT.-<G*X=&@qcM*)*>EL*NnJURH.1JFIa25mMA#!HSTTfDhl^^Q",
  "YFEpe@EnU>-)X]'64u4o-1t$./p>H7K(>Aue]J>V]5Yj[m+Cc?ErNqN_gAZ7BlQ401Rar=3Hq^p#s,V6VbpkBh!HrN^R<^<M0LY[k$*k;ETA2(9h[\\G(iIeWeR_KMcH@><`nP;jXW9D_bO;MmUAfZt",
  "6=G'tp-Qgg:BO*[GeBZ`2qtC'C>%hhoX!,5/T$c=ppB7CS?egnh9A#MFKjmge.hYdG.OD8LI43KY\"i6ieF\\:,H&!cFbFU&+]$t0\\J..nHoE2\"F&^`TLcl)>[!-G2=`atb[VsM7qp4.FnHqn^M,:3n\\",
  "gI?k>%o*3/[;OI\".kc\"oVGi&@=o)6EauQA'EHH:8_X4Q\"U;IcfDWdR2a]X$VbDohKR]s.ZFniq9aHd^ge-V0iE:_Os-5u\"*1OI`DC=T<(Nj:BTI?@I\\SPGY]PLa(*n2[Bb3RTp?($dH,?fBMm$qbWU",
  "dqL0>99-U'l!f.Uijf!4Y=KYrfT@EP46;c,bW1+(P]LoD_ahrK8PV##SA3+D[iK^`KWu'Kk`=`8SUSuN$h(IP^YQo'LI!hm,H(&ACgQ@M3PAU>I^N)Zk2N93c=8CdflfEekk$/^Y`4M&%f6e\"?ng^A",
  "p\\.C['oPhR3A;iPdq*Lt-$-dOQG_nWOql$(Be2:5SKi(5[,b&77@='U+m8^=46cl;Y<#D?YWa<e]Mk2)m_S_rD&aQ9S0-Sm7g8'?mlq!=>Jns/H^n^$1#URV<+\"8m7a>6$]OU;.^\"_f\"3&bgc3VZ#>",
  "(7.;2cYpVpZ0$5[iE7+'E&9[\"3.')$f\\.:700d*jkH//W51uKem-%#N1JSmh>:<8Yc<5,C4/[,Na8FHkNk6;2)KR9a&&RH^F<FcYk:@m]h`nmJ:<WX:f?RU6i37c2qe9tWBgiSVUOmR]r:u-+I+.10",
  "VtZ4iSUi!j[LHGe3]];FOMC\\hq$fB\"`F1U#\\65pj1pP1C*?K>=ei5k@/hqab8-n9`SPS+Ip$ZP*a'l)ob02;4RLl&@niB243&r7>SPR\"RG4>NX`TcurIF?K++]UaLRdA]Fn2.0W=KudOI]7YnI,t6d",
  "SoN`m;THX<g?'CW&S@W*;`U`^cL8qOKhg:C\\EL:V<PpbMcXM?7T)Ztq7Qp*]b`&<2U>\"]\\YQDjnmEU(g:A7QGep5FY3cDq07V-T0@FjrGS.Z/5c]*-8Np!mjm7T\"&?$ELQlCX5'I/=Es<n)oGh\"e#E",
  ":=tKrH-rTAs7@CMmHDY#F!#GP@u5bH=.SYA2!uN)hs1Uo;STZ5Ds\\C/pmUX-<4I23-]kpNZ%K*C\\`6>`DYhPX@\\n3dhH(kWpj8s_]tK&rYJ:*6ofaa-\"@C;,S2VOip^9Kk^A0E)9[8&$CFYA>c&Ki%",
  "o:P,,dLGnA]R695<E+j'L_CBarJknd1h*cg(oPIO+uWV;]V0Cm[+U7;*-@r:kEIH&MToMRoc;>1c4c)+4NMdh4t,DEV]\"?[qCkG$;=jn(RMHo,kh[.T#<Jj$lCd+V47BI1Y/<Fs4C=pJnq.p/n:uR%",
  "d;o#;q$.2Mhg5"
].join('');

// Pour les essais hors de Google (Node)
if (typeof module !== 'undefined') module.exports = { aJeter_: aJeter_,
  parseAmount_: parseAmount_, parseDate_: parseDate_, parseCsv_: parseCsv_, detectColumns_: detectColumns_, toTransactions_: toTransactions_,
  chronoSort_: chronoSort_, closingBalance_: closingBalance_, communication_: communication_, numerosStructures_: numerosStructures_,
  matchTransaction_: matchTransaction_, buildEmails_: buildEmails_, ibanValable_: ibanValable_, ligneDemande_: ligneDemande_, comparer_: comparer_, norm_: norm_, numeroSuivant_: numeroSuivant_, complet_: complet_, placesDe_: placesDe_
};
