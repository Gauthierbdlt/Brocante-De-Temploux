# Suivi des pages

Chaque page a un responsable et un moment de relecture, comme le demande le cahier des charges. Les fonctions sont des propositions : remplacez-les par des noms.

| Page | Adresse | Par rapport à l'ancien site | Responsable | À relire |
|---|---|---|---|---|
| Accueil | `index.html` | Réécrite | communication | janvier, et à chaque alerte |
| Préparer ma visite | `je-suis-chineur.html` | Nouvelle | logistique | juin |
| Accès et parkings | `contact-et-autres-informations.html` | Gardée pour l'accès, le formulaire est sur contact.html | logistique | juin, puis une semaine avant |
| Plan | `plan.html` | Gardée, même adresse | logistique | juin |
| Manger et boire | `manger-et-boire.html` | Nouvelle | logistique | juin |
| Camping | `camping.html` | Gardée, même adresse | logistique | avril |
| Halte-bébé | `halte-bebe-a-la-brocante-de-temploux.html` | Gardée, même adresse | logistique | juin |
| Boutique | `boutique.html` | Gardée, même adresse | communication | juin |
| FAQ | `faq.html` | Nouvelle | communication | janvier et juin |
| Réserver, prix et règles | `reservations.html` | Réécrite : page centrale des exposants | réservations | janvier |
| Demander un stand | `reserver-un-stand.html` | Nouvelle | réservations | janvier |
| Je suis brocanteur | `je-suis-brocanteur.html` | Nouvelle | réservations | janvier et juin |
| Concours | `concours.html` | Gardée, même adresse | réservations | juin |
| Programme | `programme.html` | Nouvelle : reprend le programme de l'ancien accueil | programme | juin |
| Festival BD | `festival-bd.html` | Gardée, même adresse | programme | juin |
| Brick Mania | `brick-mania.html` | Gardée, même adresse | programme | juin |
| Coxa Nostra | `coxa-nostra.html` | Gardée, même adresse | programme | juin |
| Les Aviateurs | `les-aviateurs-la-bande-son-officielle-de-la-brocante.html` | Gardée, même adresse | programme | juin |
| Photos | `photos.html` | Gardée, même adresse | médias | septembre |
| Vidéos | `videos.html` | Gardée, même adresse | médias | septembre |
| Affiches | `affiches.html` | Gardée, même adresse | médias | juin |
| Archive 2026 | `edition-2026.html` | Nouvelle | médias | ne change plus |
| Presse | `espace-presse.html` | Nouvelle | communication | juin |
| Notre histoire | `a-propos-de-nous.html` | Gardée, même adresse | communication | janvier |
| Où va l'argent | `ce-qui-nous-motive.html` | Gardée, même adresse | communication | janvier |
| Actualités | `actualites.html` | Nouvelle | communication | chaque mois |
| Devenir bénévole | `devenir-benevole.html` | Nouvelle | bénévoles | mai |
| Partenaires | `devenir-partenaire.html` | Nouvelle | communication | janvier |
| Contact | `contact.html` | Nouvelle | communication | janvier |
| Mentions légales | `mentions-legales.html` | Nouvelle | à désigner | janvier |
| Vie privée et cookies | `vie-privee.html` | Nouvelle | à désigner | janvier |
| Plan du site | `plan-du-site.html` | Nouvelle | se remplit tout seul |  |
| Recherche | `recherche.html` | Nouvelle | se remplit tout seul |  |
| Newsletter | `recevoir-la-newsletter.html` | Nouvelle | communication | janvier |

Les pages anglaises et néerlandaises suivent la page française.

## Les anciennes adresses

Toutes les pages de l'ancien menu gardent la même adresse, dans les trois langues. Seules les pages qui montraient une seule affiche ou une seule photo ont disparu :

| Ancienne adresse | Nouvelle adresse |
|---|---|
| `affiches-1990.html` et les autres années | `affiches.html` (`posters.html`, `posters-nl.html`) |
| `photos-1-jpg.html` et les autres photos | `photos.html` (`photos-en.html`, `fotos.html`) |
| `_media/….pdf` | `documents/….pdf` |

Ces renvois sont dans `contenu/htaccess.njk`. Ils marchent chez un hébergeur Apache, comme celui de temploux.be. À essayer le jour du changement.

## Avant la mise en ligne officielle

- [ ] Dates, prix, règles, horaires et coordonnées relus par le comité (A-VERIFIER.md)
- [ ] Textes anglais et néerlandais relus
- [ ] Droits des photos et accords des invités reçus
- [ ] Une vraie demande de stand envoyée, reçue et confirmée
- [ ] Anciennes adresses essayées, vidéo de 2026 déplacée
- [ ] Hébergeur corrigé dans `reglages/site.yml`, puis `mode_projet: false`
- [ ] Copie de sauvegarde faite, et deux personnes savent publier une annonce urgente
