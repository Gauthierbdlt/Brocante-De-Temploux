// Utile seulement chez Cloudflare Pages. Ce petit programme fait trois choses :
// il reçoit les demandes de stand (voir RESERVATIONS.md), il enregistre les modifications faites dans administration.html
// (voir ADMINISTRATION.md) et il garde les adresses officielles, par exemple /programme.html.
import { repondreReservations } from "./reservations.js";
import { repondreSite } from "./site.js";

const RESERVATIONS = "/api/reservations", SITE = "/api/site";

export default {
  async fetch(request, env) {
    const adresse = new URL(request.url);
    if (adresse.pathname.startsWith(`${RESERVATIONS}/`)) {
      return repondreReservations(request, env, adresse.pathname.slice(RESERVATIONS.length));
    }
    if (adresse.pathname.startsWith(`${SITE}/`)) return repondreSite(request, env, adresse.pathname.slice(SITE.length));
    if (adresse.pathname.startsWith("/_worker.js")) return new Response("Page introuvable", { status: 404 });
    // Cloudflare Pages retire « .html » des adresses.
    if (!adresse.pathname.endsWith(".html")) return env.ASSETS.fetch(request);
    adresse.pathname = adresse.pathname.replace(/(index)?\.html$/, "");
    return env.ASSETS.fetch(new Request(adresse, request));
  },
};
