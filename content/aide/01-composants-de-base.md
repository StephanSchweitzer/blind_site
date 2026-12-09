---
title: Composants de base
slug: composants-de-base
order: 1
---

# Composants de base

## Un modal

Un modal est un formulaire contextuel que j'utilise pour faciliter l'ajout, la suppression et la modification d'informations. Elle s'affiche au-dessus du contenu actuellement affiché. Pour la fermer, vous pouvez soit cliquer sur le bouton « Annuler », soit cliquer en dehors de du modal.

Si vous avez saisi ou modifié quelque chose sans l'enregistrer, le modal ne se ferme pas tout de suite : il demande « Abandonner les modifications ? ». « Continuer la saisie » vous ramène au formulaire tel que vous l'aviez laissé ; « Abandonner » le ferme sans rien enregistrer. C'est le cas dans tous les modals de saisie, quelle que soit la façon de les fermer (« Annuler », la croix, la touche Échap ou un clic à côté). Un modal ouvert puis refermé sans rien toucher, ou juste après un enregistrement, se ferme sans rien demander.

Il en va de même si vous quittez la page avec une saisie en cours, dans un modal ou directement sur la page (Coordonnées, Équipe, Historique, Informations pratiques, Nous rejoindre, Mon compte) : par « Précédent » dans le navigateur, un lien du menu ou un autre lien. Une fenêtre « Modifications non enregistrées » vous demande de confirmer : « Rester sur la page » garde votre saisie, « Quitter la page » l'abandonne. Si vous rechargez la page ou fermez l'onglet, c'est le navigateur qui pose la question, dans ses propres mots.

## Une tableau

Une tableau affiche les résultats de la recherche et présente des lignes cliquables qui vous permettent de modifier le contenu de votre recherche ou d'ajouter de nouvelles lignes à la base de données.

## Quand une recherche ne trouve rien

Dans toutes les listes (demandes, attributions, factures, paiements, membres, catalogue, genres, dernières infos, listes de livres, doublons, corbeille et audio orphelin), une recherche sans résultat affiche un encadré « Essayez plutôt ». Il montre directement ce que vous cherchiez probablement, pas seulement d'autres mots :

- **Un filtre le cache.** « Le filtre « Statut : À faire » cache cette demande », avec la demande et ce qui l'écarte du filtre. Le bouton « Retirer ce filtre » relance la recherche sans lui. Rien n'est retiré sans votre clic.
- **Il est dans un autre onglet.** Par exemple, une personne cherchée parmi les auditeurs alors qu'elle est lectrice : « Trouvé dans « Lecteurs » ».
- **Un mot est mal orthographié ou en trop.** « Vouliez-vous dire … ? » ou « Chercher sans … », avec les résultats correspondants.

Cliquez sur une ligne de l'encadré pour ouvrir directement sa fiche, ou sur le bouton du bas pour lancer la recherche proposée.

Dans les champs de recherche des formulaires (choisir un auditeur, un livre, un lecteur…), la suggestion affiche aussi les personnes ou les livres trouvés. Un clic les sélectionne comme dans la liste habituelle.

## Un formulaire

Un formulaire est l'élément de base de la plupart des interactions sur le Web. Il comporte des champs contenant des informations et, une fois validé, modifie, crée ou supprime les entrées correspondantes dans la base de données. La plupart de nos formulaires sont intégrés dans des fenêtres modales pour faciliter la tâche des permanents. Dans les plus longs, le bouton d'enregistrement reste collé au bas de la fenêtre pendant que vous la faites défiler : inutile de descendre jusqu'en bas pour enregistrer une correction faite en haut. Le bouton de suppression, lui, reste tout en bas.

## Un champ

Un champ est une partie d'un formulaire dans laquelle il est possible de saisir des informations afin de modifier le contenu de la base de données lors de l'enregistrement du formulaire. Les informations modifiées dans les champs seront mises à jour lors de l'enregistrement et de l'envoi du formulaire.

## Un champ de date

Un clic sur un champ de date ouvre un calendrier : choisissez le jour, le calendrier se referme. Le bouton « Aujourd'hui », accolé au champ, le remplit avec la date du jour d'un seul clic ; il disparaît quand le champ porte déjà la date du jour. Certains champs facultatifs, comme la date de clôture d'une demande, proposent « Effacer » à la place une fois une date saisie.

## Un toast

Un toast est une petite vignette d'information qui apparaît en bas à droite de votre écran. Il vous informe qu'une opération a réussi (« Livre enregistré », « Demande supprimée ») ou qu'une erreur s'est produite, et propose parfois un lien qui facilite l'accès à la page que vous cherchez. Une erreur ne s'affiche que dans le toast : le formulaire reste ouvert, tel que vous l'avez rempli.

![Un toast en bas à droite de l'écran](/admin/aide/images/toast-01.png)

## Les messages d'erreur

Quand une action échoue, un message rouge s'affiche. Il en existe trois sortes :

- **« … impossible »** (« Enregistrement impossible », « Suppression impossible »…) : le portail a refusé l'action pour une raison qu'il explique, par exemple un livre encore lié à des demandes. Le message dit quoi faire ; rien n'a été modifié, sauf s'il indique le contraire.
- **« Connexion interrompue »** : la demande n'est pas parvenue au serveur, ou sa réponse ne vous est pas parvenue. L'action a donc pu être faite quand même : rechargez la page pour vérifier avant de recommencer.
- **« Erreur inattendue »** : personne ne sait encore pourquoi l'action a échoué. Le message dit ce qui a pu être fait ou non, et reste affiché jusqu'à ce que vous le fermiez. Cliquez sur l'adresse e-mail qu'il contient : le courriel se prépare avec la **référence** (« ERR-… »), la page et l'heure. Ajoutez ce que vous faisiez et envoyez-le. La référence permet de retrouver l'erreur exacte.
