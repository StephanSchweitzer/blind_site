---
title: Attributions
slug: attributions
order: 7
---

# Attributions

Les attributions disent qui lit quoi et quand. Une demande dit « qui a demandé quoi » ; l'attribution, elle, suit le livre chez le lecteur : quand il l'a reçu, quand il a commencé à lire, quand l'enregistrement est revenu aux ECA.

Une attribution est toujours liée à une demande d'**enregistrement**, et à une seule. La demande doit donc exister avant l'attribution : créez-la d'abord depuis la page [Demandes](/admin/aide/demandes). Une duplication n'a jamais d'attribution, puisqu'il n'y a rien à lire. Le statut de l'attribution, qui va de « Attente envoi vers lecteur » à « Terminé », fait avancer celui de sa demande.

L'URL de cette page est https://eca-aveugles.fr/admin/assignments.

![Attributions - la liste, ses filtres et le bouton d'ajout](/admin/aide/images/attributions-01.jpg)

La page comporte (1) un tableau répertoriant les attributions existantes et (2) un champ de recherche, qui porte sur le lecteur, l'auditeur, le livre et les numéros d'attribution et de demande. Quatre filtres le complètent : (3) par livre, (4) par statut, (5) de suivi (« À suivre », « À surveiller », « À jour ») et (6) la case « Audio déposé ». Le bouton « Effacer les filtres » les retire tous d'un coup. Le bouton (7) « Ajouter une attribution » est décrit plus bas.

Dans le tableau, sous la date d'envoi au lecteur, une pastille dit comment le livre est parti : « Envoi » ou « Retrait ». Les attributions les plus anciennes n'en ont pas, cette information n'étant pas notée à l'époque. Cliquez sur le nom du lecteur pour ouvrir son [dossier](/admin/aide/membres#le-dossier), ou sur « ↳ demande #… » pour ouvrir la demande liée. Une attribution qui porte une note la montre sous le titre du livre : une ligne rose, précédée d'un petit post-it, en donne les premiers mots.

Une attribution en attente d'envoi est « à suivre » après 60 jours sans lecteur ; un livre chez le lecteur est « à surveiller » après 60 jours et « à relancer » après 90 — les mêmes délais que pour les demandes, détaillés dans [Délais et suivi](/admin/aide/demandes#delais-et-suivi). Une attribution à suivre apparaît sur fond orange clair, avec sous son statut la mention « À suivre » ou « À relancer ».

![Attributions - des attributions à suivre](/admin/aide/images/attributions-02.jpg)

## Ajout des attributions

Cliquez sur « **Ajouter une attribution** », en haut à droite de la page. La fenêtre « Créer une nouvelle attribution » s'ouvre.

![Attributions - le formulaire de création](/admin/aide/images/attributions-03.jpg)

Deux choix suffisent : (1) le lecteur et (2) la demande. Le reste suit la demande. Le bouton (3) « **Créer l'attribution** » reste visible en bas de la fenêtre pendant que vous la faites défiler ; il est grisé tant qu'aucun lecteur n'est choisi, car une attribution ne peut pas exister sans lecteur.

Le même bouton existe dans l'onglet « Attributions » du [dossier](/admin/aide/membres#le-dossier) d'une personne. Depuis le dossier d'un lecteur, le formulaire s'ouvre avec ce lecteur déjà choisi ; depuis celui d'un auditeur, il ne propose que les demandes de cet auditeur.

### Choisir le lecteur

Cliquez sur le champ « Sélectionner un lecteur… », puis (1) tapez dans la zone de recherche un nom, une adresse électronique ou un numéro de personne. (2) Cliquez sur la ligne du lecteur voulu. Chaque ligne donne le nom, l'adresse et le numéro de la personne. La recherche porte sur toutes les fiches, quel que soit leur rôle : veillez à choisir un lecteur, car un auditeur est refusé à l'enregistrement.

![Attributions - la recherche d'un lecteur](/admin/aide/images/attributions-04.jpg)

Deux vérifications peuvent s'interposer au moment du choix :

- **le lecteur n'est pas actif** (indisponible, radié…) : une fenêtre « Personne inactive » donne son statut et le motif. Pour lui attribuer malgré tout le livre, choisissez son nouveau statut et cliquez sur « Réactiver et continuer » ; « Annuler » le laisse tel quel, et vous choisissez un autre lecteur ;
- **le lecteur a déjà atteint son nombre maximum d'attributions** (trois par défaut, réglable dans sa fiche au champ « Attributions simultanées max ») : une fenêtre demande confirmation. « Attribuer quand même » le garde, sinon choisissez-en un autre. La page [Disponibilités](/admin/aide/disponibilites) montre d'avance qui a encore de la place.

Une fois le lecteur choisi, l'icône à droite du champ ouvre son dossier dans un nouvel onglet.

### Choisir la demande

Cliquez ensuite sur (1) le champ « Sélectionner une demande… ». La liste s'ouvre sur (2) les demandes d'enregistrement les plus récentes qui attendent encore leur lecteur : nom de l'auditeur, date de la demande, livre et numéro de demande.

![Attributions - les demandes qui attendent un lecteur](/admin/aide/images/attributions-05.jpg)

Pour une autre demande, tapez dans la zone de recherche un nom d'auditeur, un titre ou un numéro de demande. La recherche montre alors toutes les demandes, mais celles qui ne peuvent pas recevoir d'attribution apparaissent grisées, avec leur raison : « Duplication — aucune attribution nécessaire », ou « Déjà attribuée », avec un lien vers l'attribution existante.

Cliquez sur la ligne de la demande voulue. Le formulaire se complète alors de lui-même :

![Attributions - le lecteur et la demande choisis](/admin/aide/images/attributions-06.jpg)

(1) le lecteur choisi, (2) la demande, (3) le livre, repris de la demande — pour le changer, changez de demande —, et (4) la date de réception, reprise elle aussi de la demande. La méthode de livraison prend la préférence notée dans la fiche du lecteur, si elle y figure ; vous pouvez la changer. Sous le livre, « Ouvrir l'éditeur audio » mène à son [éditeur audio](/admin/aide/editeur-audio), avec le nombre de pistes déjà présentes.

### Les trois dates et le statut

Plus bas, trois dates suivent le livre : la date de réception, la date d'envoi au lecteur — avec, à côté, la méthode de livraison, qui dit comment le livre part chez lui (envoi ou retrait) — et la date de retour aux ECA. Chaque date a son bouton « Aujourd'hui », qui la remplit d'un clic.

Le statut ne se choisit pas : il découle des dates, pour que les données restent cohérentes. Si seule (1) la « Date de réception » est renseignée, le statut est « Attente envoi vers lecteur ». Si (2) la « Date d'envoi au lecteur » est renseignée, il est « En cours », et lorsque (3) la « Date de retour aux ECA » est renseignée, il est « Terminé ».

![Attributions - les trois dates](/admin/aide/images/attributions-07.jpg)

Ces trois dates se remplissent dans cet ordre. Une attribution ne peut pas passer « Terminé » tant que l'enregistrement n'a pas été déposé dans l'[éditeur audio](/admin/aide/editeur-audio) du livre.

Déposer l'audio ne termine pas l'attribution : pensez ensuite à renseigner sa date de retour aux ECA. Tant que ce n'est pas fait, l'attribution reste ouverte, sa demande n'arrive jamais à « Attente envoi vers auditeur », et l'enregistrement n'apparaît sur aucune liste à expédier. Le filtre « Audio déposé » — comme la ligne du même nom dans le bandeau « À traiter » de la [page principale](/admin/aide/page-principale#ce-qui-est-a-suivre) — retrouve ces oublis : les attributions encore ouvertes dont le livre a reçu un dépôt audio depuis le début de la lecture (ou depuis sa réouverture). L'audio d'une lecture antérieure du même livre n'y compte pas.

Une attribution « Terminé » ne termine pas sa demande : celle-ci passe « Attente envoi vers auditeur », et le message de confirmation le rappelle, avec un lien vers la demande. Elle ne sera terminée — et facturée — que lorsque vous renseignerez sa date de clôture, le jour de l'expédition à l'auditeur (voir [Demandes](/admin/aide/demandes)). D'ici là, elle n'apparaît sur aucune facture. Dès que le statut affiché est « Terminé », le bouton « Imprimer l'étiquette d'adresse » apparaît sous le statut, pour préparer tout de suite l'envoi à l'auditeur.

Quand vous passez une attribution « Terminé », le message de confirmation cite aussi les duplications du même livre encore ouvertes — par exemple celles demandées par d'autres auditeurs pendant que le lecteur enregistrait —, chacune avec son lien : l'audio est là, elles peuvent être faites tout de suite.

Une exception : les revues. Quand la demande liée est [tarifée à la page](/admin/aide/demandes#une-demande-tarifee-a-la-page-pour-les-revues), son prix ne dépend pas de l'enregistrement, et l'attribution peut passer « Terminé » sans audio. Au moment d'enregistrer, une fenêtre demande confirmation : « Vous n'avez déposé aucun audio pour cette attribution. Êtes-vous sûr de vouloir la passer au statut « Terminé » ? ». Répondez « Oui » pour terminer l'attribution sans audio, « Non » pour revenir au formulaire. Les duplications du même livre ne peuvent toujours pas être faites : il n'y a rien à dupliquer, et puisque plus rien n'est en cours d'enregistrement, elles passent parmi les « Duplications sans enregistrement prévu » de la page principale.

Cliquez enfin sur « **Créer l'attribution** » pour l'enregistrer.

## Modification des attributions

Pour modifier une attribution, cliquez sur sa ligne dans le tableau. La fenêtre « Modifier l'attribution » s'ouvre, avec le numéro de l'attribution à côté de son titre. Tout en haut, avant le premier champ, se trouve sa **note**, sur fond rose comme un post-it : cliquez sur « **Modifier** » pour la changer, ou sur « **Ajouter une note** » s'il n'y en a pas encore. Comme un post-it, elle s'enregistre seule, par son bouton « **Enregistrer la note** » ; « Annuler » la laisse telle qu'elle était. Si vous cliquez sur le bouton d'enregistrement du formulaire alors que la note est encore ouverte, elle est enregistrée d'abord. Juste en dessous, encadrée en pointillés, vient la « **Note de la demande** » liée, s'il y en a une, avec un lien pour ouvrir la demande : inutile de recopier un avertissement d'un dossier à l'autre. Enfin, si des [post-its](/admin/aide/page-principale#post-its) sont liés à l'attribution, ils s'affichent à la suite, avec leur bouton « Fait ». Sur un écran large, ces feuilles se rangent côte à côte, de gauche à droite ; sur un téléphone, l'une sous l'autre.

Les champs sont les mêmes qu'à la création, à une différence près : le lecteur en place s'affiche dans un cadre, avec son nom et son adresse — et, s'il y a lieu, ce qu'en dit la page [Disponibilités](/admin/aide/disponibilites) : son indisponibilité (en orange si elle est en cours, avec sa date de fin ; plus discrète si elle est à venir) et ses « Notes de disponibilité ». Il ne se change plus par le champ de recherche mais par (1) le bouton « **Changer de lecteur** ».

![Attributions - le haut de la fenêtre de modification](/admin/aide/images/attributions-08.jpg)

### Changer de lecteur

Il arrive qu'un lecteur ne puisse pas terminer sa lecture. Pour confier le livre à un autre lecteur, cliquez sur « Changer de lecteur ». Le cadre « **Réattribuer à un autre lecteur** » s'ouvre sous le lecteur actuel (le bouton devient « Annuler », qui le referme) :

![Attributions - le cadre « Réattribuer à un autre lecteur »](/admin/aide/images/attributions-09.jpg)

1. Cliquez sur (1) « Sélectionner un nouveau lecteur… » et cherchez-le comme à la création : nom, adresse ou numéro. Les mêmes vérifications s'appliquent (personne inactive, nombre maximum d'attributions atteint).
2. Si vous le souhaitez, indiquez en (3) la raison de la réattribution. Elle reste dans l'historique de l'attribution ; sans raison, l'historique note simplement « Réattribution ».
3. Cliquez sur (2) « **Réattribuer** ».

La réattribution est enregistrée **dès ce clic** : il n'est pas nécessaire de cliquer ensuite sur « Mettre à jour l'attribution », et fermer la fenêtre ne l'annule pas. Le nouveau lecteur prend la place de l'ancien dans le cadre, et l'ancien rejoint (4) les « **Lecteurs précédents** », avec la date à laquelle il avait reçu l'attribution et la raison notée à ce moment-là. Cette liste n'apparaît que si l'attribution a déjà changé de lecteur.

Les dates de l'attribution ne bougent pas : si le livre doit être envoyé au nouveau lecteur, corrigez la date d'envoi et la méthode de livraison, puis cliquez sur « Mettre à jour l'attribution ». La méthode de livraison n'est jamais remplacée par la préférence du nouveau lecteur ; elle n'est reprise de sa fiche que si elle était encore vide. Aucun courriel n'est envoyé au lecteur, ni à l'ancien ni au nouveau.

La réattribution fait repartir le délai « chez le lecteur » de la demande : le nouveau lecteur n'hérite pas du délai du précédent (voir [Délais et suivi](/admin/aide/demandes#delais-et-suivi)).

Une attribution « Terminé » ne change pas de lecteur : le bouton « Réattribuer » reste grisé. Rouvrez-la d'abord (voir plus bas).

Une attribution ancienne, importée sans lecteur, affiche à la place du cadre le champ « Sélectionner un lecteur… » et un bouton « Attribuer ce lecteur », qui enregistre le choix tout de suite, de la même façon.

### Changer la demande d'une attribution

Si une attribution a été rattachée à la mauvaise demande, choisissez la bonne dans le champ « Demande » puis enregistrez. La nouvelle demande doit porter sur le même livre, ne pas être une duplication et ne pas avoir déjà sa propre attribution.

Les deux demandes suivent : la nouvelle prend le statut de l'attribution, et l'ancienne, qui n'a plus d'attribution, revient à « Attente envoi vers lecteur », comme si l'attribution avait été supprimée. Si l'une des deux figure sur une facture déjà émise et devait quitter « Terminé », le changement est refusé ; sur un brouillon, elle en est retirée.

Pour corriger le livre, modifiez-le sur la [demande](/admin/aide/demandes) : l'attribution suit automatiquement.

### Rouvrir une attribution terminée

![Attributions - le bas de la fenêtre d'une attribution terminée](/admin/aide/images/attributions-10.jpg)

Il arrive qu'une attribution ait été passée « Terminé » à tort — par exemple, un lecteur a envoyé une partie de sa lecture seulement, et enverra la suite plus tard. Dans ce cas, cliquez sur le bouton (1) « **Rouvrir l'attribution** », sous le statut. Une fenêtre de confirmation s'ouvre :

- la date de retour aux ECA est effacée, et l'attribution repasse « En cours », tout comme sa demande ;
- l'audio déjà déposé est conservé : inutile de le supprimer, le reste s'ajoutera à côté dans l'éditeur audio. Tant que l'attribution est « En cours », l'[éditeur audio](/admin/aide/editeur-audio#les-cadres-en-haut-de-la-fenetre) du livre avertit que l'audio peut être incomplet et nomme la personne qui l'a rouverte, pour que personne ne l'envoie à l'auditeur par erreur ;
- le livre repasse « En attente » dans le [catalogue](/admin/aide/catalogue) : il ne redevient « Disponible » qu'une fois un nouvel enregistrement déposé et confirmé ;
- vous pouvez indiquer la raison de la réouverture. Elle ne va pas dans la note : elle s'affiche sous le statut, avec la date et le nom de qui a rouvert (« Rouverte le … par … : … »).

Si la demande figure déjà sur une [facture](/admin/aide/factures) en brouillon, elle en est retirée automatiquement, et y reviendra lorsqu'elle sera de nouveau terminée. Si la facture a déjà été émise, la réouverture est refusée : rouvrez d'abord la facture et retirez-en la demande.

Une attribution déjà terminée reste modifiable (notes, méthode de livraison…) même si son audio a été retiré depuis ; seul le passage à « Terminé » exige un enregistrement. Le bouton (2) « Imprimer l'étiquette d'adresse » imprime l'étiquette de l'auditeur de la demande.

### Enregistrer ou supprimer

En bas de la fenêtre, (3) « **Mettre à jour l'attribution** » enregistre vos modifications ; il reste visible pendant que vous faites défiler. (4) « **Supprimer l'attribution** » supprime l'attribution, après confirmation ; la demande liée repasse alors en « Attente envoi vers lecteur ».
