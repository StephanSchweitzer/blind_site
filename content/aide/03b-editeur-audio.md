---
title: Éditeur audio
slug: editeur-audio
order: 3.5
---

# Éditeur audio

Chaque livre du catalogue a son dossier audio : les pistes de son enregistrement, rangées dans le stockage des ECA. L'éditeur audio est la fenêtre qui gère ce dossier. On y écoute, télécharge, envoie, remplace, renomme et supprime les pistes, et on y retrouve celles qui ont été supprimées, dans la corbeille du livre.

Ces enregistrements sont souvent la seule copie qui existe. C'est pourquoi rien n'y est effacé d'un coup : une piste supprimée passe d'abord **quatorze jours dans la corbeille**, d'où elle peut revenir (voir [La corbeille et les 14 jours](#la-corbeille-et-les-14-jours)).

## Ouvrir l'éditeur

L'éditeur s'ouvre depuis plusieurs endroits, toujours sur le dossier du livre concerné :

- le [Catalogue](/admin/aide/catalogue), en cliquant sur la pastille de la colonne « Audio » (« 3 pistes », « Pas d'audio associé »…) ;
- le bouton « **Ouvrir l'éditeur audio** » de la fiche du livre, et celui placé sous le livre dans le modal d'une [demande](/admin/aide/demandes) ou d'une [attribution](/admin/aide/attributions) — le nombre de pistes y est affiché à côté ;
- la page [Doublons](/admin/aide/doublons).

![Éditeur audio - la fenêtre telle qu'elle s'ouvre](/admin/aide/images/editeur-audio-01.jpg)

En haut de la fenêtre figurent le titre et l'auteur du livre, l'état de l'enregistrement (« Audio disponible »…), son poids, le nombre de CD qu'il occupe (un CD par tranche de 720 Mo entamée, comme le tarif de la demande) et sa durée totale. Si une piste n'a pas encore été mesurée (« — » sur sa ligne), la durée est « Non calculée » et le bouton « Recalculer » à côté la mesure. Le chemin du dossier dans le stockage est écrit juste dessous.

Viennent ensuite deux onglets : « **Pistes** », la liste des fichiers du dossier, et « **Corbeille** », les fichiers supprimés de ce livre. Chacun indique entre parenthèses combien il en contient. « Actualiser » relit le dossier, pour vérifier que la liste affichée est bien celle du stockage.

## Écouter et télécharger

« Écouter », sur la ligne d'une piste, la joue dans le lecteur en bas de la fenêtre ; une seule piste joue à la fois. Les liens d'écoute et de téléchargement sont valables une heure ; passé ce délai, « Écouter » et le bouton de téléchargement les renouvellent d'eux-mêmes.

![Éditeur audio - « Tout télécharger (ZIP) » et « Tout supprimer »](/admin/aide/images/editeur-audio-02.jpg)

Pour (1) tout télécharger ou (2) tout supprimer, utilisez les deux boutons correspondants situés en haut de la fenêtre. « Tout supprimer » est décrit plus bas, dans [Supprimer des pistes](#supprimer-des-pistes).

L'archive de « Tout télécharger (ZIP) » contient les pistes et une liste de lecture, « Liste de lecture.m3u8 », dans l'ordre de lecture. Les fichiers gardent leur nom, sauf dans deux cas. Si un graveur de CD, qui range les noms caractère par caractère, ne les mettrait pas dans l'ordre de lecture (par exemple « 1000 10 » avant « 1000 2 »), chaque fichier est précédé de sa position (« 001 », « 002 »…) ; un message le signale à la fin du téléchargement. Un caractère que Windows refuse dans un nom (« ? », « " »…) est remplacé par une espace. Un fichier de l'archive renvoyé dans le même dossier est reconnu comme déjà présent. Si le téléchargement échoue en cours de route, l'archive n'est pas utilisable : cliquez sur « Réessayer ». Pendant la préparation de l'archive, les boutons qui modifient les pistes (remplacer, renommer, supprimer) sont désactivés : l'archive lit les pistes telles qu'elles étaient au départ.

Si l'enregistrement ne tient pas sur un seul CD, un choix « Archive ZIP » apparaît sous le bouton : « Un seul dossier » ou « Un dossier par CD », avec le nombre de CD entre parenthèses. Par CD, l'archive contient un dossier par disque (« CD 1 sur 3 », « CD 2 sur 3 »…), chacun avec ses pistes et sa propre « Liste de lecture.m3u8 ». Les pistes restent dans l'ordre de lecture, jamais réordonnées pour mieux remplir un disque : chaque CD reprend à la piste qui suit le précédent, et des pistes numérotées gardent leur numéro d'un CD à l'autre (le CD 2 ne recommence pas à « 001 »). Le découpage se fait sur le poids seul, et les CD sont remplis à parts égales : 1,5 Go donne trois CD d'environ 500 Mo. Un CD est compté à 720 Mo, comme pour le tarif de la demande : c'est la limite à laquelle s'arrêtent les anciens dossiers gravés aux ECA, un peu sous la capacité du disque. Si une piste dépasse à elle seule la capacité d'un CD, elle est seule dans son dossier, et le message de fin du téléchargement la nomme. Ouverte depuis une demande au format « CDR », la fenêtre propose d'abord « Un dossier par CD » ; depuis la fiche du livre ou une attribution, « Un seul dossier ». Le choix n'est pas retenu : il se fait à chaque téléchargement, puisqu'un même livre peut être demandé sur CD par un auditeur et envoyé par internet à un autre.

## Les cadres en haut de la fenêtre

Si une [attribution](/admin/aide/attributions) de ce livre est encore « En cours », un cadre orange « Lecture en cours : l'audio peut être incomplet » s'affiche en haut de la fenêtre : le lecteur n'a pas fini, et les fichiers présents ne sont peut-être qu'une partie de la lecture — par exemple après la réouverture d'une attribution terminée à tort. Avant d'envoyer cet audio à l'auditeur, vérifiez auprès du permanent nommé dans le cadre : celui qui a rouvert l'attribution, sinon celui qui l'a créée, sinon celui qui traite la demande. Le cadre n'empêche rien : il disparaît dès que l'attribution passe « Terminé ».

Une fois l'audio déposé, ce cadre devient bleu : « Audio déposé : l'attribution n°… est toujours ouverte ». Déposer l'enregistrement ne termine pas l'attribution ; si la lecture est complète, cliquez sur « Terminer l'attribution n°… » pour l'ouvrir et renseigner sa date de retour aux ECA. Si elle ne l'est pas, laissez-la ouverte : l'audio est incomplet, et le cadre le rappelle à qui viendrait le télécharger. Le cadre bleu concerne aussi une attribution encore « Attente envoi vers lecteur », mais pas l'audio d'une lecture antérieure du même livre : il n'apparaît qu'après un dépôt fait depuis le début de la lecture, ou depuis sa réouverture. Ce sont les mêmes attributions que la ligne « Audio déposé » de la [page principale](/admin/aide/page-principale#ce-qui-est-a-suivre).

Si la fenêtre indique « Dossier introuvable », l'emplacement noté pour ce livre ne contient plus rien. L'enregistrement existe souvent encore sous un autre nom : cherchez-le dans [Audio orphelin](/admin/aide/audio-orphelin) et rattachez-le plutôt que de l'envoyer à nouveau.

Si le dossier audio est partagé avec une autre fiche — cas des doublons issus de l'ancienne base —, toute suppression de piste est refusée, qu'elle porte sur un seul fichier ou sur l'ensemble : le message nomme l'autre livre et son identifiant. Le renommage et l'envoi de nouveaux fichiers sont refusés de la même façon : ils toucheraient aussi l'enregistrement de l'autre fiche. L'enregistrement étant le même pour les deux fiches, réglez d'abord le doublon : si les deux fiches décrivent le même livre, [supprimez celle qui est en trop](/admin/aide/catalogue#supprimer-un-livre) en laissant le dossier dans le stockage. Sinon, écrivez à l'informaticien (adresse indiquée dans le message) pour faire séparer les dossiers.

## Envoyer des fichiers

![Éditeur audio - le cadre d'envoi, au-dessus de la liste des pistes](/admin/aide/images/editeur-audio-03.jpg)

Pour importer un fichier audio, utilisez le cadre en pointillés situé au-dessus de la liste des pistes. Si vous souhaitez importer des fichiers individuels, cliquez sur (1) « Ajouter des fichiers » ; si vous souhaitez importer un dossier entier, cliquez sur (2) « Ajouter un dossier ».

### L'ordre des fichiers envoyés

Les fichiers envoyés s'ajoutent toujours après les pistes déjà présentes. Avant l'envoi, un cadre récapitule ce qui va partir : « Voir l'ordre d'envoi » liste les fichiers dans l'ordre où ils seront ajoutés, avec leur numéro de piste et le nom qu'ils prendront dans le dossier ; si le dossier contient déjà des pistes, il le signale, et les fichiers qui y sont déjà (même nom, même taille) sont écartés d'office — « Envoyer » ne propose que ceux qui manquent. Vous pouvez donc choisir à nouveau le même dossier après un envoi interrompu sans créer de doublon.

Si le fichier qui manque se trouve au milieu (le chapitre 5 alors que les suivants sont déjà en ligne), il sera tout de même ajouté après la dernière piste, donc joué en dernier : le cadre le signale avant l'envoi, avec la piste avant laquelle il devrait se trouver. Renommez-le ensuite pour le remettre à sa place.

Les fichiers envoyés reprennent la numérotation du dossier, avec le même nombre de chiffres que ses pistes (« 18 » après « 17 », « 018 » après « 017 »), pour qu'un CD gravé depuis ce dossier les joue aussi dans l'ordre. Quand ce n'est pas possible — un dossier numéroté « 1 » à « 9 » qui reçoit sa dixième piste, ou dont les numéros n'ont déjà pas tous le même nombre de chiffres —, le cadre l'annonce avant l'envoi : l'ordre reste juste dans le portail, mais sur un CD la nouvelle piste passerait avant une autre. Pour l'éviter, renommez les pistes pour que leurs numéros aient le même nombre de chiffres (« 01 » plutôt que « 1 »).

### Pendant et après l'envoi

Si certains fichiers ont échoué, le bouton « Renvoyer » affiché sous la liste des fichiers en échec reste le plus simple. Fermer la fenêtre fait perdre cette liste : une confirmation le rappelle avant.

Quand tous les fichiers d'un envoi sont arrivés, un livre « En attente » est marqué « Disponible », sauf après un « Remplacer » : refaire une prise ne dit pas que l'enregistrement est complet. Si des pistes ont été ajoutées ou retirées et que l'une d'elles ne peut pas être mesurée, la durée de la lecture passe à « Non calculée » plutôt que d'afficher l'ancienne. La durée est mesurée juste après l'envoi ; si la mesure échoue, le bouton « Recalculer la durée » affiché sous le cadre la relance.

Un seul envoi à la fois par livre : deux envois simultanés dans le même dossier pourraient s'écraser l'un l'autre. Si quelqu'un — ou vous-même, dans un autre onglet — envoie déjà des fichiers sur ce livre, l'envoi est refusé avant de commencer, et le message indique qui, ainsi que l'heure à laquelle le livre se libère de lui-même si cet envoi a été interrompu (dix minutes au plus). Pendant un envoi, restaurer une piste de ce livre depuis la corbeille, ou renommer une de ses pistes, est refusé de la même façon : l'envoi pourrait écraser le fichier.

Pendant un envoi, la fenêtre ne se ferme pas : quitter la page l'interromprait. Si vous cliquez malgré tout sur « Précédent » dans le navigateur, une fenêtre vous demande de confirmer ; « Continuer l'envoi » vous garde sur la page.

## Remplacer ou renommer une piste

![Éditeur audio - les boutons d'une piste](/admin/aide/images/editeur-audio-04.jpg)

Si vous souhaitez (1) télécharger, (2) remplacer par une nouvelle version, (3) renommer ou (4) supprimer un fichier, utilisez les boutons situés à droite de sa ligne.

### Remplacer une piste

Pour remplacer une piste par une nouvelle version — une prise réenregistrée —, cliquez sur « Remplacer » sur sa ligne et choisissez le nouveau fichier : il prend le nom de l'ancienne piste, donc sa place dans l'ordre de lecture, et l'ancienne version part dans la corbeille du livre. Supprimer la piste puis envoyer la nouvelle la placerait en dernier.

Tant que la nouvelle version porte son nom, l'ancienne ne peut pas être restaurée : l'onglet « Corbeille » le signale sur sa ligne, et il faut d'abord renommer ou supprimer la piste actuelle. Si l'envoi de la nouvelle version échoue et que l'ancienne est restaurée entre-temps, « Renvoyer » est refusé plutôt que de placer la nouvelle en dernier : cliquez de nouveau sur « Remplacer » sur la ligne de la piste.

### L'ordre des pistes et le renommage

Les fichiers sont classés dans l'ordre de leurs noms : les nombres dans l'ordre des nombres (« 2 » avant « 10 »), sans tenir compte des majuscules, des accents ni d'une espace entre un mot et son numéro (« Piste 01 » avant « piste 02 », « plage 09 » avant « plage10 »). Si vous souhaitez modifier l'ordre des fichiers, renommez-les en conséquence ; ils se réorganisent automatiquement après une actualisation ou lorsque vous fermez puis rouvrez l'éditeur audio.

Pendant que vous tapez le nouveau nom, la fenêtre indique la place que la piste prendra (« Deviendra la piste n° 3 »). Si un CD gravé depuis ce dossier la placerait ailleurs que le portail — un graveur range les noms caractère par caractère, « 10 » avant « 2 » —, elle le signale aussi ; le plus sûr est de donner au numéro autant de chiffres que celui des autres pistes.

Les caractères \ : * ? " < > |, les caractères invisibles (une tabulation collée avec le texte) et les noms réservés par Windows (« CON », « NUL », « COM1 »…) ne sont pas acceptés : Windows ne pourrait pas créer le fichier. Deux points qui se suivent (« .. ») sont refusés aussi. L'extension (« .mp3 ») est ajoutée d'office : si vous collez le nom complet, celle que vous avez tapée à la fin est ignorée. Un nom déjà porté par une autre piste du dossier est refusé dès la saisie. Un nouveau nom ne peut pas commencer par « ._ » (ni contenir « ._ » après un espace) : c'est la marque des fichiers de métadonnées que crée un Mac, que l'application ignore, et la piste disparaîtrait de la liste.

## Supprimer des pistes

Le bouton rouge à la fin de la ligne d'une piste la supprime. Une fenêtre de confirmation rappelle son numéro, son poids et son nom exact ; tapez son numéro pour confirmer, puis cliquez sur « **Déplacer dans la corbeille** ».

![Éditeur audio - la confirmation d'une suppression](/admin/aide/images/editeur-audio-05.jpg)

Comme le dit la fenêtre, la suppression est réversible pendant 14 jours : la piste est d'abord copiée dans la corbeille, la copie est vérifiée, et seulement ensuite la piste est retirée du dossier. Les pistes qui suivent ne changent pas de nom : elles remontent simplement d'un rang dans la liste.

« **Tout supprimer** », en haut de la fenêtre, déplace toutes les pistes du dossier dans la corbeille, de la même manière. Pour confirmer, il faut taper le nombre de pistes. Un gros dossier se vide en plusieurs étapes, sous une seule barre de progression ; la fenêtre ne se ferme pas pendant ce temps. Si l'opération s'interrompt en route — le dossier a été modifié entre-temps, la connexion a coupé —, le message indique combien de pistes sont déjà dans la corbeille, et la liste se met à jour : relancez « Tout supprimer » pour les autres, rien ne sera déplacé deux fois.

## La corbeille et les 14 jours

Une piste supprimée — par le bouton de sa ligne, par « Tout supprimer », par « Remplacer » (l'ancienne version), ou avec la fiche du livre quand on choisit d'envoyer son audio à la corbeille — n'est pas effacée : elle est rangée dans la corbeille du livre, avec le nom de la personne qui l'a supprimée et la date.

Elle y reste **14 jours**, comptés depuis sa suppression. Pendant ce délai, on peut la restaurer à tout moment. Passé ce délai, la **purge automatique**, qui passe chaque nuit, l'efface définitivement du stockage : elle ne pourra plus jamais revenir. Si un fichier a été supprimé par erreur, restaurez-le donc sans attendre.

![Éditeur audio - l'onglet Corbeille du livre](/admin/aide/images/editeur-audio-06.jpg)

Cliquez sur l'onglet (1) « **Corbeille** » pour voir les fichiers supprimés de ce livre. Chaque ligne indique le nom du fichier, son poids, la date et l'auteur de la suppression, puis où en est son délai :

- « **purge automatique dans 9 jours (20/10/2026 15:11)** » — le nombre de jours qui restent, et la date à partir de laquelle la purge pourra l'effacer ;
- « **purge automatique imminente** » — le délai est écoulé : le fichier sera effacé au prochain passage de la purge, la nuit suivante. Il peut encore être restauré d'ici là ;
- « **conservé indéfiniment** » — le fichier a été supprimé avant la mise en place de la purge automatique, qui ne le touchera jamais.

Le chiffre entre parenthèses, sur l'onglet, compte les fichiers encore restaurables. Un fichier déjà restauré reste dans la liste, avec la date et le nom de la personne qui l'a restauré, et la mention « Restauré » à la place du bouton. Un fichier purgé disparaît de la corbeille du livre ; sa trace reste dans l'onglet « Purgées » de la page [Corbeille audio](/admin/aide/corbeille-audio).

Une fiche de livre supprimée, elle, se restaure sans limite de temps (voir [Restaurer un livre supprimé](/admin/aide/catalogue#restaurer-un-livre-supprime)). Mais si son audio a été envoyé à la corbeille avec elle, ces pistes suivent la règle des 14 jours : passé ce délai, la fiche revient sans son enregistrement.

### Restaurer une piste

Cliquez sur (2) « **Restaurer** » sur la ligne du fichier. Il revient dans le dossier du livre sous son nom d'origine, et reprend donc sa place dans l'ordre de lecture. L'onglet « Pistes » le montre aussitôt.

La restauration est refusée dans quelques cas, et le message en donne la raison :

- **une piste du dossier porte aujourd'hui ce nom** — souvent la nouvelle version qui l'a remplacée avec « Remplacer ». La ligne le signale en orange et son bouton « Restaurer » est désactivé. Pour restaurer l'ancienne version, renommez ou supprimez d'abord la piste actuelle ;
- **un envoi de fichiers est en cours sur ce livre** — attendez qu'il se termine : il pourrait écraser le fichier restauré ;
- **le livre a changé de dossier depuis la suppression** — son enregistrement a été transféré à un autre livre, ou la fiche a absorbé un doublon. Le fichier irait sinon grossir l'enregistrement d'un autre livre.

L'éditeur restaure un fichier à la fois. Pour restaurer d'un coup tous les fichiers d'un livre, ou pour retrouver ceux d'un livre qui n'existe plus, passez par la page [Corbeille audio](/admin/aide/corbeille-audio), qui rassemble la corbeille de tout le catalogue, avec « Restaurer tout ». C'est aussi là que se fait la suppression définitive avant la fin des 14 jours, pour un fichier qui n'a aucune raison d'attendre.
