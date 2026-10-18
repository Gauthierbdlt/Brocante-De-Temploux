# Brocante de Temploux

Site de démonstration pour la Brocante de Temploux. Le site est servi comme HTML/CSS/JavaScript statique et peut être publié sur Cloudflare Pages.

## Aperçu

- Page d’accueil responsive en français avec les informations de l’édition 2026.
- Parcours de réservation simulé : choix de durée, zone, surface, code brocanteur et coordonnées obligatoires.
- Tarif estimatif interactif, avec les règles et prix actuellement publiés sur le site officiel.
- Vues de démonstration pour le staff et l’administration.
- Export CSV d’exemples depuis la vue administration.
- Carte schématique illustrative pour les zones et services.

Les noms, volumes, disponibilités, inscriptions et recettes affichés sont fictifs. La maquette ne crée pas de compte, ne conserve aucune inscription, n’envoie pas d’e-mail et ne réalise pas de paiement. Le paiement en ligne, l’authentification, la réservation des emplacements, les rapports PDF/CSV complets et la carte exacte devront être connectés à un backend avant un usage réel.

## Déploiement de l’aperçu

Le dépôt peut être connecté à Cloudflare Pages avec main comme branche de production et le dossier racine comme répertoire de sortie. Aucun outil de build n’est requis. Le fichier d’entrée est index.html.

## Suite proposée

1. Valider la navigation, les rôles et les règles d’attribution des zones.
2. Ajouter Supabase Auth et PostgreSQL, avec des politiques d’accès distinctes pour exposants, staff et administrateurs.
3. Importer le plan officiel et modéliser zones, emplacements, disponibilités et affectations staff.
4. Ajouter une intégration de paiement et les confirmations e-mail après choix du prestataire.
5. Générer les exports complets PDF/CSV depuis les données réelles et préparer les sauvegardes avant ouverture des réservations.

Pour le développement, commencer par un projet Supabase Free dans une région de l’Union européenne. Garder les clés privées uniquement dans les variables d’environnement ou les secrets Cloudflare ; ne jamais les committer dans ce dépôt.
