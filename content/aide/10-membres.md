---
title: Membres
slug: membres
order: 10
---

# Membres

Il existe quatre pages différentes, qui fonctionnent de la même manière puisqu’elles sont identiques, et qui représentent nos membres. Cela inclut les auditeurs, les lecteurs et les donateurs.

Étant donné que le statut de membre permanent n’exclut en rien votre rôle (un membre permanent peut être informaticien, lecteur ou trésorier), il diffère fondamentalement des trois autres statuts, mais, pour des raisons pratiques, il dispose également de sa propre page.

Cette distinction a conduit à la création de deux « rôles » parallèles dans les champs relatifs aux membres. Il y a (1) le « Type de membre », qui désigne le rôle que la personne occupe au sein de l'ECA, et (2) le « Niveau d'accès », qui définit les pages auxquelles le membre a accès.

Par défaut, tous les auditeurs ne peuvent disposer que d'un niveau d'accès « membre ». Cela signifie qu'ils ne peuvent en aucun cas accéder à la section /admin de notre Arbre Rose.

Au-dessus, vous avez le niveau d'accès « permanent », qui permet d'accéder à la section /admin d'Arbre Rose, mais pas à toutes les pages.

Enfin, le niveau d'accès offrant le plus de privilèges est celui de « Super Admin ». Le Super Admin a le pouvoir de créer de nouveaux permanents, de supprimer des permanents, d'accéder à toutes les pages et de modifier les mots de passe des autres utilisateurs.

Seul un Super Admin peut créer un nouveau permanent ou changer le niveau d'accès d'un membre. Sur les autres pages (auditeurs, lecteurs, donateurs), tout permanent peut ajouter un membre.

Sur la fiche d'un permanent, trois gestes sont également réservés au Super Admin : modifier son **email** (c'est son identifiant de connexion, et l'adresse où part le lien « mot de passe oublié »), **supprimer** sa fiche et la **restaurer**. Pour un simple permanent, le champ email est grisé et le bouton « Supprimer la personne » n'apparaît pas. Chacun peut en revanche changer son propre email depuis [Mon compte](/admin/aide/mon-compte).

Seuls les permanents et les Super Admins peuvent se connecter. Un permanent ramené au niveau « membre », ou dont la fiche est supprimée, perd l'accès à /admin immédiatement, même s'il était connecté.

Assez parlé des rôles et des niveaux d'accès.

Dans la fenêtre modale de modification de chaque utilisateur, un bouton « Dossier » permet d’accéder à son dossier, une page dédiée à la centralisation de toutes les activités qu’un utilisateur a effectuées tout au long de son parcours au sein de l’ECA.

Cette fonctionnalité a été conçue pour vous permettre, si vous le souhaitez, d’approfondir vos recherches sur une personne en particulier ou de créer facilement, en un seul et même endroit, différents types de demandes, d’attributions, de factures ou de paiements pour cette personne. Je vous en dirai plus à ce sujet dans la sous-section correspondante.

L'URL de ces pages sont :

Auditeurs : https://eca-aveugles.fr/admin/users/auditeurs

Lecteurs : https://eca-aveugles.fr/admin/users/lecteurs

Donateurs : https://eca-aveugles.fr/admin/users/bienfaiteurs

Permanents : https://eca-aveugles.fr/admin/users/permanents

Toutes les pages dédiées aux membres comporteront (1) un bouton « Ajouter un membre » permettant d'ajouter un membre, (2) un tableau répertoriant tous les membres existants du type actuellement sélectionné — le nom en premier, puis l'adresse e-mail ; sur la page des permanents, une colonne donne aussi leur niveau d'accès —, (3) une barre de recherche permettant de rechercher des membres du type actuellement sélectionné — les résultats les plus proches du nom tapé viennent en premier, et si la même recherche trouve aussi des personnes dans un autre onglet, une ligne « Aussi dans : Lecteurs (3) » mène directement à elles —, et (4) des filtres permettant de limiter le tableau et les résultats de recherche aux membres dont le statut est à jour et dont la cotisation est à jour. Le bouton « Effacer les filtres » les retire tous d'un coup.

