---
title: Factures
slug: factures
order: 8
---

# Factures

La page « Factures » vous permet de consulter les factures que les utilisateurs doivent régler pour leurs demandes. Lorsqu'une demande est finalisée, elle est automatiquement ajoutée à une facture brouillon existante de l'utilisateur ou une nouvelle facture brouillon est créée. Une demande est finalisée quand sa date de clôture est renseignée, le jour de l'expédition à l'auditeur : le retour de l'enregistrement par le lecteur (attribution « Terminé ») ne suffit pas, la demande attend alors « Attente envoi vers auditeur » et ne figure encore sur aucune facture. Chaque utilisateur dispose d'un seuil de facturation (**21 € par défaut**, modifiable sur sa fiche) ; dès que ce montant est atteint, la facture passe automatiquement du statut « brouillon » à « émise ».

Lorsque vous ouvrez la fenêtre contextuelle « Facture », vous pouvez générer des fichiers PDF des factures à envoyer aux auditeurs pour leur demander le paiement.

Une facture porte l'un de ces quatre états :

- **Brouillon** — la facture se remplit encore avec les demandes terminées.
- **Émise** — la facture a été envoyée à l'auditeur. Son contenu ne peut plus changer.
- **Payée** — un paiement couvre la facture. Elle passe « Payée » toute seule dès que le paiement est enregistré.
- **Soldée** — on ne réclame plus rien, sans qu'un paiement ait été reçu.

Sur la page principale des factures, on trouve (1) un tableau présentant les factures existantes, (2) la barre de recherche et (3) quelques filtres que l'on peut appliquer à la recherche et au tableau. Vous pouvez filtrer les résultats par état, par type (« Factures standard » ou « Revue », les factures des revues, au stade [pro-forma](#les-factures-pro-forma) tant qu'elles sont en brouillon) et/ou par « Factures à relancer ». Les trois se combinent, sauf « Factures à relancer » qui remplace le filtre d'état. Le bouton « Effacer les filtres » les retire tous d'un coup. Une facture à relancer est une facture « Émise » depuis **plus de 30 jours** et pas encore réglée : elle apparaît sur fond orange clair, avec une petite horloge à côté de son état, et la page principale la compte « à relancer ».

Une facture qui porte une note la montre dans le tableau : sous le nom de l'auditeur, une ligne rose précédée d'un petit post-it en donne les premiers mots. La note entière est en tête de la facture, à un clic.

L'URL de cette page est https://eca-aveugles.fr/admin/bills

![Factures - capture 1](/admin/aide/images/factures-01.jpg)

## Ajout des factures

En règle générale, les factures sont générées automatiquement à partir des demandes ; leur gestion manuelle est donc assez simple. Cela dit, si vous devez créer une facture pour une raison quelconque et que celle dont vous avez besoin n'existe pas encore, cliquez sur le bouton « Ajouter une facture ».

Cela ouvrira le formulaire « Créer une facture ».

![Factures - capture 2](/admin/aide/images/factures-02.jpg)

Pour associer un auditeur et ses demandes disponibles, cliquez sur le champ « Rechercher un auditeur ... », saisissez un nom ou une adresse électronique, puis cliquez sur la ligne de votre choix.

![Factures - capture 3](/admin/aide/images/factures-03.jpg)

Cela affichera alors les demandes de l'auditeur que vous pouvez facturer. Cochez les cases correspondant aux demandes que vous souhaitez joindre à cette facture. Seules les demandes **terminées** sont proposées ici. Un message en ambre signale une demande sans tarif ; elle reste cochable, mais n'est pas cochée d'avance. Les demandes qui ne sont pas terminées sont grisées plus bas (voir ci-dessous).

![Factures - capture 4](/admin/aide/images/factures-04.jpg)

Vous n'avez pas à choisir le type de la facture : il se déduit de ce que vous cochez. Une revue (demande tarifée à la page) se facture **seule**, sur sa propre facture ([pro-forma](#les-factures-pro-forma) tant qu'elle est en brouillon) : dès que vous cochez une revue, les autres demandes se grisent ; dès que vous cochez une autre demande, ce sont les revues qui se grisent. Une note sous chaque ligne grisée le rappelle, et tout décocher rend tout cochable. Une revue n'est jamais cochée d'avance.

![Factures - capture 5](/admin/aide/images/factures-05.jpg)

### Les demandes qui ne peuvent pas être facturées ici

Sous la liste viennent, grisées, les autres demandes de l'auditeur, chacune avec la raison qui l'empêche d'être ajoutée :

