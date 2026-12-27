// Page de paiement : lit la demande et le montant dans l'adresse, puis dessine le QR code.
import qrcode from "./qrcode.js";
import { communication, contenuQr, euros, montantValable } from "./paiement.js";

const bloc = document.querySelector(".paiement");
const $ = (s) => bloc.querySelector(s);
const { compte, beneficiaire } = bloc.dataset;

function afficher() {
  const parametres = new URLSearchParams(location.hash.slice(1));
  const numero = parametres.get("demande") ?? "";
  const montant = Number(parametres.get("montant"));
  let reference = "";
  try { reference = communication(numero); } catch { /* le message « ouvrez le lien » reste affiché */ }
  const pret = Boolean(reference) && montantValable(montant);
  $(".sans-lien").hidden = pret;
  $(".a-payer").hidden = !pret;
  // Changer de langue garde la demande.
  document.querySelectorAll("a[hreflang]").forEach((a) => (a.hash = location.hash));
  if (!pret) return;

  const qr = qrcode(0, "M");
  qrcode.stringToBytes = (t) => [...new TextEncoder().encode(t)];
  qr.addData(contenuQr({ compte, beneficiaire, montant, numero }), "Byte");
  qr.make();
  const image = qr.createDataURL(8, 32);
  $(".qr").src = image;
  const enregistrer = $(".enregistrer-qr");
  enregistrer.href = image;
  enregistrer.download = `paiement-${numero}.gif`;
  const valeurs = { demande: numero, montant: euros(montant, document.documentElement.lang), communication: reference };
  for (const [nom, valeur] of Object.entries(valeurs)) $(`[data-valeur="${nom}"]`).textContent = valeur;
}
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