![Membres - capture 1](/admin/aide/images/membres-01.jpg)

Le filtre « Statut » limite la liste à un statut précis, ou à « Non actifs », qui regroupe tous les autres — indisponibles aujourd'hui, radiés, décédés. Le nombre total de membres s'affiche en bas du tableau (« 1–25 sur N »). Les statistiques détaillent les non actifs en deux colonnes, « Indispo. » et « Inactifs ». Sur la capture ci-dessous, antérieure à ce changement, les compteurs « actifs » et « non actifs » figuraient encore sous le titre, ainsi qu'une colonne « Dernière mise à jour ».

![Membres - capture 2](/admin/aide/images/membres-02.jpg)

La page « Lecteurs » comporte également un filtre par langue, situé en haut à droite.

![Membres - capture 3](/admin/aide/images/membres-03.jpg)

Le même modal de base s'applique à tous les différents types d'utilisateurs, mais certains champs seront masqués ou affichés en fonction du type sélectionné.

## Ajout des auditeurs

Lorsque vous cliquez sur le bouton « Ajouter un membre » depuis la page des auditeurs, la fenêtre contextuelle « Ajouter un membre » s'ouvre avec le champ « auditeur » prérempli. Vous pouvez modifier cette valeur si vous le souhaitez, mais le principe est que si vous ajoutez un membre depuis la page d'un type de membre spécifique, c'est ce type de membre que vous souhaitez ajouter.

![Membres - capture 4](/admin/aide/images/membres-04.jpg)

Pour les auditeurs, la quasi-totalité des informations est facultative, car certains auditeurs n'ont pas de nom renseigné, d'autres n'ont pas d'adresse e-mail, d'autres encore n'ont pas d'adresse postale, etc.

Saisissez les informations que vous souhaitez ajouter dans les champs prévus à cet effet, puis continuez à faire défiler la page vers le bas.

Vous pouvez cliquer sur le bouton « Ajouter une adresse »

![Membres - capture 5](/admin/aide/images/membres-05.jpg)