- **déjà sur une facture** : le lien bleu « Sur la facture #… » ouvre cette facture dans un nouvel onglet, et indique son état (brouillon, émise…). La facture d'une revue y figure comme les autres ;
- **pas encore expédiée** (« Attente envoi vers auditeur ») : l'enregistrement est revenu du lecteur, mais n'est pas encore parti chez l'auditeur. Ouvrez la demande (l'icône à droite de la ligne) et renseignez sa date de clôture le jour de l'expédition : elle sera alors facturée toute seule. Sans date de clôture, elle resterait ouverte, et finirait « à suivre » ;
- **prestation pas encore terminée** (« À faire » pour une duplication, « Attente envoi vers lecteur », « En cours ») : l'enregistrement n'est pas fait, donc pas pesé, donc pas tarifé. Clôturez la demande : elle sera alors facturée toute seule. Une facture émise ne se retarife plus, c'est pourquoi on ne facture pas avant ;
- **tarifée à la page**, dans la liste d'un brouillon : elle ne va pas sur une facture standard, elle aura sa propre facture, au stade [pro-forma](#les-factures-pro-forma) ;
- **facture de revue déjà remplie**, dans la liste d'une revue en brouillon : elle ne porte qu'une revue ;
- **non facturable**.

Les demandes à clôturer viennent en premier, puis celles des factures en cours, et la liste s'arrête à dix. Pour en retrouver une autre, tapez son titre, son auteur ou son numéro dans la barre de recherche au-dessus de la liste : elle apparaît, cochable ou grisée, avec sa raison. Le lien « voyez toutes ses factures », sous la liste, ouvre la page des factures sur le nom de l'auditeur.

![Factures - capture 8](/admin/aide/images/factures-08.jpg)

Une demande déjà facturée automatiquement ne peut pas être associée une seconde fois : elle figure parmi les demandes grisées, avec le lien vers sa facture.

### Facturer une demande avant sa clôture

**Ce n'est pas la procédure normale.** Une demande se facture à sa clôture, quand son tarif est établi. Si vous devez malgré tout la facturer avant (une raison comptable, un accord avec l'auditeur…), le lien « **Facturer avant clôture…** » apparaît sous les demandes « pas encore expédiée » et « prestation pas encore terminée », dans « Ajouter une facture » comme dans « Ajouter une demande » d'un brouillon. Il ouvre un panneau qui exige **la raison** (15 caractères au moins) : dites pourquoi vous ne clôturez pas la demande d'abord.

- La demande doit avoir **un tarif**. Sans tarif, elle serait facturée 0,00 € pour de bon : le panneau le dit, et il faut renseigner le tarif d'abord.
- La demande **reste ouverte** : elle garde son statut. Elle porte le badge ambre « **Facturée avant clôture** » (dans la liste des demandes, et sur sa ligne dans la facture), qui disparaît quand vous la clôturez. Passez la souris sur le badge pour relire la raison. Vous pouvez la clôturer même si sa facture a été payée ou soldée entre-temps : sa première date de clôture reste autorisée, contrairement aux autres modifications de ce qui s'imprime.
- La raison et la personne qui l'a donnée figurent dans l'**historique de la facture** (« Demande facturée avant clôture »).
- Une demande sans tarif, déjà sur une facture, « non facturable » ou d'un autre type reste impossible à ajouter : aucune raison n'y change rien.
- Si vous retirez la demande de la facture, le badge disparaît avec elle.

Enfin, pour la nouvelle facture, vous pouvez :

(1) Choisir l'auditeur concerné

(2) Sélectionner l'état de la facture

(3) Indiquer une date de création

(4) Indiquer la date d'émission. Laissée vide, c'est la date de création qui compte comme date d'émission : c'est d'elle que partent les trente jours de « Factures à relancer », et c'est elle qui s'imprime. Un brouillon n'a pas de date d'émission ; le champ disparaît quand vous choisissez « Brouillon ». Pour une facture créée « Payée », la date d'émission reste obligatoire.

(5) Enregistrer la facture et la verser dans la base de données.

![Factures - capture 6](/admin/aide/images/factures-06.jpg)

Le montant total se calcule tout seul à partir des demandes cochées ; il s'affiche juste sous leur liste.

### Saisir une facture déjà réglée

