// Utile seulement chez Cloudflare Pages, qui retire « .html » des adresses.
// Ce fichier garde les adresses officielles, par exemple /programme.html.
export default {
  async fetch(request, env) {
    const adresse = new URL(request.url);
    if (!adresse.pathname.endsWith(".html")) return env.ASSETS.fetch(request);
    adresse.pathname = adresse.pathname.replace(/(index)?\.html$/, "");
    return env.ASSETS.fetch(new Request(adresse, request));
  },
};
