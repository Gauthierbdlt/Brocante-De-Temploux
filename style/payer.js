// Page de paiement : lit la demande et le montant dans l'adresse, puis dessine le QR code.
import qrcode from "./qrcode.js";
import { contenuQr, euros, lireCommunication, montantValable } from "./paiement.js";

const bloc = document.querySelector(".paiement");
const $ = (s) => bloc.querySelector(s);
let { compte, beneficiaire } = bloc.dataset;
let demande = null, essai = "essai" in bloc.dataset;

function afficher() {
  const parametres = new URLSearchParams(location.hash.slice(1));
  const numero = parametres.get("demande") ?? "";
  const montant = Number(parametres.get("montant"));
  const reference = lireCommunication(parametres.get("communication"), numero); // sans elle, le message « ouvrez le lien » reste affiché
  const pret = Boolean(reference) && montantValable(montant);
  $(".sans-lien").hidden = pret;
  $(".compte-essai").hidden = !pret || !compte || !essai;
  $(".pas-ouvert").hidden = !pret || Boolean(compte);
  $(".a-payer").hidden = !pret || !compte;
  // Changer de langue garde la demande.
  document.querySelectorAll("a[hreflang]").forEach((a) => (a.hash = location.hash));
  demande = null;
  $(".erreur").textContent = "";
  if (!pret || !compte) return;
  // Le nom et le stand sont facultatifs : un ancien lien donne le même PDF, sans eux.
  const lire = (nom) => (parametres.get(nom) ?? "").slice(0, 170);
  demande = {
    numero, communication: reference, montant, langue: document.documentElement.lang, prenom: "", nom: lire("nom"), jours: lire("jours"),
    facade: Number(lire("facade")) || 0, profondeur: Number(lire("profondeur")) || 0, zone: lire("zone"), emplacement: lire("emplacement"),
  };

  const qr = qrcode(0, "M");
  qrcode.stringToBytes = (t) => [...new TextEncoder().encode(t)];
  qr.addData(contenuQr({ compte, beneficiaire, montant, communication: reference }), "Byte");
  qr.make();
  const image = qr.createDataURL(8, 32);
  $(".qr").src = image;
  const enregistrer = $(".enregistrer-qr");
  enregistrer.href = image;
  enregistrer.download = `paiement-${numero.replace(/[^\p{L}\d_-]+/gu, "-")}.gif`;
  const valeurs = { demande: numero, montant: euros(montant, document.documentElement.lang), communication: reference, compte, beneficiaire };
  for (const [nom, valeur] of Object.entries(valeurs)) $(`[data-valeur="${nom}"]`).textContent = valeur;
}
/** Le comité écrit son compte dans « Règles et prix » : on demande toujours le dernier. */
async function demanderCompte() {
  if (!bloc.dataset.serveur) return;
  try {
    const reponse = await fetch(`${bloc.dataset.serveur}/compte`);
    if (!reponse.ok) throw new Error(`Erreur ${reponse.status}`);
    const actuel = await reponse.json();
    [compte, beneficiaire] = actuel.ouvert ? [actuel.compte, actuel.beneficiaire] : ["", ""];
    essai = Boolean(actuel.essai);
  } catch (erreur) { console.error(erreur); compte = ""; } // un ancien compte serait pire que pas de compte
}
$(".sans-lien").hidden = location.hash.length > 1; // le temps de la réponse
await demanderCompte();
addEventListener("hashchange", afficher);
afficher();

bloc.addEventListener("click", async (e) => {
  const bouton = e.target.closest("[data-copier]");
  if (!bouton) return;
  await navigator.clipboard.writeText($(`[data-valeur="${bouton.dataset.copier}"]`).textContent);
  const avant = bouton.textContent;
  bouton.textContent = bloc.dataset.copie;
  setTimeout(() => (bouton.textContent = avant), 2000);
});

$("[data-pdf-paiement]").addEventListener("click", async (e) => {
  const bouton = e.currentTarget;
  const { edition, ...reglages } = JSON.parse(document.getElementById("reglages-pdf").textContent);
  bouton.disabled = true;
  $(".erreur").textContent = "";
  try {
    const { creerPdfPaiement } = await import("./pdf-paiement.js");
    const fichier = await creerPdfPaiement({ ...demande, edition }, { ...reglages, compte, beneficiaire, essai });
    const lien = Object.assign(document.createElement("a"), { href: URL.createObjectURL(fichier), download: fichier.name });
    lien.click();
    setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
  } catch (erreur) {
    console.error(erreur);
    $(".erreur").textContent = reglages.t.rate;
  }
  bouton.disabled = false;
});