Si le règlement est déjà arrivé, choisissez « **Payée** » dans « État de la facture » : le bloc du règlement apparaît. Renseignez la méthode, la référence (facultative) et la date de paiement — dans cet ordre, le même que dans le formulaire des [paiements](/admin/aide/paiements#ajout-des-paiements). La facture et son paiement sont créés en même temps ; le paiement apparaît ensuite dans la page [Paiements](/admin/aide/paiements). Sur la capture ci-dessous, antérieure à ce changement, une case « Facture déjà réglée » figure encore au-dessus du règlement : elle faisait la même chose que « Payée », et a disparu.

![Factures - capture 7](/admin/aide/images/factures-07.jpg)

## Modification et impression des factures

Pour modifier une facture ou télécharger la version PDF à envoyer au client, cliquez sur la ligne correspondante. Cela ouvre le modal de modification de la facture. Si des [annonces](/admin/aide/page-principale#annonces) en cours sont liées à la facture, elles s'affichent en haut du modal, encadrées de bleu.

Juste en dessous vient la **note** de la facture, sur fond rose comme un post-it, comme sur une [demande](/admin/aide/demandes) : un arrangement de paiement, une relance faite, une adresse à vérifier. Cliquez sur « **Ajouter une note** », ou sur « **Modifier** » s'il y en a déjà une. Elle s'enregistre seule, par son bouton « **Enregistrer la note** » ; « Annuler » la laisse telle qu'elle était. La note se modifie dans tous les états, même sur une facture payée ou soldée, et elle **ne s'imprime jamais** sur la facture : elle reste entre permanents.

### Un brouillon

Sur un brouillon, les fonctions de base sont les suivantes :

(1) La section « **Changer le statut** » permet d'émettre la facture

(2) « **Ajouter une demande** » ajoute une demande à la facture. Encore une fois, je ne le ferais pas, sauf dans des circonstances exceptionnelles, car les demandes sont automatiquement ajoutées aux factures dès qu'elles atteignent le statut « terminé ». La liste et sa barre de recherche fonctionnent comme dans « Créer une facture » : les demandes qu'on ne peut pas ajouter suivent, grisées, avec la raison (voir [Les demandes qui ne peuvent pas être facturées ici](#les-demandes-qui-ne-peuvent-pas-etre-facturees-ici)).

C'est le **passage** à « Terminé » qui fait entrer une demande sur un brouillon, pas le fait d'y être. Une demande que vous retirez d'une facture (« Retirer de la facture »), ou qu'une restauration a détachée de sa facture, reste « Terminé » sans être rattachée à rien : elle n'y retournera pas toute seule, même si vous la modifiez. C'est ici, avec « Ajouter une demande », que vous la placez sur la facture voulue. Seule exception : si vous la retirez pour changer son auditeur, le formulaire de la demande propose de la facturer directement au nouvel auditeur (voir [Changer l'auditeur d'une demande](/admin/aide/demandes#changer-l-auditeur-d-une-demande)).

(3) « **Supprimer la facture** » supprime définitivement la facture

Un brouillon n'a pas de bloc « Paiements » : il n'a pas encore été envoyé, et un règlement ne s'enregistre qu'une fois la facture émise. Son montant se lit en bas, sous « Montant total ».

![Factures - capture 9](/admin/aide/images/factures-09.jpg)

### Une facture émise

Une fois la facture émise, vous pouvez :

(1) « **Imprimer la facture** », en haut, pour générer le PDF à envoyer à l'auditeur. Si vous avez choisi un nouveau statut sans cliquer sur « Confirmer », une fenêtre « Statut non confirmé » vous prévient que la facture s'imprimera dans son statut enregistré

(2) « **Remettre en brouillon** » pour la corriger

(3) « **Marquer comme payée** »

(4) « **Solder la facture** » si l'on ne réclame plus rien

![Factures - capture 10](/admin/aide/images/factures-10.jpg)

Le bloc « **Paiements** » indique ce qui a déjà été encaissé et ce qui reste à payer. Cliquez sur un paiement pour l'ouvrir. Pour enregistrer un nouveau paiement, cliquez sur « **Enregistrer un paiement** » (voir [Paiements](/admin/aide/paiements)).

Pour corriger la référence, la méthode ou la date d'un règlement, ouvrez le paiement : elles se modifient là, et non sur la facture.

### Une facture finalisée

Une facture « Payée » ou « Soldée » ne peut plus être modifiée. Ses demandes non plus, pour ce qui s'imprime sur la facture : leur livre, leur date de clôture, leur type (duplication ou enregistrement), leurs pages et leur coût sont refusés tant qu'elle n'est pas rouverte. Le reste d'une demande (notes, format…) se modifie normalement. Pour la corriger, cliquez sur (1) « **Rouvrir la facture** » : elle repasse à « émise ». Une fenêtre de confirmation rappelle, avant de rouvrir, que ses paiements en seront détachés ; ils restent dans « Paiements ». Sur la capture ci-dessous, antérieure à ce changement, le bouton figure encore dans un encadré « Facture finalisée ».

![Factures - capture 11](/admin/aide/images/factures-11.jpg)

### L'historique

Vous pouvez consulter l'historique des modifications apportées à la facture en cliquant sur la section « **Historique de la facture** ». Une demande supprimée alors qu'elle figurait sur un brouillon y apparaît, avec le nouveau total, et de même si elle est restaurée.

![Factures - capture 12](/admin/aide/images/factures-12.jpg)

### Supprimer une facture

Seul un brouillon peut être supprimé. « Supprimer la facture » vous demande une confirmation.

Une facture supprimée quitte la liste, mais son numéro reste valable : en l'ouvrant par un lien (depuis l'historique d'un paiement, par exemple), la fenêtre affiche un bandeau rouge « **Facture supprimée** » et tout le reste est grisé, en lecture seule. Le bouton « **Restaurer** » du bandeau la ramène dans la liste, **en brouillon et vide** : ses demandes et ses paiements ont été détachés à la suppression et ne sont pas rattachés de nouveau (ils auraient pu être facturés ailleurs entre-temps). « Ajouter une demande » la remplit à nouveau. Si la fiche de l'auditeur a elle aussi été supprimée, restaurez-la d'abord.

![Factures - capture 13](/admin/aide/images/factures-13.jpg)

## Les factures pro-forma

La facture d'une demande **pour les revues** — celles que l'on coche « Tarifer à la page (pour les revues) » dans le formulaire de la [demande](/admin/aide/demandes#une-demande-tarifee-a-la-page-pour-les-revues) — passe par une étape de plus : la **pro-forma**, que la revue réclame avant de régler.

Une demande **tarifée à la page** ne rejoint jamais le brouillon de l'auditeur et n'attend pas son seuil de facturation. Quand elle passe à « Terminé », elle reçoit **sa propre facture**, créée **en brouillon**. Pour une revue, ce brouillon n'est pas un document interne : c'est la pro-forma, à imprimer et à envoyer au client. Son cycle est donc :

- **Brouillon** : la facture s'imprime « FACTURE PRO-FORMA », sans le filigrane « BROUILLON » des factures standard ;
- **Émise** : elle s'imprime « FACTURE », comme toutes les autres, et attend son paiement ;
- **Payée** (ou **Soldée**) : elle s'imprime « FACTURE » avec l'encadré « Facture acquittée », la date et la référence du paiement.

Son numéro est celui de la facture dans l'application, et il ne change pas à l'émission : le « n° » imprimé sur la pro-forma est celui de la facture qui la suit, le même que dans le tableau, et c'est celui que le client reporte sur son chèque ou son virement. Une revue porte une seule demande ; deux demandes donnent deux factures.

Dans le tableau, la facture d'une revue se reconnaît à la mention « Revue » sous son numéro, et la même pastille « Revue » figure à côté du titre dans la fenêtre de la facture. Elle suit ensuite le même chemin que les autres factures : émission, paiement, « Payée », « Soldée », historique.

Quand vous imprimez une revue en brouillon, la fenêtre propose d'abord « **Imprimer la pro-forma** », qui ne change pas son statut, puis « Émettre la facture et imprimer ».

Le PDF reprend la mise en page d'une facture standard — logotype, titre, bande « Facturé à » avec le numéro et la date (celle de la création de la pro-forma, puis la date d'émission une fois la facture émise), tableau, totaux, encadré de règlement. Le tableau porte le titre de l'ouvrage, l'adresse d'envoi WeTransfer (celle du client), la ligne de lecture (« Lecture de 42 pages, comptées comme 14 pages à 3,00 € ») et les frais d'envoi s'il y en a ; viennent ensuite le total et les modalités de règlement.

Quelques règles propres aux revues :

- une demande à la page ne se rattache qu'à la facture d'une revue, et une demande au poids qu'à une facture standard : le rattachement à la main l'interdit ;
- la facture d'une revue porte **une seule** revue : elle n'en accepte pas une seconde ;
- elle se crée aussi à la main, depuis « Ajouter une facture » : cochez la revue seule, la facture créée est la sienne ;
- tant que la facture est en brouillon (pro-forma), la demande peut revenir en arrière depuis « Terminé » : elle quitte alors sa facture, et la retrouve, avec le même numéro, quand elle repasse « Terminé ». Une fois la facture émise, remettez-la d'abord en brouillon ;
- une facture de revue supprimée n'est pas recréée toute seule : recréez-la depuis « Ajouter une facture », en cochant la revue.

## L'avis d'impression

Lorsqu'une facture doit être imprimée — par exemple quand le seuil de facturation vient de l'émettre, ou quand une demande à la page vient de recevoir sa pro-forma —, une fenêtre s'ouvre avec le bouton d'impression. Imprimez-la et envoyez-la à l'auditeur.