pour ouvrir la section dédiée aux adresses. Comme certaines personnes ont plusieurs adresses, vous pouvez cliquer sur le bouton « Ajouter une autre adresse » (qui s'appelait auparavant « Ajouter une adresse ») pour ouvrir une nouvelle section d'adresse. Vous pouvez en ajouter autant que vous le souhaitez.

![Membres - capture 6](/admin/aide/images/membres-06.jpg)

Pour supprimer une section d'adresse, ainsi que l'adresse qu'elle contient, cliquez sur l'icône rouge en forme de corbeille située dans cette section d'adresse.

![Membres - capture 7](/admin/aide/images/membres-07.jpg)

Vous trouverez en bas de la page certains champs (1) qui portent pour l'instant la mention « gestconte », mais qui s'appelleront bientôt « Auxi-DV ». Ils servent à établir une « passerelle » entre nos deux systèmes et à assurer le suivi des utilisateurs. C'est aussi dans cette section « Comptabilité » que se trouvent, pour un auditeur, son seuil de paiement et son solde actuel.

Vous pouvez également définir vos préférences pour (2) « Méthode de livraison préférée » et « Format média préféré ». Si vous ajoutez ces informations, les valeurs par défaut correspondantes seront définies pour les demandes et les attributions des auditeurs.

![Membres - capture 8](/admin/aide/images/membres-08.jpg)

Cliquez sur le bouton « Créer une personne » pour enregistrer votre travail en cours et l'ajouter à la base de données.

![Membres - capture 9](/admin/aide/images/membres-09.jpg)

## Modification des auditeurs

Pour modifier un auditeur, cliquez sur la ligne que vous souhaitez modifier

![Membres - capture 10](/admin/aide/images/membres-10.jpg)

Cela ouvrira le modal « Modifier un membre ».

![Membres - capture 11](/admin/aide/images/membres-11.jpg)

Tout ici est identique à le modal « Ajouter un membre », à l'exception de deux éléments en haut : (1) le bouton « Voir le dossier », et (2) la ligne « Statut », qui donne sur une seule ligne le statut de la personne et celui de sa cotisation. Ouverte depuis le dossier lui-même (en cliquant sur le nom), la fiche n'affiche ni l'une ni l'autre : l'en-tête du dossier indique déjà le statut et la cotisation, et le statut s'y change (voir la section « statut » plus bas).

![Membres - capture 12](/admin/aide/images/membres-12.jpg)

La ligne « Statut » se trouve en haut du modal, au-dessus des champs de la fiche ; l'historique des changements y est replié. Sur la capture ci-dessous, antérieure à ce changement, la section figure encore en bas, sous les boutons.

![Membres - capture 13](/admin/aide/images/membres-13.jpg)

Si vous apportez des modifications, enregistrez-les (1) en cliquant sur le bouton « Mettre à jour la personne » ; si vous souhaitez retirer cette personne de notre système, (2) cliquez sur le bouton « Supprimer la personne ». Son historique reste consultable.

![Membres - capture 14](/admin/aide/images/membres-14.jpg)

## Ajoute des lecteurs

Cette section est pratiquement identique à celle consacrée à l'ajout d'un auditeur ou de tout autre type de membre, à l'exception de quelques options supplémentaires parmi lesquelles vous pouvez choisir. La première, et la plus importante, est le « Niveau d'accès ».

![Membres - capture 15](/admin/aide/images/membres-15.jpg)

Si vous attribuez à quelqu'un le niveau d'accès « permanent » ou « super-administrateur », vous devez indiquer son adresse e-mail pour qu'il puisse se connecter. Soyez prudent lorsque vous effectuez cette opération, car toute personne capable de se connecter peut accéder à la section /admin, qui contient de nombreuses informations confidentielles que nous ne souhaitons pas rendre accessibles à n'importe qui.

Vous disposez également des compétences des lecteurs, ainsi que de certaines préférences et remarques. La disponibilité d'un lecteur pour de nouvelles attributions et ses notes de disponibilité ne se modifient plus sur la fiche, mais uniquement sur la page [Disponibilités](/admin/aide/disponibilites) : la ligne « Disponibilité : à gérer dans Disponibilités » y mène et ouvre directement la fenêtre de ce lecteur. Le nombre maximal d'attributions simultanées se règle aux deux endroits : dans « Paramètres de lecture » sur la fiche (3 si on le laisse vide), ou dans les « Réglages du lecteur » de cette fenêtre.

Si vous mettez à jour les préférences, ces options seront renseignées automatiquement lorsque vous les associez à des attributions.

![Membres - capture 16](/admin/aide/images/membres-16.jpg)

Dans « Paramètres de lecture », vous pouvez également préciser les langues que le lecteur maîtrise, afin que nous puissions filtrer les lecteurs disponibles par langue si un livre nécessite une autre langue que le français pour être lu. Les captures ci-dessous, antérieures à ce changement, montrent encore les champs « Disponibilité (attributions) » et « Logiciel d'enregistrement », qui ne figurent plus sur la fiche ; le champ du nombre maximum d'attributions s'y appelle désormais « Attributions simultanées max ».

![Membres - capture 17](/admin/aide/images/membres-17.jpg)

Une fois que vous avez saisi toutes les informations, cliquez sur le bouton « Créer la personne » situé tout en bas du modal.

![Membres - capture 18](/admin/aide/images/membres-18.jpg)

## Modification des lecteurs

La modification des « lecteurs » s'effectue de la même manière que celle des « auditeurs » ; elle comporte simplement des champs supplémentaires pour les « lecteurs », qui se modifient de la même façon que dans la fenêtre contextuelle d'ajout d'un « lecteur ». Des statuts sont également disponibles en haut du modal, mais j'aborderai ce point plus en détail dans la section consacrée aux statuts.

**LES AUTRES CATÉGORIES DE MEMBRES**

Pour les donateurs et tous les autres types de membres, consultez les sections « Ajouter et modifier des types de membres » pour obtenir des guides détaillés et des captures d'écran. La procédure est exactement la même, car tous les membres utilisent les mêmes fenêtres modales et formulaires de base.

## Le dossier

Comme indiqué précédemment, la page du dossier peut être ouverte en cliquant sur le lien « Voir le dossier » dans le modal de modification d'un membre donné.

![Membres - capture 19](/admin/aide/images/membres-19.jpg)

Lorsque vous cliquez dessus, vous accédez au dossier de ce membre. À côté du nom, l'en-tête affiche le type de membre, le statut et la cotisation. Cliquez sur le statut pour le changer ou consulter son historique. Si des [annonces](/admin/aide/page-principale#annonces) en cours sont liées à cette personne, elles s'affichent sous l'en-tête, encadrées de bleu, quel que soit l'onglet ouvert.

![Membres - capture 20](/admin/aide/images/membres-20.jpg)

Les onglets situés au milieu de la page dépendent du type de membre. Un auditeur en a quatre : (1) toutes les demandes qu'il a jamais effectuées, (2) toutes ses factures, (3) tous ses paiements, et (4) les attributions qui lui ont été lues. Un lecteur n'a que ses attributions et ses paiements, et un donateur que ses paiements. Les autres types de membres (permanents, trésorière…) gardent les quatre onglets.

![Membres - capture 21](/admin/aide/images/membres-21.jpg)

Tous ces onglets fonctionnent presque exactement de la même manière que les sections correspondantes. Si vous avez besoin d'explications, veuillez vous reporter à ces sections. Dans les onglets « Demandes » et « Factures », la colonne « Auditeur » n'apparaît pas, ni la colonne « Client » dans l'onglet « Paiements », puisque c'est toujours la personne du dossier. Dans chaque onglet, les filtres ne s'affichent que lorsque la liste tient sur plusieurs pages (ou qu'un filtre est déjà posé), et l'onglet sert de titre.

Vous pouvez aussi ouvrir un dossier en cliquant sur le nom d'une personne dans la liste des [Demandes](/admin/aide/demandes) ou des [Attributions](/admin/aide/attributions).

## Section « statut »

![Membres - capture 22](/admin/aide/images/membres-22.jpg)

La ligne « Statut » vous permet de modifier la disponibilité et le statut d'une personne aux ECA. On la trouve en haut du modal de modification et, dans le dossier, en cliquant sur le statut affiché dans l'en-tête. Elle affiche le statut actuel ; cliquez sur « **Changer le statut** » pour ouvrir le formulaire (« Annuler » le referme sans rien changer). Quatre statuts peuvent être attribués à une personne.

(1) Actif : la personne est en situation normale et disponible

(2) Indisponible : la personne est temporairement indisponible

(3) Radié : la personne n'est plus affiliée à l'ECA.

(4) Décédé : la personne est malheureusement décédée

Les statuts « Radie », « décédé » et « actif » sont simples dans la mesure où ils ne sont soumis à aucune contrainte de délai. Il suffit simplement (1) de mettre à jour le statut, (2) d'ajouter un commentaire si vous le souhaitez, puis (3) de cliquer sur « Enregistrer le statut » lorsque vous êtes prêt.

![Membres - capture 23](/admin/aide/images/membres-23.jpg)

Le statut « indisponible » est un peu plus précis, car il nécessite une date de début et une date de fin. Ces informations sont indispensables pour nous permettre de gérer plus efficacement la logistique des membres.

Suivez la même procédure que précédemment et saisissez les dates aussi précisément que possible. Vous pourrez toujours revenir modifier ces dates ultérieurement si la situation venait à changer.

Une personne qui n'est pas active ne peut pas être marquée « disponible » : réactivez-la d'abord, puis rechargez sa fiche. Et une fiche supprimée ne reçoit plus ni demande, ni attribution, ni facture tant qu'elle n'est pas restaurée ; une demande supprimée dont l'auditeur a été supprimé ne se restaure qu'après lui.

![Membres - capture 24](/admin/aide/images/membres-24.jpg)

La modification du statut d'un utilisateur est un événement enregistré. Sous la ligne « Statut », « Historique du statut » indique le nombre de changements et la date du dernier ; cliquez dessus pour déplier l'historique complet. Dans le dossier, il s'affiche déplié dès que l'on clique sur le statut de l'en-tête.

![Membres - capture 25](/admin/aide/images/membres-25.jpg)
