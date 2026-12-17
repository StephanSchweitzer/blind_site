/**
 * Recapture les copies d'écran du mode d'emploi (public/aide/).
 *
 * Pilote Chrome par le Chrome DevTools Protocol, SANS dépendance nouvelle :
 * Node 22 apporte `WebSocket` et `fetch` en natif, et Chrome est déjà installé
 * sur les postes. Ajouter Playwright pour une poignée de captures aurait pesé
 * plus lourd que le service rendu.
 *
 * Les captures ne sont pas décoratives : le texte les commente (« cliquez sur
 * le bouton … »). Une capture qui contredit son paragraphe est pire que pas de
 * capture du tout — d'où ce script, pour que les refaire soit une commande et
 * non un après-midi.
 *
 * Usage :
 *   1. démarrer le serveur de dev (preview_start, ou pnpm dev)
 *   2. pnpm aide:shots            — toutes les captures déclarées
 *      pnpm aide:shots factures   — seulement celles dont le nom contient « factures »
 */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const BASE = process.env.AIDE_BASE_URL ?? 'http://localhost:3000';
const EMAIL = process.env.AIDE_USER ?? 'claude@eca.test';
const PASSWORD = process.env.AIDE_PASSWORD ?? 'ClaudeDev2026!';
const OUT_DIR = path.join(process.cwd(), 'content', 'aide', 'images');
const PORT = 9222;
const VIEWPORT = { width: 1440, height: 900 };

const CHROME_CANDIDATES = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

/**
 * Ce qu'il faut photographier.
 *
 * `clip` borne la capture à un élément — les captures d'origine cadrent le
 * modal ou le tableau, pas la fenêtre entière. `steps` ouvre ce qu'il faut
 * avant de déclencher.
 */
const SPECS = [
    {
        name: 'factures-01.jpg',
        // Assez haut pour que la carte tienne entiere : sinon son en-tete
        // passe sous la barre de navigation fixe.
        viewport: { width: 1440, height: 1500 },
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        // Filtre sur le compte de test : la base de dev porte de VRAIS auditeurs,
        // et public/ n'est pas derriere l'authentification.
        steps: [{ searchFor: 'stef' }, { sleep: 2500 }],
        clip: '.rounded-lg.border',
        // Les numeros reprennent ceux du paragraphe de 08-factures.md.
        annotations: [
            { n: 1, selector: 'table' },
            { n: 2, selector: 'input[placeholder="Rechercher par auditeur…"]' },
            { n: 3, selector: 'div.flex-wrap.gap-3:has(#bills-status)' },
        ],
        notesFictives: true,
        why: 'états Payée/Soldée, le filtre « Factures à relancer », une note sous l\'auditeur',
    },
    {
        name: 'factures-02.jpg',
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [{ clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 900 }],
        clip: '[role="dialog"]',
        why: 'le formulaire vide, avant qu\'un auditeur ne soit choisi',
    },
    {
        name: 'factures-03.jpg',
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickSelector: '[role="dialog"] [role="combobox"]' }, { sleep: 600 },
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: 'stef' } },
            { sleep: 1600 },
        ],
        clip: '[role="dialog"]',
        why: 'la recherche d\'auditeur, nom et adresse sur deux lignes',
    },
    {
        name: 'factures-04.jpg',
        // Assez haute pour toute la liste : les cochables, les grisees et la
        // ligne « N autres demandes… » sous elles.
        viewport: { width: 1440, height: 1500 },
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickSelector: '[role="dialog"] [role="combobox"]' }, { sleep: 600 },
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: 'stef' } },
            { sleep: 1600 },
            { clickSelector: '[data-radix-popper-content-wrapper] button' },
            { sleep: 2200 },
            // L'etoile du champ obligatoire fait partie du texte du libelle.
            { scrollToText: 'Demandes à facturer *' }, { sleep: 400 },
        ],
        clip: '[role="dialog"]',
        why: 'la recherche, les avertissements ambre, le début des demandes grisées',
    },
    {
        name: 'factures-05.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickSelector: '[role="dialog"] [role="combobox"]' }, { sleep: 600 },
            // Le compte de test : il a des revues libres (l'auditeur « ZZZ
            // Proforma » d'avant n'existe plus dans la base de dev).
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: 'stef' } },
            { sleep: 1600 },
            { clickSelector: '[data-radix-popper-content-wrapper] button' },
            { sleep: 2200 },
            // Coche la premiere revue : son libelle porte la mention.
            { clickText: 'Revue, tarifée à la page' }, { sleep: 600 },
            { scrollToText: 'Demandes à facturer *' }, { sleep: 300 },
            { scrollToSelector: '[role="dialog"] button[role="checkbox"][data-state="checked"]' }, { sleep: 400 },
        ],
        // Les demandes de test s'appellent « ZZZ Test … » : des titres fictifs
        // a la place, comme les pseudonymes a la place des noms.
        remplacer: {
            'ZZZ Test revue sans audio (POST)': 'Horizons, n° 214',
            'ZZZ Test revue sans audio': 'Horizons, n° 213',
            'ZZZ Test livre sans audio': 'Le Jardin d’hiver',
            'ZZZ Test creation normale 1790180732088': 'La Maison des dunes',
            'ZZZ Test course creation-d-abord 1790180732088': 'Le Phare de l’aube',
            'ZZZ Magazine Test 1789749853664': 'Horizons, n° 212',
            'ZZZ': 'Éditions du Phare',
        },
        clip: '[role="dialog"]',
        why: 'une revue cochée : tout le reste grisé, elle se facture seule',
    },
    {
        name: 'factures-08.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickSelector: '[role="dialog"] [role="combobox"]' }, { sleep: 600 },
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: 'stef' } },
            { sleep: 1600 },
            { clickSelector: '[data-radix-popper-content-wrapper] button' },
            { sleep: 2200 },
            // Une demande ancienne, sur une facture payee : hors des dix montrees
            // d'emblee, la recherche la retrouve avec le lien vers sa facture.
            { typeIn: { selector: '[placeholder="Rechercher une de ses demandes : titre, auteur, n°…"]', value: 'Collier' } },
            { sleep: 1800 },
            { scrollToText: 'Demandes à facturer *' }, { sleep: 400 },
        ],
        clip: '[role="dialog"]',
        why: 'la recherche retrouve une demande hors liste, avec le lien vers sa facture',
    },
    {
        name: 'factures-06.jpg',
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [{ clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 800 }],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 08-factures.md.
        annotations: [
            { n: 1, label: 'Auditeur *' },
            { n: 2, label: "État de la facture" },
            { n: 3, label: 'Date de création' },
            { n: 4, label: "Date d'émission" },
            { n: 5, label: 'Créer la facture', self: true },
        ],
        why: "état à la création + date d'émission obligatoire si « Payée »",
    },
    {
        name: 'factures-07.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/bills',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une facture' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            // Plus de case « Facture déjà réglée » : choisir « Payée » dans
            // « État de la facture » fait apparaître le règlement (voir
            // SELECTABLE_STATES, BillFormBackendBase). Le menu part sur « Émise ».
            { clickExact: 'Émise' }, { waitFor: '[role="option"]' }, { sleep: 400 },
            { clickExact: 'Payée' }, { sleep: 1000 },
        ],
        clip: '[role="dialog"]',
        why: '« Payée » choisie : les trois champs du règlement apparaissent',
    },
    {
        name: 'factures-09.jpg',
        viewport: { width: 1440, height: 1400 },
        // Le brouillon EN COURS du compte de test : #2791, l'ancien, a été émis
        // le 19/08/2026, et la capture montrait depuis une facture émise sous le
        // paragraphe « Un brouillon ». À repointer quand celui-ci sera émis.
        url: '/admin/bills?bill=2836',
        waitFor: '[role="dialog"]',
        sleep: 2200,
        clip: '[role="dialog"]',
        // Ni « Enregistrer un paiement » ni bloc « Paiements » sur un brouillon.
        annotations: [
            { n: 1, label: 'Émettre la facture', self: true },
            { n: 2, label: 'Ajouter une demande', self: true },
            { n: 3, label: 'Supprimer la facture', self: true },
        ],
        why: 'un BROUILLON : « Ajouter une demande » n\'existe que là',
    },
    {
        name: 'factures-10.jpg',
        viewport: { width: 1440, height: 1400 },
        // #2809 : émise. #2804, l'émise d'avant, a été payée depuis (2026-12) ;
        // elle sert désormais à la capture d'une payée (factures-11).
        url: '/admin/bills?bill=2809',
        waitFor: '[role="dialog"]',
        sleep: 2200,
        clip: '[role="dialog"]',
        annotations: [
            { n: 1, label: 'Imprimer la facture', self: true },
            { n: 2, label: 'Remettre en brouillon', self: true },
            { n: 3, label: 'Marquer comme payée', self: true },
            { n: 4, label: 'Solder la facture', self: true },
        ],
        why: 'une ÉMISE : le compte encaissé, et les trois suites possibles',
    },
    {
        name: 'factures-11.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/bills?bill=2804',
        waitFor: '[role="dialog"]',
        sleep: 2200,
        clip: '[role="dialog"]',
        annotations: [{ n: 1, label: 'Rouvrir la facture', self: true }],
        why: 'une PAYÉE : « Rouvrir la facture » sous ses paiements',
    },
    {
        name: 'factures-12.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/bills?bill=2804',
        waitFor: '[role="dialog"]',
        sleep: 2200,
        steps: [{ clickText: 'Historique de la facture' }, { sleep: 1200 }],
        clip: '[role="dialog"]',
        why: "l'historique déployé, une ligne par écriture",
    },
    {
        name: 'factures-13.jpg',
        // Un BROUILLON : la route refuse de supprimer toute autre facture
        // (« Rouvrez la facture… »), et la confirmation photographiée sur une
        // émise montrait une suppression qui n'aurait pas lieu.
        url: '/admin/bills?bill=2836',
        waitFor: '[role="dialog"]',
        sleep: 2200,
        steps: [{ clickText: 'Supprimer la facture' }, { sleep: 1200 }],
        clip: '[role="alertdialog"], [role="dialog"]',
        why: 'la confirmation de suppression, et ce qu\'elle annonce',
    },
    /**
     * Les captures des LISTES (demandes 01-03, attributions 01).
     *
     * Elles etaient les dernieres encore prises a la main, et cela se voyait :
     * les noms y etaient masques au rectangle noir, la colonne « Auditeur »
     * entiere sous un aplat, et le libelle « Facturation » emporte avec. Une
     * colonne noircie n'apprend rien au lecteur sur ce qu'il verra a l'ecran,
     * la ou un pseudonyme, lui, montre la vraie mise en page. Les voila donc
     * declarees ici : l'anonymiser les traite comme les autres, et le
     * garde-fou refuse la capture s'il reste un nom.
     */
    {
        name: 'demandes-01.jpg',
        // Assez haut pour que la carte entiere tienne dans la fenetre : le
        // cadrage est plafonne par `window.innerHeight` (voir clipFor), et une
        // liste de dix lignes deborde les 900 px par defaut.
        viewport: { width: 1440, height: 1500 },
        url: '/admin/orders',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border',
        why: 'la liste entiere : les cinq filtres, le tri, la colonne Attribution, la pagination',
    },
    {
        name: 'demandes-02.jpg',
        url: '/admin/orders',
        waitFor: 'table tbody tr',
        sleep: 1000,
        // Le bloc recherche + filtres de CardContent, sans le tableau.
        clip: '.space-y-5 > .space-y-4',
        annotations: [{ n: 1, selector: 'input#orders-search' }],
        why: 'la barre de recherche, et les filtres qui la completent',
    },
    {
        name: 'demandes-03.jpg',
        url: '/admin/orders',
        waitFor: 'table tbody tr',
        sleep: 1000,
        clip: '.space-y-5 > .space-y-4',
        // Les numeros reprennent ceux de la liste de 06-demandes.md.
        annotations: [
            // Pastilles a droite : a gauche elles couvriraient les etiquettes,
            // « Livre » en entier ; `rangee` ecarte le cadre de l'etiquette
            // (voir annotate-aide-screenshots.py).
            { n: 1, label: 'Livre', coin: 'hd', rangee: true },
            { n: 2, label: 'Statut de la demande', coin: 'hd', rangee: true },
            { n: 3, label: 'Facturation', coin: 'hd', rangee: true },
            { n: 4, label: 'Type', coin: 'hd', rangee: true },
            { n: 5, label: 'Suivi', coin: 'hd', rangee: true },
        ],
        why: 'les cinq filtres, dans l\'ordre du texte — « Livre » compris',
    },
    {
        // Des livres chez le lecteur depuis plus de 90 jours : la mention
        // « À relancer » sous le statut, que 06-demandes.md decrit.
        name: 'demandes-15.jpg',
        // Toute la carte, filtres compris : on y voit aussi « Suivi : À
        // suivre » selectionne. Assez haut pour qu'elle tienne (voir demandes-01).
        viewport: { width: 1440, height: 1500 },
        url: '/admin/orders?isDuplication=false&statusId=2&retard=true',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border',
        why: 'des demandes à suivre : fond orange clair, et la mention « À relancer » sous le statut',
    },
    // ── Attributions ─────────────────────────────────────────────────────────
    // Toutes prises ici depuis decembre 2026. Les captures 02 a 16 d'origine
    // etaient faites a la main, noms masques au rectangle noir et fleches au
    // feutre, et montraient un formulaire disparu (menu « Statut », carte
    // « Cliquez pour reattribuer »). Numerotees dans l'ordre du texte de
    // 07-attributions.md ; les numeros des reperes reprennent ses paragraphes.
    {
        name: 'attributions-01.jpg',
        viewport: { width: 1440, height: 1500 },
        url: '/admin/assignments',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border',
        annotations: [
            { n: 1, selector: 'table' },
            { n: 2, selector: 'input[placeholder^="Rechercher par livre"]' },
            // Pastilles a droite et `rangee` : meme rangee de filtres
            // etiquetes que demandes-03.
            { n: 3, label: 'Livre', coin: 'hd', rangee: true },
            { n: 4, label: 'Statut', coin: 'hd', rangee: true },
            { n: 5, label: 'Suivi', coin: 'hd', rangee: true },
            { n: 6, label: 'Audio déposé', self: true, coin: 'hd' },
            { n: 7, label: 'Ajouter une attribution', self: true },
        ],
        why: 'tableau, recherche, les quatre filtres et « Ajouter une attribution »',
    },
    {
        // Des livres chez le lecteur depuis plus de 90 jours, depuis la ligne
        // « Chez les lecteurs » du tableau de bord.
        name: 'attributions-02.jpg',
        viewport: { width: 1440, height: 1500 },
        url: '/admin/assignments?statusId=2&retard=true',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border',
        why: 'des attributions à suivre : fond orange clair, et la mention « À relancer » sous le statut',
    },
    {
        name: 'attributions-03.jpg',
        url: '/admin/assignments',
        waitFor: 'table tbody tr',
        steps: [{ clickText: 'Ajouter une attribution' }, { waitFor: '[role="dialog"] form' }, { sleep: 900 }],
        clip: '[role="dialog"]',
        annotations: [
            { n: 1, label: 'Lecteur *', within: '[role="dialog"]' },
            { n: 2, label: 'Demande', within: '[role="dialog"]' },
            { n: 3, label: "Créer l'attribution", self: true, within: '[role="dialog"]' },
        ],
        why: 'le formulaire vide : lecteur, demande, et le bouton toujours visible en bas',
    },
    {
        // Le prenom tape doit retrouver les lignes affichees : voir prenomFictif.
        name: 'attributions-04.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/assignments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une attribution' }, { waitFor: '[role="dialog"] form' }, { sleep: 900 },
            { clickText: 'Sélectionner un lecteur…' }, { waitFor: '[data-radix-popper-content-wrapper] input' },
            { typeIn: { selector: '[data-radix-popper-content-wrapper] input', value: 'Martine' } },
            { waitFor: '[data-radix-popper-content-wrapper] button[data-index="0"]' }, { sleep: 800 },
        ],
        prenomFictif: { reel: 'Martine', fictif: 'Sylvie' },
        // Le modal ET la liste qui en deborde : tous deux sont des role="dialog".
        clip: '[role="dialog"]',
        clipUnion: true,
        annotations: [
            { n: 1, selector: '[data-radix-popper-content-wrapper] input' },
            { n: 2, selector: '[data-radix-popper-content-wrapper] button[data-index="0"]' },
        ],
        why: 'la recherche d’un lecteur : nom, courriel et numéro de chaque personne',
    },
    {
        name: 'attributions-05.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/assignments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une attribution' }, { waitFor: '[role="dialog"] form' }, { sleep: 900 },
            { clickText: 'Sélectionner une demande...' },
            { waitFor: '[data-radix-popper-content-wrapper] button[data-index="0"]' }, { sleep: 800 },
        ],
        clip: '[role="dialog"]',
        clipUnion: true,
        annotations: [
            { n: 1, label: 'Demande', within: '[role="dialog"]' },
            { n: 2, selector: '[data-radix-popper-content-wrapper] button[data-index="0"]' },
        ],
        why: 'les demandes d’enregistrement récentes qui attendent encore leur lecteur',
    },
    {
        // Un lecteur actif, sous son plafond d'attributions : choisi par son
        // numero, il n'ouvre ni l'avertissement « Personne inactive » ni
        // « Nombre maximum d'attributions atteint », qui masqueraient le
        // formulaire. Puis la premiere demande attribuable de la liste.
        name: 'attributions-06.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/assignments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une attribution' }, { waitFor: '[role="dialog"] form' }, { sleep: 900 },
            { clickText: 'Sélectionner un lecteur…' }, { waitFor: '[data-radix-popper-content-wrapper] input' },
            { typeIn: { selector: '[data-radix-popper-content-wrapper] input', value: '2325' } },
            { waitFor: '[data-radix-popper-content-wrapper] button[data-index="0"]' }, { sleep: 600 },
            { clickSelector: '[data-radix-popper-content-wrapper] button[data-index="0"]' }, { sleep: 1500 },
            { clickText: 'Sélectionner une demande...' },
            { waitFor: '[data-radix-popper-content-wrapper] button[data-index="0"]' }, { sleep: 600 },
            { clickSelector: '[data-radix-popper-content-wrapper] button[data-index]' }, { sleep: 1200 },
        ],
        clip: '[role="dialog"]',
        annotations: [
            { n: 1, label: 'Lecteur *', within: '[role="dialog"]' },
            { n: 2, label: 'Demande', within: '[role="dialog"]' },
            { n: 3, label: 'Livre *', within: '[role="dialog"]' },
            { n: 4, label: 'Date de réception', within: '[role="dialog"]' },
        ],
        why: 'lecteur et demande choisis : le livre et la date de réception suivent la demande',
    },
    {
        name: 'demandes-07.jpg',
        url: '/admin/orders',
        waitFor: 'table tbody tr',
        steps: [{ clickText: 'Ajouter une demande' }, { waitFor: '[role="dialog"]' }, { sleep: 800 }],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 06-demandes.md.
        annotations: [
            { n: 1, selector: '[role="dialog"] .flex-1.min-w-0 button[role="combobox"]' },
            { n: 2, label: 'Nouveau livre', self: true },
            { n: 3, label: 'Ajouter un ouvrage', self: true },
        ],
        why: 'le coût conseillé par CD',
    },
    {
        // Longtemps une capture faite à la main, restée sur l'ancien défaut
        // « Duplication ». Une ligne neuve naît désormais « Enregistrement ».
        name: 'demandes-08.jpg',
        url: '/admin/orders',
        waitFor: 'table tbody tr',
        steps: [{ clickText: 'Ajouter une demande' }, { waitFor: '[role="dialog"]' }, { sleep: 800 }],
        clip: '[role="dialog"] .rounded-lg.border.space-y-3',
        // Les numeros reprennent ceux du paragraphe de 06-demandes.md.
        // Par selecteur et non par libelle : « Duplication » figure aussi dans le
        // tableau derriere le modal, que la recherche par texte trouve d'abord.
        annotations: [
            { n: 1, selector: '[role="dialog"] .rounded-lg.border.space-y-3 > .grid.grid-cols-2 > button:nth-child(1)', self: true },
            { n: 2, selector: '[role="dialog"] .rounded-lg.border.space-y-3 > .grid.grid-cols-2 > button:nth-child(2)', self: true },
        ],
        why: 'le type de la ligne, Enregistrement par défaut',
    },
    {
        // Longtemps prises a la main, sur de vrais auditeurs masques au rectangle
        // noir, et restees sur l'ancien menu « Statut ». Une demande de test « en
        // attente d'envoi a l'auditeur » : l'etat ou la date de cloture se renseigne.
        name: 'demandes-11.jpg',
        url: '/admin/orders?order=25540',
        waitFor: '[role="dialog"] form',
        sleep: 2200,
        clip: '[role="dialog"]',
        why: 'le haut du modal : auditeur, réception, livre, type',
    },
    {
        name: 'demandes-12.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/orders?order=25540',
        waitFor: '[role="dialog"] form',
        sleep: 2200,
        steps: [{ scrollToText: 'Statut' }, { sleep: 500 }],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 06-demandes.md.
        annotations: [
            { n: 1, label: 'Attribution', within: '[role="dialog"]' },
            { n: 2, label: "Date de clôture (envoi à l'auditeur)", within: '[role="dialog"]' },
            // Le statut n'a plus d'infobulle (la ligne dessous le dit) : seul
            // champ en lecture seule du formulaire de demande.
            { n: 3, selector: '[role="dialog"] div[aria-readonly="true"]' },
            // « Facture associée » et « État de facturation » sont devenus un
            // seul champ « Facturation » (décisions D, 96190fd).
            { n: 4, label: 'Facturation', within: '[role="dialog"]' },
        ],
        why: "l'attribution, la date de clôture et le statut qui s'en déduit",
    },
    {
        name: 'demandes-14.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/orders',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une demande' }, { waitFor: '[role="dialog"]' }, { sleep: 800 },
            { clickExact: 'Enregistrement' }, { sleep: 500 },
            // La case s'affiche sous les boutons Enregistrement / Duplication ; une fois
            // cochee, les quatre champs et le total calcule apparaissent.
            { clickText: 'Tarifer à la page' }, { sleep: 500 },
            { typeIn: { selector: '[role="dialog"] input[placeholder="ex. 42"]', value: '42' } },
            { typeIn: { selector: '[role="dialog"] input[placeholder="3.00"]', value: '3' } },
            { sleep: 600 },
        ],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 06-demandes.md.
        annotations: [
            { n: 1, selector: '[role="dialog"] button[role="checkbox"]' },
            // Par leur placeholder : les libelles des champs ne sont pas dans un <label for>.
            { n: 2, selector: '[role="dialog"] input[placeholder="ex. 42"]', coin: 'hd' },
            { n: 3, selector: '[role="dialog"] input[placeholder="42"]', coin: 'hd' },
            { n: 4, selector: '[role="dialog"] input[placeholder="3.00"]', coin: 'hd' },
            { n: 5, selector: '[role="dialog"] input[placeholder="gratuit"]', coin: 'hd' },
        ],
        why: 'la case « Tarifer à la page (pour les revues) », ses quatre champs et le coût calculé',
    },
    {
        name: 'attributions-07.jpg',
        url: '/admin/assignments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter une attribution' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { scrollToText: "Date d'envoi au lecteur" }, { sleep: 400 },
        ],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 07-attributions.md.
        annotations: [
            { n: 1, label: 'Date de réception' },
            { n: 2, label: "Date d'envoi au lecteur" },
            { n: 3, label: 'Date de retour aux ECA' },
        ],
        why: 'les trois dates, dans leur ordre',
    },
    // 08 et 09 : une attribution « En cours » deja reattribuee une fois, pour
    // que « Lecteurs precedents » ait quelque chose a montrer.
    {
        name: 'attributions-08.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/assignments?assignment=16535',
        waitFor: '[role="dialog"] form',
        sleep: 2200,
        clip: '[role="dialog"]',
        annotations: [{ n: 1, label: 'Changer de lecteur', self: true, within: '[role="dialog"]' }],
        why: 'le haut du modal de modification : le lecteur en place et « Changer de lecteur »',
    },
    {
        name: 'attributions-09.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/assignments?assignment=16535',
        waitFor: '[role="dialog"] form',
        sleep: 2200,
        steps: [{ clickText: 'Changer de lecteur' }, { sleep: 800 }],
        clip: '[role="dialog"]',
        annotations: [
            { n: 1, label: 'Sélectionner un nouveau lecteur…', self: true, within: '[role="dialog"]' },
            { n: 2, label: 'Réattribuer', self: true, within: '[role="dialog"]' },
            { n: 3, selector: '[role="dialog"] input[placeholder="Raison de la réattribution (optionnel)"]' },
            // Un h5, que la recherche par libelle ne parcourt pas.
            { n: 4, selector: '[role="dialog"] h5' },
        ],
        why: 'le cadre « Réattribuer à un autre lecteur », et les lecteurs précédents',
    },
    {
        // Une attribution « Terminé » : la seule qui porte « Rouvrir
        // l'attribution » et l'impression de l'etiquette d'adresse.
        name: 'attributions-10.jpg',
        viewport: { width: 1440, height: 1100 },
        url: '/admin/assignments?assignment=16438',
        waitFor: '[role="dialog"] form',
        sleep: 2200,
        steps: [{ scrollToText: 'Notes' }, { sleep: 500 }],
        clip: '[role="dialog"]',
        annotations: [
            { n: 1, label: "Rouvrir l'attribution", self: true, within: '[role="dialog"]' },
            { n: 2, label: "Imprimer l'étiquette d'adresse", self: true, within: '[role="dialog"]' },
            { n: 3, label: "Mettre à jour l'attribution", self: true, within: '[role="dialog"]' },
            { n: 4, label: "Supprimer l'attribution", self: true, within: '[role="dialog"]' },
        ],
        why: 'le bas du modal d’une attribution terminée : rouvrir, étiquette, enregistrer, supprimer',
    },
    {
        name: 'paiements-04.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickExact: 'Cotisation' }, { waitFor: '[role="option"]' }, { sleep: 500 },
            { clickExact: 'Enregistrement' }, { sleep: 900 },
            { clickText: 'Rechercher un auditeur' }, { sleep: 700 },
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: '2605' } },
            { sleep: 1800 },
            { clickSelector: '[data-radix-popper-content-wrapper] button' }, { sleep: 2200 },
        ],
        clip: '[role="dialog"]',
        why: "l'auditeur choisi fait apparaitre « Factures associees »",
    },
    {
        name: 'paiements-05.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickExact: 'Cotisation' }, { waitFor: '[role="option"]' }, { sleep: 500 },
            { clickExact: 'Enregistrement' }, { sleep: 900 },
            { clickText: 'Rechercher un auditeur' }, { sleep: 700 },
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: '2605' } },
            { sleep: 1800 },
            { clickSelector: '[data-radix-popper-content-wrapper] button' }, { sleep: 2200 },
            { clickText: 'Rechercher une facture' }, { sleep: 1200 },
        ],
        clip: '[role="dialog"]',
        why: 'les 10 dernieres factures de cet auditeur, avec la recherche',
    },
    {
        name: 'paiements-06.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickExact: 'Cotisation' }, { waitFor: '[role="option"]' }, { sleep: 500 },
            { clickExact: 'Enregistrement' }, { sleep: 900 },
            { clickText: 'Rechercher un auditeur' }, { sleep: 700 },
            { typeIn: { selector: '[placeholder="Nom, email, ou numéro de personne..."]', value: '2605' } },
            { sleep: 1800 },
            { clickSelector: '[data-radix-popper-content-wrapper] button' }, { sleep: 2200 },
            { clickText: 'Rechercher une facture' }, { sleep: 1200 },
            { clickSelector: '[role="option"], [data-radix-popper-content-wrapper] button' },
            { sleep: 1400 },
        ],
        clip: '[role="dialog"]',
        why: 'la facture une fois rattachee au paiement en cours',
    },
    {
        name: 'paiements-07.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickExact: 'Cotisation' }, { waitFor: '[role="option"]' }, { sleep: 400 },
            { clickExact: 'Don' }, { sleep: 900 },
        ],
        clip: '[role="dialog"]',
        why: 'le champ client selon le type (Donateur / Personne)',
    },
    {
        name: 'paiements-00.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        // Sans recherche : le compte de test n'a aucun paiement, et « stef »
        // donnait « Aucun paiement trouvé ». La liste entière, notes réécrites.
        notesFictives: true,
        clip: '.rounded-lg.border',
        // Les numeros reprennent ceux du paragraphe d'ouverture de 09-paiements.md.
        annotations: [
            { n: 1, selector: 'table' },
            { n: 2, label: 'Ajouter un paiement', self: true },
            { n: 3, selector: 'input[placeholder*="paiement"]' },
            { n: 4, label: 'Filtres', self: true },
        ],
        why: 'la page : tableau, ajout, recherche, filtres',
    },
    {
        name: 'paiements-01.jpg',
        // Assez haut pour que la carte tienne entiere : sinon « Exporter (CSV) »
        // passe sous la barre de navigation fixe.
        viewport: { width: 1440, height: 1600 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        // Le panneau de filtres part replie : sans ce clic, « Periode sur »
        // n'existe pas dans le DOM et son repere se poserait dans le vide.
        steps: [
            { clickExact: 'Filtres' }, { sleep: 600 },
        ],
        notesFictives: true,
        clip: '.rounded-lg.border',
        annotations: [
            { n: 1, label: 'Exporter (CSV)', self: true },
            { n: 2, label: 'Filtres', self: true },
            { n: 3, label: 'Période sur' },
        ],
        why: 'la recherche élargie, le panneau des filtres déplié et l\'export CSV',
    },
    {
        name: 'paiements-02.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickExact: 'Cotisation' }, { waitFor: '[role="option"]' }, { sleep: 600 },
        ],
        clip: '[role="listbox"], [data-radix-popper-content-wrapper]',
        why: 'les quatre types de paiement, dans leur menu',
    },
    {
        name: 'paiements-03.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [{ clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 1200 }],
        clip: '[role="dialog"]',
        annotations: [
            { n: 1, label: 'Type *' },
            { n: 2, label: 'Auditeur *' },
            { n: 3, label: 'Année de cotisation' },
            { n: 4, label: 'Montant *' },
            { n: 5, label: 'Créer le paiement', self: true },
        ],
        why: 'une COTISATION : le champ « Année de cotisation » lui est propre',
    },
    {
        name: 'paiements-08.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments',
        waitFor: 'table tbody tr',
        steps: [
            { clickText: 'Ajouter un paiement' }, { waitFor: '[role="dialog"]' }, { sleep: 900 },
            { clickExact: 'Détails comptables' }, { sleep: 900 },
        ],
        clip: '[role="dialog"]',
        why: 'les détails comptables, repliés par défaut',
    },
    {
        name: 'paiements-09.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments?payment=8996',
        waitFor: '[role="dialog"]',
        sleep: 2400,
        clip: '[role="dialog"]',
        why: 'un ENREGISTREMENT rattaché à une facture, tel qu\'on le rouvre',
    },
    {
        name: 'paiements-10.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments?payment=8985',
        waitFor: '[role="dialog"]',
        sleep: 2400,
        clip: '[role="dialog"]',
        // Sa note (ses observations, en post-it en tête) est une ligne de la
        // reprise, avec une référence bancaire : une note vraisemblable à la place.
        remplacer: { 'Saisie Gestcont Autre AUXILIAIRES  CE  1434435  28/04/2026': 'Chèque remis à la permanence du mardi' },
        annotations: [
            { n: 1, label: 'Supprimer le paiement', self: true },
            { n: 2, label: 'Enregistrer les modifications', self: true },
        ],
        why: 'les deux gestes propres à la modification',
    },
    {
        name: 'paiements-11.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/payments?payment=8985',
        waitFor: '[role="dialog"]',
        sleep: 2400,
        steps: [{ clickText: 'Supprimer le paiement' }, { sleep: 1400 }],
        clip: '[role="alertdialog"], [role="dialog"]',
        why: 'la confirmation de suppression d\'un paiement',
    },
    {
        name: 'liste-de-livres-01.jpg',
        url: '/admin/listes-de-livres',
        waitFor: 'table tbody tr, .rounded-lg.border',
        clip: '.rounded-lg.border',
        annotations: [
            { n: 1, selector: 'input[placeholder^="Rechercher une liste"]', self: true },
            { n: 2, label: 'Ajouter une liste de livres', self: true },
            { n: 3, selector: 'table tbody tr:first-child', self: true },
        ],
        why: "l'adresse /admin/listes-de-livres",
    },
    // Les pages d'ajout et de modification partagent un meme editeur
    // (components/liste-de-livres-form.tsx). Fenetre haute : la barre
    // d'enregistrement est collante, et dans une fenetre de 900px elle se
    // poserait par-dessus la carte photographiee.
    {
        name: 'liste-de-livres-02.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [{ sleep: 1200 }],
        clip: 'form > .grid',
        annotations: [
            { n: 1, selector: '#title', self: true },
            { n: 2, selector: '#description', self: true },
            { n: 3, label: "Démarrer l'enregistrement", self: true },
            { n: 4, selector: 'label[for="active"]', self: true },
            { n: 5, label: 'Importer un fichier', self: true, coin: 'hd' },
        ],
        why: 'informations, présentation audio et publication',
    },
    // Un fichier deja pret, importe au lieu d'etre enregistre au micro. Le WAV
    // est fabrique par le script (wavMuet) : seul compte l'etat « Fichier
    // importé » qu'il fait apparaitre.
    {
        name: 'liste-de-livres-11.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [
            { sleep: 1200 },
            { importAudio: 'form input[type="file"][accept="audio/*"]' },
            { waitFor: 'form audio' }, { sleep: 1200 },
        ],
        clip: 'form > .grid > div:last-child',
        densite: 2,
        annotations: [
            { n: 1, selector: 'form .grid > div:last-child audio', self: true },
            { n: 2, label: 'Remplacer le fichier', self: true },
            { n: 3, label: 'Ajouter une prise au micro', self: true, coin: 'hd' },
        ],
        why: 'un fichier audio importé, prêt à partir avec la liste',
    },
    // L'enregistreur, prise par prise. Chrome est lance avec un micro factice
    // (--use-fake-device-for-media-stream) : sans lui, getUserMedia echoue en
    // mode sans tete et seul le message d'erreur se laisse photographier. Les
    // durees attendues sont celles que le compteur et les prises affichent.
    // Cadrees sur la colonne de droite seulement : la grille entiere fait
    // 1384 px, que le PDF ramene a 499 pt, et l'enregistreur n'y occupait plus
    // qu'un tiers de la largeur — son texte devenait illisible a l'impression.
    // La capture 02 montre deja ou se trouve cette colonne dans la page.
    {
        name: 'liste-de-livres-03.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [{ sleep: 1200 }],
        clip: 'form > .grid > div:last-child',
        densite: 2,
        annotations: [{ label: "Démarrer l'enregistrement", self: true, fleche: true }],
        why: "le bouton « Démarrer l'enregistrement »",
    },
    {
        name: 'liste-de-livres-04.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [{ sleep: 1200 }, { clickText: "Démarrer l'enregistrement" }, { sleep: 3400 }],
        clip: 'form > .grid > div:last-child',
        densite: 2,
        annotations: [{ label: "Arrêter l'enregistrement", self: true, fleche: true }],
        why: "l'enregistrement en cours et « Arrêter l'enregistrement »",
    },
    {
        name: 'liste-de-livres-05.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [
            { sleep: 1200 },
            { clickText: "Démarrer l'enregistrement" }, { sleep: 5200 },
            { clickText: "Arrêter l'enregistrement" }, { waitFor: 'form ol li audio' }, { sleep: 800 },
        ],
        clip: 'form > .grid > div:last-child',
        densite: 2,
        why: 'une première prise enregistrée',
    },
    {
        name: 'liste-de-livres-06.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [
            { sleep: 1200 },
            { clickText: "Démarrer l'enregistrement" }, { sleep: 5200 },
            { clickText: "Arrêter l'enregistrement" }, { waitFor: 'form ol li audio' }, { sleep: 800 },
            { clickText: "Continuer l'enregistrement" }, { sleep: 2200 },
            { clickText: "Arrêter l'enregistrement" }, { waitFor: 'form ol li:nth-child(2) audio' }, { sleep: 800 },
        ],
        clip: 'form > .grid > div:last-child',
        densite: 2,
        annotations: [{ label: "Continuer l'enregistrement", self: true }],
        why: 'une seconde prise, ajoutée par « Continuer l’enregistrement »',
    },
    {
        name: 'liste-de-livres-07.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#title',
        steps: [
            { sleep: 1200 },
            { clickText: "Démarrer l'enregistrement" }, { sleep: 5200 },
            { clickText: "Arrêter l'enregistrement" }, { waitFor: 'form ol li audio' }, { sleep: 800 },
            { clickText: "Continuer l'enregistrement" }, { sleep: 2200 },
            { clickText: "Arrêter l'enregistrement" }, { waitFor: 'form ol li:nth-child(2) audio' }, { sleep: 800 },
        ],
        clip: 'form > .grid > div:last-child',
        densite: 2,
        annotations: [
            { n: 1, label: "Continuer l'enregistrement", self: true, coin: 'hd' },
            { n: 2, selector: 'form ol li:nth-child(1) audio', self: true },
            { n: 2, selector: 'form ol li:nth-child(2) audio', self: true },
            { n: 3, selector: 'form ol li:nth-child(1) button[aria-label^="Supprimer"]', self: true, coin: 'hd' },
            { n: 4, label: "Confirmer l'enregistrement", self: true },
            { n: 5, label: 'Jeter tout', self: true },
        ],
        why: 'les cinq gestes de l’enregistreur',
    },
    {
        name: 'liste-de-livres-08.jpg',
        // Assez haut pour que la barre d'enregistrement collante passe sous la
        // carte au lieu de recouvrir ses dernières lignes.
        viewport: { width: 1440, height: 2400 },
        // #18 a été supprimée de la base de dev ; #19 (« juin 2026 », onze livres)
        // tient dans la fenêtre. La première ligne du tableau est désormais le
        // bandeau d'un genre : les repères 4 et 5 visent la première ligne de LIVRE.
        url: '/admin/listes-de-livres/19',
        waitFor: 'form table tbody tr',
        // L'aperçu PDF s'ouvre d'office sur grand écran : fermé, le tableau
        // reprend toute la largeur. La carte n'est plus enfant direct du
        // formulaire depuis le volet : on la reconnaît à son tableau.
        steps: [{ clickSelector: 'button[aria-label="Fermer l\'aperçu PDF"]' }, { sleep: 1500 }],
        clip: 'form .rounded-lg.border:has(table)',
        annotations: [
            { n: 8, label: 'Réorganiser', self: true, coin: 'hd' },
            { n: 1, label: 'Voir', self: true, coin: 'hd' },
            { n: 2, label: 'Rechercher un livre', self: true },
            { n: 3, label: 'Créer une fiche', self: true },
            { n: 4, selector: 'form table tbody button[role="checkbox"][aria-label^="Sélectionner « "]', self: true },
            { n: 5, selector: 'form table tbody button[aria-label^="Retirer « "]', self: true },
            // La base de dev porte une note sur « Crimes de sang tome 1 », premier
            // livre de la liste : le 7 la montre, le 6 vise le livre suivant.
            { n: 6, selector: 'form table tbody button[aria-label^="Ajouter une note pour"]', self: true, coin: 'd' },
            { n: 7, selector: 'form table tbody button[aria-label^="Modifier la note pour"]', self: true, coin: 'd' },
        ],
        why: 'les trois façons d’ajouter un livre, la sélection, le retrait et les notes',
    },
    {
        name: 'liste-de-livres-09.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/18',
        waitFor: 'form table tbody tr',
        steps: [{ sleep: 1200 }],
        clip: 'form > .sticky',
        annotations: [{ n: 1, label: 'Enregistrer', self: true }],
        why: "la barre d'enregistrement, commune aux deux pages",
    },
    {
        name: 'liste-de-livres-10.jpg',
        viewport: { width: 1440, height: 1600 },
        url: '/admin/listes-de-livres/new',
        waitFor: '#since-hero',
        steps: [
            // Une date bien avant la coupure par défaut, pour faire apparaître
            // le lien « Revenir à cette date ».
            { typeIn: { selector: '#since-hero', value: '2020-01-01' } },
            { sleep: 1800 },
        ],
        clip: 'form > .rounded-lg.border:not(.sticky)',
        annotations: [
            { n: 1, selector: '#since-hero', self: true },
            { n: 2, label: 'Voir', self: true },
        ],
        why: 'la liste vide et le contrôle des nouveautés',
    },
    // ── Sections ajoutees apres la reprise du guide ─────────────────────────
    {
        name: 'catalogue-01.jpg',
        // Le tableau depasse les 900px par defaut : sans fenetre plus haute,
        // le clip sur la carte entiere en tronque le haut (titre et bouton
        // « Ajouter un livre » coupes en deux).
        viewport: { width: 1440, height: 1400 },
        url: '/admin/books',
        waitFor: 'table tbody tr',
        clip: '.rounded-lg.border',
        why: 'la page telle qu’elle se présente : recherche, filtres et tableau',
    },
    {
        name: 'catalogue-04.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/books',
        waitFor: 'table tbody tr',
        clip: '.rounded-lg.border',
        annotations: [{ n: 1, label: 'Ajouter un livre', self: true }],
        why: 'le bouton « Ajouter un livre », en haut à droite',
    },
    {
        name: 'catalogue-06.jpg',
        viewport: { width: 1440, height: 1400 },
        url: '/admin/books',
        waitFor: 'table tbody tr',
        clip: '.rounded-lg.border',
        // Le bouton n'a pas de texte propre — son libelle accessible embarque
        // le titre du livre et change donc d'une ligne a l'autre — d'ou un
        // selecteur plutot qu'un libelle.
        annotations: [{ n: 1, selector: 'table tbody tr:first-child td:nth-child(5) button', self: true }],
        why: 'le bouton de l’éditeur audio, dans la colonne Audio',
    },
    // ── Éditeur audio (03b-editeur-audio.md) ────────────────────────────────────
    // 01 a 04 s'appelaient catalogue-19 a 22, du temps ou l'editeur etait une
    // partie du Catalogue. Prises a la main a l'origine, fleches dessinees
    // comprises, elles avaient perdu le fil : ni « Remplacer » ni la zone
    // d'envoi au-dessus de la liste. Meme livre que les originales. Une fenetre
    // plus basse pour 02 a 04 : le modal (88dvh) n'y montre que le haut, ce que
    // ces trois paragraphes commentent.
    ...[
        {
            name: 'editeur-audio-01.jpg',
            viewport: { width: 1440, height: 1100 },
            why: 'l’éditeur audio tel qu’il s’ouvre',
        },
        {
            // La confirmation, jamais validee : la capture s'arrete avant
            // « Deplacer dans la corbeille », rien ne bouge dans le stockage.
            name: 'editeur-audio-05.jpg',
            viewport: { width: 1440, height: 900 },
            steps: [
                { clickSelector: 'table tbody tr:first-child td:nth-child(5) button' },
                { waitFor: '[role="dialog"] button[aria-label^="Écouter "]' },
                { sleep: 800 },
                { clickSelector: '[role="dialog"] button[aria-label^="Supprimer "]' },
                { waitFor: '#confirm-order' }, { sleep: 600 },
            ],
            clip: '[role="dialog"]:has(#confirm-order)',
            // Etroite : voir `densite` dans main().
            densite: 2,
            why: 'la confirmation d’une suppression : réversible pendant 14 jours',
        },
        {
            name: 'editeur-audio-02.jpg',
            viewport: { width: 1440, height: 640 },
            annotations: [
                { n: 1, label: 'Tout télécharger (ZIP)', self: true },
                { n: 2, label: 'Tout supprimer', self: true },
            ],
            why: '« Tout télécharger (ZIP) » et « Tout supprimer »',
        },
        {
            name: 'editeur-audio-03.jpg',
            viewport: { width: 1440, height: 640 },
            annotations: [
                { n: 1, label: 'Ajouter des fichiers', self: true },
                { n: 2, label: 'Ajouter un dossier', self: true },
            ],
            why: 'le cadre d’envoi, au-dessus de la liste des pistes',
        },
        {
            name: 'editeur-audio-04.jpg',
            viewport: { width: 1440, height: 640 },
            // Les libelles accessibles embarquent le nom de la piste : selecteurs.
            annotations: [
                { n: 1, selector: '[role="dialog"] a[aria-label^="Télécharger "]', self: true, coin: 'hd' },
                { n: 2, selector: '[role="dialog"] button[aria-label^="Remplacer "]', self: true, coin: 'hd' },
                { n: 3, selector: '[role="dialog"] button[aria-label^="Renommer "]', self: true, coin: 'hd' },
                { n: 4, selector: '[role="dialog"] button[aria-label^="Supprimer "]', self: true, coin: 'hd' },
            ],
            why: 'les boutons d’une piste : télécharger, remplacer, renommer, supprimer',
        },
    ].map((spec) => ({
        url: '/admin/books?search=Mondo%20et%20autres%20histoires',
        waitFor: 'table tbody tr',
        steps: [
            { clickSelector: 'table tbody tr:first-child td:nth-child(5) button' },
            { waitFor: '[role="dialog"] button[aria-label^="Écouter "]' },
            { sleep: 800 },
        ],
        clip: '[role="dialog"]',
        // L'anonymiseur prend « 17780 Mondo… » pour un code postal et sa
        // ville ; le chemin du dossier n'est pas une donnee personnelle.
        remplacer: { 'dirt/2026/57000 EXEMPLEVILLE/': 'dirt/2026/17780 Mondo et autres histoires/' },
        ...spec,
    })),
    {
        // Un livre dont la corbeille tient des pistes que rien dans le dossier
        // ne recouvre (d'autres noms) : sur la plupart des autres, une nouvelle
        // version porte le meme nom et chaque ligne se couvre de l'avertissement
        // « Une piste du dossier porte aujourd'hui ce nom ».
        name: 'editeur-audio-06.jpg',
        viewport: { width: 1440, height: 900 },
        url: '/admin/books?search=Le%20diable%20est%20un%20menteur',
        waitFor: 'table tbody tr',
        steps: [
            { clickSelector: 'table tbody tr:first-child td:nth-child(5) button' },
            { waitFor: '[role="dialog"] button[aria-label^="Écouter "]' },
            { sleep: 800 },
            { clickText: 'Corbeille (' }, { sleep: 1200 },
        ],
        clip: '[role="dialog"]',
        // La base de developpement est une copie arretee : la purge de nuit n'y
        // passe pas, et toutes ses lignes disent « purge automatique
        // imminente », date depassee. On montre ce qu'affiche la production
        // pour une piste supprimee le 06/10 a 15:11 : sa date de purge, quatorze
        // jours plus tard. Le nombre de jours est celui d'un 11/10.
        remplacer: {
            'purge automatique imminente': 'purge automatique dans 9 jours (20/10/2026 15:11)',
            // Comme pour Mondo : le chemin du dossier n'est pas une donnee personnelle.
            'dirt/2026/57000 EXEMPLEVILLE/': 'dirt/2026/17776 Le diable est un menteur/',
        },
        annotations: [
            { n: 1, label: 'Corbeille (16)', self: true, within: '[role="dialog"]' },
            { n: 2, selector: '[role="dialog"] .rounded-md.border.bg-field button', self: true },
        ],
        why: 'l’onglet Corbeille de l’éditeur : qui a supprimé, quand, la date de la purge, « Restaurer »',
    },
    {
        name: 'page-principale-05.jpg',
        url: '/admin',
        waitFor: 'nav',
        clip: 'nav',
        annotations: [
            // Sans fleche depuis l'arrivee du bouton « Rechercher » : elle part
            // toujours de la gauche, et le recouvrait.
            { n: 1, label: 'Aide', self: true },
        ],
        why: 'le lien « Aide », qui ouvre le mode d\'emploi de la page en cours dans un nouvel onglet',
    },
    {
        // Etait prise a la main, et avait deja perdu le fil : ni la corbeille
        // audio ni les disponibilites n'y figuraient. La fenetre entiere, comme
        // l'originale — c'est la page d'arrivee qu'elle montre, pas une carte.
        name: 'page-principale-01.jpg',
        url: '/admin',
        waitFor: 'section[aria-labelledby="dashboard-gestion"]',
        sleep: 800,
        why: 'le tableau de bord tel qu\'on y arrive, les cartes par theme',
    },
    // 02 a 04 etaient prises a la main, fleches dessinees comprises, et
    // montraient encore « Administration » sans « Rechercher » ni « Aide ».
    // Cadrees sur la barre comme la 05, un repere chacune.
    {
        name: 'page-principale-02.jpg',
        url: '/admin',
        waitFor: 'nav',
        clip: 'nav',
        // Le theme est force en clair avant la photo : le bouton propose donc
        // le sombre.
        annotations: [{ n: 1, selector: 'nav button[aria-label="Activer le thème sombre"]', self: true }],
        why: 'le bouton soleil / lune qui bascule entre mode clair et mode sombre',
    },
    {
        // « Site principal » n'est plus un bouton bleu de la barre : il a
        // rejoint le menu « Pages », sous « Voir le site ». Le menu s'ouvre au
        // survol ; on le photographie ouvert, la barre au-dessus.
        name: 'page-principale-03.jpg',
        url: '/admin',
        waitFor: 'nav',
        steps: [{ hoverNav: 'Pages' }, { sleep: 500 }],
        clip: 'nav, nav .group:hover > div',
        clipUnion: true,
        // Le lien entier (icone, nom, « Ce que voient les visiteurs »), pastille
        // a droite : en haut a gauche, elle masquait le titre « Voir le site ».
        annotations: [{ n: 1, selector: 'nav .group:hover a[href="/"]', coin: 'd' }],
        why: 'le lien « Site principal », sous « Voir le site » dans le menu Pages',
    },
    {
        name: 'page-principale-04.jpg',
        url: '/admin',
        waitFor: 'nav',
        clip: 'nav',
        annotations: [{ n: 1, label: 'Mon compte', self: true }],
        why: 'le bouton « Mon compte », vers ses propres parametres',
    },
    {
        name: 'page-principale-08.jpg',
        url: '/admin',
        waitFor: 'nav',
        clip: 'nav',
        annotations: [{ n: 1, label: 'Déconnexion', self: true }],
        why: 'le bouton « Déconnexion », a cote de « Mon compte »',
    },
    {
        name: 'page-principale-06.jpg',
        // Assez haut pour que toute la rangee tienne sous la barre fixe : le
        // cadrage est plafonne par la fenetre (voir clipFor).
        viewport: { width: 1440, height: 1800 },
        url: '/admin',
        waitFor: 'section[aria-labelledby="dashboard-gestion"]',
        sleep: 800,
        // Le bandeau est replie par defaut : on le deplie pour la photo. Les
        // lignes vivaient sous les cartes de la rangee « Gestion ».
        steps: [{ clickSelector: 'details > summary' }, { sleep: 600 }],
        clip: 'details',
        why: 'le bandeau « À traiter » déplié : ce qui attend, liste par liste',
    },
    {
        // Un titre plutot qu'un nom : la capture n'a ainsi aucune personne a
        // anonymiser, et montre qu'on trouve « L'Étranger » sans l'accent.
        name: 'page-principale-07.jpg',
        url: '/admin',
        waitFor: 'nav',
        steps: [
            { clickText: 'Rechercher' },
            { waitFor: '[cmdk-input]' },
            { typeIn: { selector: '[cmdk-input]', value: 'etranger' } },
            { sleep: 1800 },
        ],
        clip: '[role="dialog"]',
        why: 'la recherche rapide : un mot, et les pages, livres et fiches qui y repondent',
    },
    {
        name: 'doublons-01.jpg',
        url: '/admin/review',
        waitFor: '.rounded-lg.border',
        sleep: 1200,
        clip: '.rounded-lg.border',
        why: 'la file des doublons, deux fiches cote a cote',
    },
    {
        name: 'audio-orphelin-01.jpg',
        url: '/admin/audio-orphelins',
        waitFor: '.rounded-lg.border',
        sleep: 1200,
        clip: '.rounded-lg.border',
        why: 'les trois onglets et la file a traiter',
    },
    {
        name: 'corbeille-audio-01.jpg',
        // Assez haut pour tout l'onglet : plus court, la capture défile et la
        // barre de navigation fixe recouvre l'en-tête de la carte.
        viewport: { width: 1440, height: 1600 },
        url: '/admin/audio-corbeille',
        waitFor: '.rounded-lg.border',
        sleep: 1200,
        // Le contenu tient dans plusieurs cartes (en-tete + une par livre), pas
        // une seule bordee : on cadre donc sur l'enveloppe posee par
        // app/admin/layout.tsx plutot que sur '.rounded-lg.border', qui ne
        // choisirait qu'une seule carte au hasard.
        clip: '.relative',
        why: 'les trois onglets, la recherche, et un groupe replie sur son resume',
    },
    {
        name: 'corbeille-audio-02.jpg',
        viewport: { width: 1440, height: 1100 },
        url: '/admin/audio-corbeille',
        waitFor: '.rounded-lg.border',
        steps: [{ clickText: 'Voir les fichiers' }, { sleep: 900 }],
        clip: '.relative',
        annotations: [
            { n: 1, label: 'Restaurer tout', self: true },
            // Le libelle bascule sur « Reduire » une fois deplie — c'est ce
            // texte-la qui est visible sur la capture.
            { n: 2, label: 'Réduire', self: true },
            { n: 3, label: 'Restaurer', self: true },
        ],
        why: 'le groupe deplie : fichier par fichier, chacun avec son propre bouton Restaurer',
    },
    {
        name: 'corbeille-audio-03.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/audio-corbeille',
        waitFor: '.rounded-lg.border',
        steps: [{ clickText: 'Restaurées' }, { sleep: 900 }],
        clip: '.relative',
        why: 'l\'onglet Restaurees : qui a remis le fichier en place, et quand',
    },
    {
        name: 'statistiques-01.jpg',
        url: '/admin/stats',
        waitFor: 'h1',
        sleep: 4000,
        annotations: [
            { n: 1, label: '4 semaines', self: true },
            // L'onglet porte son total colle a son nom : « Production1 ».
            { n: 2, label: 'Livres ajoutés' },
        ],
        why: "la periode, les trois familles, et les cartes de Production",
    },
    {
        name: 'statistiques-02.jpg',
        url: '/admin/stats',
        waitFor: 'h1',
        sleep: 4000,
        steps: [{ clickText: 'Facturation' }, { sleep: 1800 }],
        why: 'la famille Facturation, et ce que chaque carte y compte',
    },
    {
        name: 'statistiques-03.jpg',
        viewport: { width: 1440, height: 1100 },
        url: '/admin/stats',
        waitFor: 'h1',
        sleep: 4000,
        steps: [{ scrollToText: 'Activité des permanents' }, { sleep: 1200 }],
        annotations: [{ n: 1, label: 'Modifications tracées', self: true }],
        why: 'la grille : une ligne par permanent, une colonne par jour',
    },
    {
        name: 'statistiques-04.jpg',
        viewport: { width: 1440, height: 1100 },
        url: '/admin/stats',
        waitFor: 'h1',
        sleep: 4000,
        steps: [{ scrollToText: 'Membres' }, { sleep: 1200 }],
        why: "la carte Membres et son filtre Tous / Lecteurs / Auditeurs / Autres",
    },
    {
        name: 'statistiques-05.jpg',
        viewport: { width: 1440, height: 1300 },
        url: '/admin/stats',
        waitFor: 'h1',
        sleep: 4500,
        steps: [
            { scrollToText: 'Journal des modifications' }, { sleep: 2000 },
        ],
        why: 'le journal, ses filtres, et la ligne de retenue en tete',
    },
    {
        name: 'pages-publiques-01.jpg',
        url: '/admin/news',
        waitFor: '.rounded-lg.border',
        sleep: 1200,
        clip: '.rounded-lg.border',
        why: 'la liste des dernieres infos',
    },
    {
        name: 'mon-compte-01.jpg',
        url: '/admin/profile',
        waitFor: 'h1',
        sleep: 1500,
        why: 'identifiants, indisponibilites, activite recente',
    },
    {
        name: 'membres-14.jpg',
        url: '/admin/users/auditeurs',
        waitFor: 'table tbody tr',
        steps: [
            { searchFor: 'stef' }, { sleep: 2500 },
            { clickSelector: 'table tbody tr' }, { waitFor: '[role="dialog"]' }, { sleep: 2000 },
            { scrollToText: 'Supprimer la personne' }, { sleep: 400 },
        ],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 10-membres.md.
        annotations: [
            { n: 1, label: 'Mettre à jour la personne', self: true },
            { n: 2, label: 'Supprimer la personne', self: true },
        ],
        why: 'la suppression, logique',
    },
    /**
     * Les DISPONIBILITES (11-disponibilites.md).
     *
     * Elles etaient prises a la main, noms noircis au rectangle : la page
     * entiere y disparaissait sous des aplats (alertes, calendrier, colonne
     * « Lecteur »). Un pseudonyme montre la vraie mise en page ; l'anonymisation
     * du DOM fait le reste, et le garde-fou refuse la capture s'il reste un nom.
     *
     * Les alertes et le calendrier ne montrent rien sans indisponibilites en
     * cours : une indisponibilite se referme d'elle-meme a l'ouverture de la
     * page, et la base de dev n'en garde donc pas. Avant de recapturer, poser
     * quelques fenetres d'absence sur des lecteurs (et les remettre ensuite).
     */
    {
        name: 'disponibilites-01.jpg',
        viewport: { width: 1440, height: 1240 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1500,
        clip: '.space-y-6',
        why: 'la page à son ouverture : recherche, quatre compteurs, points à surveiller',
    },
    {
        name: 'disponibilites-02.jpg',
        viewport: { width: 1440, height: 400 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.space-y-6',
        annotations: [{ selector: 'input[placeholder^="Filtrer toute la page"]', self: true }],
        why: 'la barre « Filtrer toute la page par nom »',
    },
    {
        name: 'disponibilites-03.jpg',
        viewport: { width: 1440, height: 900 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        steps: [
            { typeIn: { selector: 'input[placeholder^="Filtrer toute la page"]', value: 'Françoise' } },
            { sleep: 1500 },
        ],
        prenomFictif: { reel: 'Françoise', fictif: 'Sylvie' },
        clip: '.space-y-6',
        why: 'une recherche sur un prénom : compteurs fixes, alertes et calendrier filtrés',
    },
    {
        name: 'disponibilites-04.jpg',
        viewport: { width: 1440, height: 400 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.space-y-6',
        // Les numeros reprennent ceux du paragraphe de 11-disponibilites.md.
        annotations: [
            { n: 1, label: 'Langue', self: true, coin: 'hd' },
            { n: 2, label: 'Gérer un autre membre…', self: true, coin: 'hd' },
        ],
        why: 'le filtre par langue et le bouton « Gérer un autre membre… »',
    },
    {
        name: 'disponibilites-05.jpg',
        // Le volet occupe toute la hauteur de la fenetre : plus haute, la
        // capture n'ajouterait que du vide sous les sections repliees.
        viewport: { width: 1440, height: 800 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        steps: [
            // L'apostrophe du bouton est typographique : on cherche le début.
            { clickText: 'Les plus chargés' }, { sleep: 600 },
            { clickText: 'Attribuables seulement' }, { sleep: 600 },
            { clickInRow: { cell: '3 / 3', text: 'Gérer', sauf: 'ne prend pas' } },
            { waitFor: '[role="dialog"] section' }, { sleep: 1800 },
        ],
        clip: '[role="dialog"]',
        why: 'le volet de disponibilité d\'un lecteur au plafond : statut, attributions, réglages',
    },
    {
        name: 'disponibilites-06.jpg',
        viewport: { width: 1440, height: 800 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        steps: [
            { clickText: 'Les plus chargés' }, { sleep: 600 },
            { clickText: 'Attribuables seulement' }, { sleep: 600 },
            { clickInRow: { cell: '3 / 3', text: 'Gérer', sauf: 'ne prend pas' } },
            { waitFor: '[role="dialog"] section' }, { sleep: 1800 },
        ],
        clip: '[role="dialog"]',
        // Les numeros reprennent ceux du paragraphe de 11-disponibilites.md.
        annotations: [
            // Une seule colonne : le statut, les attributions, les reglages,
            // puis l'historique.
            { n: 1, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(1)' },
            // Le coin haut-droit : a gauche, la pastille recouvrirait les titres,
            // dont le texte commence au bord du cadre.
            { n: 2, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2)', coin: 'hd' },
            { n: 3, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(3)', coin: 'hd' },
            { n: 4, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(4)', coin: 'hd' },
        ],
        why: 'la colonne unique : statut, attributions, réglages, historique, repliés',
    },
    {
        name: 'disponibilites-07.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        steps: [
            { clickText: 'Les plus chargés' }, { sleep: 600 },
            { clickText: 'Attribuables seulement' }, { sleep: 600 },
            { clickInRow: { cell: '3 / 3', text: 'Gérer', sauf: 'ne prend pas' } },
            { waitFor: '[role="dialog"] section' }, { sleep: 1800 },
            // Le volet est replie a l'ouverture : on le deplie pour la photo.
            { clickSelector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2) h3 button' },
            { sleep: 600 },
        ],
        clip: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2)',
        // Coin haut-droit : les cadres commencent sur du texte.
        annotations: [
            // Les liens de CHAQUE attribution, sous le meme numero. `> div > ul`
            // ne prend que la liste des attributions en cours, pas celle des
            // terminees, rangee un niveau plus bas.
            { n: 1, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2) > div > ul > li:nth-child(1)', coin: 'hd' },
            { n: 1, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2) > div > ul > li:nth-child(2)', coin: 'hd' },
            { n: 1, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2) > div > ul > li:nth-child(3)', coin: 'hd' },
            { n: 2, selector: '[role="dialog"] .space-y-4 > .space-y-3 > section:nth-child(2) > div > div.mt-2 > button', coin: 'hd' },
        ],
        why: 'le volet Attributions déplié : liens, attributions terminées',
    },
    {
        name: 'disponibilites-08.jpg',
        viewport: { width: 1440, height: 1100 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border:has(button[aria-label*="indisponible actuellement"])',
        // Le groupe entier — période, puis type de membre — et non un seul bouton.
        annotations: [
            { selector: '.rounded-lg.border:has(button[aria-label*="indisponible actuellement"]) div.flex.flex-wrap.items-center.gap-2:has(> div.flex.items-center.gap-1 > button)', self: true, fleche: true },
        ],
        why: 'le calendrier des indisponibilités et ses filtres de période et de type',
    },
    {
        name: 'disponibilites-09.jpg',
        viewport: { width: 1440, height: 1100 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border:has(button[aria-label*="indisponible actuellement"])',
        annotations: [
            { selector: '.rounded-lg.border:has(button[aria-label*="indisponible actuellement"]) .space-y-1 > div:nth-child(1) > div:first-child > button', self: true },
            { selector: '.rounded-lg.border:has(button[aria-label*="indisponible actuellement"]) .space-y-1 > div:nth-child(2) > div:first-child > button', self: true },
            { selector: '.rounded-lg.border:has(button[aria-label*="indisponible actuellement"]) .space-y-1 > div:nth-child(3) > div:first-child > button', self: true },
        ],
        why: 'une ligne par personne indisponible : son nom ouvre sa fenêtre',
    },
    {
        name: 'disponibilites-10.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border:has(table)',
        why: 'le tableau des lecteurs, du moins chargé au plus chargé',
    },
    {
        name: 'disponibilites-11.jpg',
        viewport: { width: 1440, height: 1000 },
        url: '/admin/disponibilites',
        waitFor: 'table tbody tr',
        sleep: 1200,
        clip: '.rounded-lg.border:has(table)',
        annotations: [
            { selector: 'table tbody tr:nth-child(1) td:last-child button', self: true, fleche: true },
            { selector: 'table tbody tr:nth-child(2) td:last-child button', self: true, fleche: true },
        ],
        why: 'le bouton « Gérer » de chaque ligne',
    },
];

// ── CDP, au strict nécessaire ────────────────────────────────────────────────

let nextId = 1;
const pending = new Map();
let socket;

function send(method, params = {}, sessionId) {
    const id = nextId++;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    socket.send(JSON.stringify(message));
    return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        setTimeout(() => {
            if (pending.delete(id)) reject(new Error(`${method} : pas de réponse`));
        }, 30000);
    });
}

async function connect() {
    for (let attempt = 0; attempt < 40; attempt++) {
        try {
            const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
            const page = targets.find((t) => t.type === 'page');
            if (page?.webSocketDebuggerUrl) {
                socket = new WebSocket(page.webSocketDebuggerUrl);
                await new Promise((resolve, reject) => {
                    socket.onopen = resolve;
                    socket.onerror = reject;
                });
                socket.onmessage = (event) => {
                    const msg = JSON.parse(event.data);
                    const slot = pending.get(msg.id);
                    if (!slot) return;
                    pending.delete(msg.id);
                    msg.error ? slot.reject(new Error(msg.error.message)) : slot.resolve(msg.result);
                };
                return;
            }
        } catch {
            /* Chrome n'écoute pas encore. */
        }
        await sleep(250);
    }
    throw new Error("Chrome n'a pas ouvert son port de débogage");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text + ' — ' + expression.slice(0, 80));
    return result.value;
}

async function goto(url) {
    await send('Page.navigate', { url });
    // Le routeur d'App Router peut rendre après `load` ; on attend le document
    // puis on laisse React finir.
    for (let i = 0; i < 60; i++) {
        if ((await evaluate('document.readyState')) === 'complete') break;
        await sleep(250);
    }
}

async function waitFor(selector, timeout = 25000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
        const found = await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`);
        if (found) return true;
        await sleep(300);
    }
    throw new Error(`introuvable : ${selector}`);
}

/**
 * Le clic passe par le DOM plutôt que par des coordonnées : la mise en page
 * change au fil des versions, le libellé du bouton beaucoup moins.
 */
async function clickText(text, exact = false) {
    const clicked = await evaluate(`(() => {
        const wanted = ${JSON.stringify(text)};
        const exact = ${exact};
        // Les etiquettes en font partie : une case a cocher Radix se bascule
        // par son libelle, et « Facture deja reglee » n'est rien d'autre.
        const nodes = [...document.querySelectorAll('button, a, label, [role="button"], [role="option"], [role="combobox"]')];
        const hit = nodes.find((n) => {
            const label = n.textContent.trim();
            const ok = exact ? label === wanted : label.includes(wanted);
            return ok && n.getBoundingClientRect().height > 0;
        });
        if (!hit) return false;
        hit.click();
        return true;
    })()`);
    if (!clicked) throw new Error(`element « ${text} » introuvable`);
}

/**
 * Clique un bouton dans la PREMIERE ligne de tableau dont une cellule vaut
 * exactement `cell`. Pour viser une ligne par ce qu'elle montre (« 3 / 3 » : un
 * lecteur au plafond) plutot que par sa position, qui change avec les donnees.
 */
async function clickInRow(cell, text, sauf) {
    const ok = await evaluate(`(() => {
        const row = [...document.querySelectorAll('table tbody tr')].find((r) =>
            [...r.querySelectorAll('td')].some((c) => c.textContent.trim() === ${JSON.stringify(cell)})
            && !(${JSON.stringify(sauf ?? null)} && r.textContent.includes(${JSON.stringify(sauf ?? null)})));
        if (!row) return false;
        const bouton = [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)});
        if (!bouton) return false;
        bouton.click();
        return true;
    })()`);
    if (!ok) throw new Error(`aucune ligne avec « ${cell} » et un bouton « ${text} »`);
}

/** Amene un libelle au centre de son conteneur defilant, pour le photographier. */
async function scrollToText(text) {
    const ok = await evaluate(`(() => {
        const wanted = ${JSON.stringify(text)};
        // h1 et h2 compris : les titres de section des statistiques en sont,
        // et leur absence d'ici faisait echouer le cadrage sur un libelle
        // pourtant bien present dans la page.
        const nodes = [...document.querySelectorAll('label, h1, h2, h3, h4, button, p, span, div')];
        // Le texte VU : sans le « (obligatoire) » sr-only de RequiredMark.
        const texteVu = (n) => {
            if (!n.querySelector('.sr-only')) return n.textContent.trim();
            const copie = n.cloneNode(true);
            copie.querySelectorAll('.sr-only').forEach((s) => s.remove());
            return copie.textContent.replace(/\\s+/g, ' ').trim();
        };
        const hit = nodes.reverse().find((n) => texteVu(n) === wanted && n.getBoundingClientRect().height > 0);
        if (!hit) return false;
        hit.scrollIntoView({ block: 'center' });
        return true;
    })()`);
    if (!ok) throw new Error(`libelle « ${text} » introuvable`);
}

/** Filtre un tableau, pour ne pas photographier les donnees de vrais membres. */
async function searchFor(term) {
    await evaluate(`(() => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        // type="search" : les listes l'ont adopté (2026-12) ; sans lui, rien
        // n'était tapé et la capture montrait la liste entière, sans filtre.
        const input = [...document.querySelectorAll('input[type="search"], input[type="text"], input:not([type])')]
            // Un champ type="search" en est un quel que soit son libellé : celui
            // des paiements dit « Nom, n° de paiement… », sans « recherche ».
            .find((i) => i.type === 'search' || (i.placeholder || '').toLowerCase().includes('recherch'));
        if (!input) return false;
        setter.call(input, ${JSON.stringify(term)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        /**
         * Le bouton « Rechercher » VOISIN du champ, pas le premier de la page :
         * la barre du haut a le sien (la recherche globale, Ctrl+K), qui vient
         * avant dans le document. Cliquer celui-la ouvrait la palette par-dessus
         * la liste, que rien ne filtrait. On remonte depuis le champ jusqu'au
         * premier conteneur qui porte un tel bouton.
         */
        for (let box = input.parentElement, i = 0; box && i < 5; box = box.parentElement, i++) {
            const bouton = [...box.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Rechercher');
            if (bouton) { bouton.click(); return true; }
        }
        // Certaines pages filtrent a la frappe et n'ont pas de bouton : son
        // absence n'est pas une erreur.
        return true;
    })()`);
}

/**
 * Ecrit dans UN champ designe, et pas dans le premier venu.
 *
 * `searchFor` prend le premier champ de recherche du document. Modal ouvert,
 * ce premier champ est celui de la PAGE, reste derriere : on filtrait le
 * tableau du fond pendant que le formulaire au premier plan restait vide.
 */
async function typeIn(selector, value) {
    const ok = await evaluate(`(() => {
        // Le premier VISIBLE : plusieurs pages posent le meme champ deux fois,
        // une version pour le telephone et une pour l'ecran large, dont une
        // seule est affichee. Ecrire dans la version masquee ne filtre rien.
        const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
            .find((n) => n.getBoundingClientRect().height > 0);
        if (!el) return false;
        const proto = el instanceof window.HTMLTextAreaElement
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    })()`);
    if (!ok) throw new Error(`champ ${selector} introuvable`);
}

async function scrollToSelector(selector) {
    // « nearest » : amene la ligne dans sa liste deroulante sans recentrer toute
    // la fenetre, que l'etape precedente a deja cadree.
    const ok = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.scrollIntoView({ block: 'nearest' });
        return true;
    })()`);
    if (!ok) throw new Error(`élément ${selector} introuvable`);
}

/**
 * Remplace des textes EXACTS de la page (nœud de texte entier, espaces
 * ignorés) : pour les titres des donnees de test, qu'une capture du guide ne
 * doit pas montrer. Meme principe que anonymiser : on reecrit le DOM juste
 * avant la photo.
 */
/**
 * Les notes des lignes de liste (RowNote), réécrites. Ce sont des notes de
 * travail réelles — des lignes de la reprise avec des références bancaires,
 * des essais (« testing ») — que l'anonymisation ne sait pas lire : elle ne
 * retire que les noms et les formes réglées. Réécrites dans l'ordre, sans
 * dépendre de ce que la base de dev contient ce jour-là. AVANT anonymiser :
 * son garde-fou lit la page entière, notes comprises.
 */
const NOTES_FICTIVES = [
    'Chèque remis à la permanence du mardi',
    'Relance faite par téléphone le 2 décembre',
    'Règlement reçu par courrier, reçu à envoyer',
    'Paie en deux fois',
    'Virement groupé avec la cotisation',
    'Adresse à vérifier avant l’envoi',
];
async function notesFictives() {
    await evaluate(`(() => {
        const notes = ${JSON.stringify(NOTES_FICTIVES)};
        // RowNote : <span class="line-clamp-2"><span class="sr-only">Note : </span>texte</span>
        [...document.querySelectorAll('table span.line-clamp-2')].forEach((span, i) => {
            const texte = span.lastChild;
            if (texte && texte.nodeType === Node.TEXT_NODE) texte.nodeValue = notes[i % notes.length];
        });
    })()`);
}

async function remplacerTextes(table) {
    await evaluate(`(() => {
        const table = ${JSON.stringify(table)};
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const t = n.nodeValue.trim();
            if (Object.prototype.hasOwnProperty.call(table, t)) n.nodeValue = n.nodeValue.replace(t, table[t]);
        }
    })()`);
}

async function clickSelector(selector) {
    const clicked = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.click();
        return true;
    })()`);
    if (!clicked) throw new Error(`élément ${selector} introuvable`);
}

/**
 * Pose la souris sur un element, sans cliquer.
 *
 * Les menus de la barre de navigation s'ouvrent au survol, en CSS seul
 * (`group-hover`) : aucun clic ni evenement JavaScript ne les deplie. Il faut
 * un vrai mouvement de souris, que CDP envoie comme le ferait la main. Vise
 * par son texte exact, dans la barre seulement : « Pages » est aussi le debut
 * d'un titre du tableau de bord.
 */
async function hoverNavText(text) {
    const centre = await evaluate(`(() => {
        const el = [...document.querySelectorAll('nav span, nav button, nav a')]
            .find((e) => e.textContent.trim() === ${JSON.stringify(text)}
                && e.getBoundingClientRect().height > 0);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    if (!centre) throw new Error(`« ${text} » introuvable dans la barre`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: centre.x, y: centre.y });
}

/**
 * Depose un fichier dans un <input type="file">, sans passer par la fenetre
 * du systeme — qu'un Chrome sans tete n'ouvre de toute facon pas. Le champ
 * est cache (le bouton « Importer un fichier » le declenche) : on le vise
 * donc directement, et React recoit l'evenement `change` comme d'un vrai choix.
 */
async function importFile(selector, filePath) {
    const { result } = await send('Runtime.evaluate', {
        expression: `document.querySelector(${JSON.stringify(selector)})`,
    });
    if (!result?.objectId) throw new Error(`champ ${selector} introuvable`);
    await send('DOM.setFileInputFiles', { files: [filePath], objectId: result.objectId });
}

/**
 * Un WAV muet de quelques secondes, fabrique a la volee : la capture n'a
 * besoin que d'un fichier que le navigateur reconnaisse comme audio, pas d'un
 * enregistrement a versionner dans le depot.
 */
function wavMuet(secondes = 20) {
    const frequence = 8000;
    const donnees = frequence * secondes * 2; // mono, 16 bits
    const wav = Buffer.alloc(44 + donnees);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + donnees, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);            // PCM
    wav.writeUInt16LE(1, 22);            // mono
    wav.writeUInt32LE(frequence, 24);
    wav.writeUInt32LE(frequence * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(donnees, 40);
    const fichier = path.join(os.tmpdir(), 'aide-presentation-audio.wav');
    fs.writeFileSync(fichier, wav);
    return fichier;
}

/** Le rectangle de l'élément visible, ramené dans la fenêtre. */
async function clipFor(selector, union = false) {
    return evaluate(`(() => {
        const els = [...document.querySelectorAll(${JSON.stringify(selector)})]
            .filter((e) => e.getBoundingClientRect().height > 0);
        if (!els.length) return null;
        // \`clipUnion\` : un menu deroulant deborde de la barre qui le porte, et
        // \`nav\` seul le couperait. On cadre alors le rectangle qui englobe
        // tous les elements vises (la barre ET le panneau ouvert).
        if (${union}) {
            const rs = els.map((e) => e.getBoundingClientRect());
            const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 8);
            const y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 8);
            const droite = Math.min(window.innerWidth, Math.max(...rs.map((r) => r.right)) + 8);
            const bas = Math.min(window.innerHeight, Math.max(...rs.map((r) => r.bottom)) + 8);
            return { x: x + window.scrollX, y: y + window.scrollY, width: droite - x, height: bas - y };
        }
        // Le plus grand : le modal ou la carte principale, pas un liseré interne.
        const el = els.sort((a, b) =>
            b.getBoundingClientRect().height * b.getBoundingClientRect().width -
            a.getBoundingClientRect().height * a.getBoundingClientRect().width)[0];
        // Un element plus haut que la fenetre : « nearest » aligne son haut sur celui
        // de la fenetre, donc SOUS la barre de navigation fixe, et le titre de la
        // page disparait de la photo. On amene plutot son haut sous la barre — 160
        // px, car /admin/disponibilites pose en plus une barre de recherche collante
        // sous la navigation, qui recouvrait le titre « Lecteurs » de sa carte.
        const haut = el.getBoundingClientRect();
        if (haut.height <= window.innerHeight) el.scrollIntoView({ block: 'nearest' });
        else if (Math.abs(haut.top - 160) > 1 && haut.top > 160) window.scrollBy(0, haut.top - 160);
        const r = el.getBoundingClientRect();
        const pad = 8;
        const x = Math.max(0, r.left - pad);
        const y = Math.max(0, r.top - pad);
        // Le cadrage de CDP est en coordonnees du DOCUMENT, le rectangle ci-dessus
        // en coordonnees de la FENETRE : sur une page defilee (le scrollIntoView
        // ci-dessus, ou un clic plus bas dans une longue liste) les deux
        // different de scrollY, et la photo tombait a cote — page vide, ou barre
        // de navigation en milieu d'image. Un element fixe (un modal) suit la
        // meme regle : sa place dans la fenetre vaut scrollY de plus dans le document.
        return {
            x: x + window.scrollX,
            y: y + window.scrollY,
            width: Math.min(window.innerWidth - x, r.width + pad * 2),
            height: Math.min(window.innerHeight - y, r.height + pad * 2),
        };
    })()`);
}

/**
 * La position REELLE d'un champ, demandee au navigateur.
 *
 * Les reperes numerotes du guide ne sont pas decoratifs : le texte y renvoie
 * (« (1) Selectionnez l'etat ... »). Les tracer a la main, c'est les voir
 * glisser des que l'interface bouge ; les prendre ici, c'est qu'ils suivent.
 *
 * Chaque annotation vise sa cible par `label` (texte exact) ou par `selector`
 * (CSS) — ce second chemin sert aux boutons icone seul, dont le libelle
 * accessible n'est pas un texte fixe.
 */
async function reperesPour(annotations, clip, densite = 1) {
    const trouves = [];
    for (const a of annotations) {
        const rect = await evaluate(`(() => {
            // Un bouton icone seul (l'editeur audio d'une ligne, par exemple)
            // n'a pas de texte a chercher : son libelle accessible varie meme
            // d'une ligne a l'autre (il embarque le titre du livre). Un
            // selecteur CSS le vise directement, sans passer par le texte —
            // dans son propre bloc, pour ne pas redeclarer les identifiants
            // du chemin par libelle qui suit.
            ${a.selector ? `{
                const cible = document.querySelector(${JSON.stringify(a.selector)});
                if (!cible) return null;
                const r = cible.getBoundingClientRect();
                return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height };
            }` : ''}
            const libelle = ${JSON.stringify(a.label)};
            const propre = ${a.self ? "true" : "false"};
            // \`within\` : chercher le libelle dans un conteneur seulement. « Statut »
            // ou « Attribution » sont aussi des en-tetes du tableau DERRIERE un
            // modal, et ils viennent avant lui dans le document.
            const racine = ${a.within ? `document.querySelector(${JSON.stringify(a.within)})` : 'document'};
            if (!racine) return null;
            const noeuds = [...racine.querySelectorAll('label, button, a, p, span, div, h3, h4')];
            // Une taille REELLE, pas seulement non nulle : le meme libelle
            // existe souvent en double, dont une copie de 1x1 px destinee aux
            // lecteurs d'ecran. Elle vient en premier dans le document, et le
            // repere se posait donc sur un point invisible.
            // Le texte VU, sans ce qui n'est dit qu'aux lecteurs d'ecran : la
            // marque d'un champ obligatoire (RequiredMark) ajoute « (obligatoire) »
            // en sr-only derriere l'etoile, et « Auditeur * » ne se trouvait plus.
            const texteVu = (n) => {
                if (!n.querySelector('.sr-only')) return n.textContent.trim();
                const copie = n.cloneNode(true);
                copie.querySelectorAll('.sr-only').forEach((s) => s.remove());
                return copie.textContent.replace(/\\s+/g, ' ').trim();
            };
            const el = noeuds.find((n) => {
                if (texteVu(n) !== libelle) return false;
                const r = n.getBoundingClientRect();
                return r.height > 8 && r.width > 8;
            });
            if (!el) return null;
            let cible = el;
            if (!propre) {
                // Remonter jusqu'au bloc qui englobe l'etiquette ET son champ.
                // Assez grand pour englober l'etiquette ET son champ, mais pas
                // plus : sans plafond, « Annee de cotisation » remontait
                // jusqu'au formulaire entier et le cadre vert enfermait dix
                // champs d'un coup, ce qui ne designe plus rien.
                const hauteurLibelle = el.getBoundingClientRect().height;
                let noeud = el;
                for (let i = 0; i < 3 && noeud.parentElement; i++) {
                    noeud = noeud.parentElement;
                    const h = noeud.getBoundingClientRect().height;
                    if (h > hauteurLibelle * 1.8) {
                        if (h <= hauteurLibelle * 6) cible = noeud;
                        break;
                    }
                }
            }
            const r = cible.getBoundingClientRect();
            return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height };
        })()`);
        if (!rect) {
            console.log(`     ! repere ${a.n} : « ${a.label} » introuvable`);
            continue;
        }
        trouves.push({
            n: a.n,
            // En pixels de l'IMAGE : a densite 2, un bouton de 40 px CSS en
            // occupe 80 dans la capture.
            x: Math.round((rect.x - (clip ? clip.x : 0)) * densite),
            y: Math.round((rect.y - (clip ? clip.y : 0)) * densite),
            w: Math.round(rect.w * densite),
            h: Math.round(rect.h * densite),
            ...(a.fleche ? { fleche: true } : {}),
            // Le coin qui porte la pastille — voir annotate-aide-screenshots.py.
            ...(a.coin ? { coin: a.coin } : {}),
            // Un champ etiquete pris dans une rangee serree — meme script.
            ...(a.rangee ? { rangee: true } : {}),
        });
    }
    return trouves;
}

/**
 * Remplace les donnees personnelles AVANT la photo.
 *
 * La base de developpement n'est pas un jeu d'essai : c'est une copie du reel,
 * avec de vrais auditeurs, leurs adresses electroniques et leurs adresses
 * postales. Or le guide s'imprime et se donne aux nouveaux permanents.
 *
 * D'ou ce nettoyage a la SOURCE plutot qu'apres coup. L'autre chaine
 * (aide-ocr.ps1 + redact-aide-screenshots.py) peint des rectangles sur des
 * pixels d'apres un OCR : elle depend de ce que l'OCR a su lire, et ce qu'il
 * rate reste lisible. Ici on reecrit le DOM — ce qui n'est plus dans la page
 * n'est dans aucune capture, sans dependre d'une reconnaissance de caracteres.
 *
 * Les pseudonymes sont DETERMINISTES : « Bernard MORVAN » rend toujours le
 * meme faux nom, dans toutes les captures. Un tirage aleatoire donnerait a la
 * meme personne un nom different d'une image a l'autre, et le lecteur croirait
 * a deux dossiers la ou le guide en montre un.
 *
 * Ce que le nettoyage NE fait pas : deviner qu'un mot est un patronyme. Les
 * formes reglees (courriel, telephone, voie, code postal) partent par motif ;
 * les noms partent par CORRESPONDANCE EXACTE contre la liste des membres, que
 * l'application nous donne elle-meme (voir chargerNomsReels). Une heuristique
 * aurait rebaptise « Claire » dans un titre du catalogue ; la verite terrain,
 * non. Le garde-fou en fin de fonction refuse la capture s'il reste un nom.
 */
// Deux listes, parce que « Madame Julien Marchand » ne se lit pas : quand la
// civilite est a l'ecran, on pioche dans la liste qui lui convient. Assez longues
// pour qu'un tableau de vingt lignes ne redonne pas deux fois le meme nom — avec
// douze noms, la page des disponibilites en repetait dans une meme colonne.
const NOMS_FICTIFS_F = [
    'Camille Berger', 'Sylvie Lemoine', 'Odile Vasseur', 'Hélène Rousseau',
    'Nicole Aubry', 'Christiane Loiseau', 'Martine Colin', 'Brigitte Renaud',
    'Josiane Maillard', 'Annie Duval', 'Monique Lefort', 'Florence Garnier',
    'Danielle Perrin', 'Véronique Morel', 'Isabelle Gauthier', 'Claudine Barbier',
    'Mireille Chevalier', 'Colette Poirier', 'Dominique Lambert', 'Joëlle Fabre',
    'Nadine Collet', 'Agnès Rivière', 'Laurence Dumas', 'Évelyne Carpentier',
];
const NOMS_FICTIFS_M = [
    'Julien Marchand', 'Thierry Nadaud', 'Marc Delaunay', 'Patrick Fontaine',
    'Damien Perrot', 'Serge Bonnet', 'Gérard Meunier', 'Alain Roussel',
    'Bernard Faure', 'Christian Giraud', 'Michel André', 'Philippe Mercier',
    'Daniel Blanchard', 'Pascal Dupuis', 'Laurent Henry', 'Olivier Masson',
    'Denis Clément', 'Hervé Gilbert', 'Yves Roche', 'Francis Leclerc',
    'Raymond Texier', 'Lucien Poulain', 'Maurice Guérin', 'Étienne Lacroix',
];

/**
 * Les vrais noms, demandes a l'application elle-meme.
 *
 * Deviner qu'un mot est un patronyme ne marche pas : « Claire » ouvre autant de
 * fiches que de titres de livres. On prend donc la VERITE TERRAIN — la liste
 * des membres — et on ne remplace que ce qui y figure vraiment.
 *
 * Seuls les noms COMPLETS servent. Un prenom seul n'identifie personne et se
 * confond avec un titre ou un auteur du catalogue : le remplacer abimerait des
 * captures sans rien proteger.
 */
let NOMS_REELS = [];

async function chargerNomsReels() {
    const paires = await evaluate(`(async () => {
        const r = await fetch('/api/user');
        const j = await r.json();
        // /api/user rend un TABLEAU NU, la ou les autres routes enveloppent
        // dans { data } ou { users }. Lire j.users donnait undefined, donc une
        // liste vide, donc un garde-fou qui laissait tout passer sans rien
        // dire : c'est ainsi qu'un nom reel s'est retrouve dans une capture.
        const liste = Array.isArray(j) ? j : (j.users ?? j.data ?? []);
        return liste
            .filter((u) => u.firstName || u.lastName)
            .map((u) => [String(u.firstName ?? '').trim(), String(u.lastName ?? '').trim()]);
    })()`);

    const noms = new Set();
    for (const [prenom, nom] of paires ?? []) {
        // Le nom entier saisi dans UN seul champ (« Catherine Porte » en
        // prenom, nom vide) : l'ecran l'affiche tel quel, au journal comme dans
        // la corbeille audio. Deux mots au moins, pour la meme raison qu'on
        // ignore les prenoms seuls (voir plus haut).
        if (!prenom || !nom) {
            const entier = (prenom || nom).replace(/\s+/g, ' ');
            if (entier.split(' ').length >= 2 && entier.length >= 5) noms.add(entier);
            continue;
        }
        if (prenom.length + nom.length < 5) continue;
        noms.add(`${prenom} ${nom}`);
        noms.add(`${nom} ${prenom}`);
    }
    // Les plus longs d'abord : « Daniel CHAVANCE BLESSIG » doit partir avant
    // qu'un fragment plus court n'en emporte la moitie.
    NOMS_REELS = [...noms].sort((a, b) => b.length - a.length);

    // Une liste vide n'est PAS une base sans membres : c'est une reponse qu'on
    // a mal lue. Un garde-fou qui ne garde rien est pire que pas de garde-fou,
    // parce qu'il rassure — on ne repart donc pas du tout dans ce cas.
    if (NOMS_REELS.length < 10) {
        throw new Error(
            `liste des membres quasi vide (${NOMS_REELS.length}) : le masquage des noms ne peut pas etre verifie`,
        );
    }
    return NOMS_REELS.length;
}

/**
 * `prenomFictif` : { reel, fictif } — pour une capture qui montre une RECHERCHE
 * PAR PRENOM. Le terme tape doit retrouver les lignes affichees : si la
 * recherche porte sur « Françoise » et que les lignes deviennent « Camille
 * Berger », l'image se contredit. Toute personne dont le nom contient le prenom
 * reel recoit donc le prenom fictif (avec un autre nom de famille), et le champ
 * de recherche affiche le prenom fictif.
 */
async function anonymiser(pseudonymes = [], prenomFictif = null) {
    const restes = await evaluate(`(() => {
        const FEM = ${JSON.stringify(NOMS_FICTIFS_F)};
        const MASC = ${JSON.stringify(NOMS_FICTIFS_M)};
        const REELS = ${JSON.stringify(NOMS_REELS)};
        const PRENOM = ${JSON.stringify(prenomFictif)};
        const VRAIS = new Set(REELS);

        const sansAccents = (s) => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
        const compact = (s) => sansAccents(s).toLowerCase().replace(/[^a-z]/g, '');

        // Meme personne -> meme pseudonyme, pour toute la page. La cle ignore
        // l'ordre des mots : l'API rend « Alain BERBONDE » et « BERBONDE Alain »
        // pour la meme fiche, qui ne doivent pas devenir deux personnes.
        const memoire = (window.__pseudos ||= new Map());
        const compteurs = (window.__pseudoN ||= { f: 0, m: 0, x: 0 });
        const pseudo = (brut, genre) => {
            const cle = brut.includes('@')
                ? brut
                : brut.split(/\\s+/).filter(Boolean).map(compact).sort().join('|');
            if (!memoire.has(cle)) {
                const g = genre ?? (compteurs.x++ % 2 ? 'm' : 'f');
                const liste = g === 'f' ? FEM : MASC;
                // Un pseudonyme qui est AUSSI le nom d'un vrai membre serait
                // pris par le garde-fou pour une fuite — et, pire, designerait
                // une vraie personne. On le saute.
                let pioche;
                do {
                    const k = g === 'f' ? compteurs.f++ : compteurs.m++;
                    pioche = liste[k % liste.length];
                } while (VRAIS.has(pioche) && (g === 'f' ? compteurs.f : compteurs.m) < liste.length * 3);
                const force = PRENOM && compact(brut).includes(compact(PRENOM.reel));
                memoire.set(cle, force ? PRENOM.fictif + ' ' + pioche.split(' ').slice(1).join(' ') : pioche);
            }
            return memoire.get(cle);
        };

        // La civilite qui precède un nom dit de quelle liste le tirer.
        const genreAvant = (texte, index) => {
            const avant = texte.slice(Math.max(0, index - 12), index);
            if (/(Madame|Mademoiselle|Mme|Mlle)\\s*$/i.test(avant)) return 'f';
            if (/(Monsieur|M\\.|Mr)\\s*$/i.test(avant)) return 'm';
            return undefined;
        };

        // Un courriel suit le nom de SA personne quand il en porte les lettres
        // (« alain.berbonde@… » pour « Alain BERBONDE ») : la boite de dialogue
        // affiche les deux l'un sous l'autre, et deux identites differentes
        // y tiendraient pour une erreur.
        const nomDuCourriel = (courriel) => {
            const local = compact(courriel.split('@')[0]);
            return REELS.find((reel) => {
                const mots = reel.split(' ').map(compact).filter(Boolean);
                // Le plus long mot est le patronyme ; l'initiale de l'autre suffit.
                const [long, ...autres] = [...mots].sort((a, b) => b.length - a.length);
                return long && long.length >= 4 && local.includes(long)
                    && autres.every((m) => local.includes(m[0]));
            });
        };

        const COURRIEL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g;
        const TELEPHONE = /\\b0[1-9](?:[ .\\-]?\\d{2}){4}\\b/g;
        const VOIE = /\\b\\d{1,4}\\s*(?:bis|ter)?\\s*(?:rue|avenue|av|boulevard|bd|impasse|chemin|all[ée]e|place|route|r[ée]sidence|quai|square|villa|cours)\\b[^,;\\n]*/gi;
        const CODE_POSTAL = /\\b\\d{5}\\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ\\- ]{2,}/g;

        // Les noms declares par la spec, remplaces entiers : un patronyme n'a
        // pas de forme reconnaissable, seul son emplacement le designe.
        for (const selecteur of ${JSON.stringify(pseudonymes)}) {
            for (const el of document.querySelectorAll(selecteur)) {
                const brut = el.textContent.trim();
                if (brut) el.textContent = pseudo(brut);
            }
        }

        // Puis les formes reglees, sur les seuls noeuds de texte : passer par
        // innerHTML reecrirait le balisage et casserait la mise en page.
        const parcours = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const noeuds = [];
        while (parcours.nextNode()) noeuds.push(parcours.currentNode);
        for (const noeud of noeuds) {
            const avant = noeud.nodeValue;
            if (!avant || !avant.trim()) continue;
            let apres = avant
                .replace(COURRIEL, (m) => {
                    // Une adresse qui ne reprend le nom de personne n'a pas de
                    // pseudonyme a suivre : un gabarit, plutot qu'un second faux
                    // nom qui contredirait celui affiche juste au-dessus.
                    const reel = nomDuCourriel(m);
                    return reel
                        ? sansAccents(pseudo(reel)).toLowerCase().replace(/ /g, '.') + '@exemple.fr'
                        : 'prenom.nom@exemple.fr';
                })
                .replace(TELEPHONE, '01 23 45 67 89')
                .replace(VOIE, '12 rue des Lilas')
                .replace(CODE_POSTAL, '57000 EXEMPLEVILLE');

            // Les noms reels, par correspondance exacte contre la liste des
            // membres — aucune heuristique, donc aucun faux positif sur un
            // titre du catalogue. La civilite qui precede (« Madame ») choisit
            // la liste de pseudonymes.
            for (const reel of REELS) {
                let i = apres.indexOf(reel);
                while (i !== -1) {
                    const faux = pseudo(reel, genreAvant(apres, i));
                    apres = apres.slice(0, i) + faux + apres.slice(i + reel.length);
                    i = apres.indexOf(reel, i + faux.length);
                }
            }
            if (apres !== avant) noeud.nodeValue = apres;
        }

        /**
         * Rattrapage : les noms COUPES entre deux elements.
         *
         * « Prenom » dans un span et « NOM » dans le suivant, et aucun noeud de
         * texte ne porte le nom entier : la passe ci-dessus ne voit rien, alors
         * que la page, elle, l'affiche bien. C'est exactement ce que le
         * garde-fou a rattrape sur la fiche d'une attribution.
         *
         * On cherche donc le PLUS PETIT element dont le texte contient le nom,
         * et on remplace son contenu. Ecraser le balisage interne n'a pas
         * d'importance ici : ce qu'il portait, c'etait le nom.
         */
        const restant = () => REELS.filter((r) => document.body.innerText.includes(r));
        for (const reel of restant()) {
            // UNE passe par OCCURRENCE : un meme nom figure souvent a plusieurs
            // endroits (une alerte, le calendrier, le tableau). N'en reecrire
            // qu'un laissait les autres lisibles — c'est le garde-fou qui l'a
            // dit sur « Françoise  Rey », ecrit avec une double espace que le
            // texte brut ne retrouve pas mais que l'ecran, lui, affiche.
            for (let tour = 0; tour < 50; tour++) {
                // On descend par innerText, PAS par textContent. « Agnes Blanc »
                // s'affiche en deux elements voisins : l'espace qui les separe
                // vient du rendu, pas du texte. textContent rend donc
                // « AgnesBlanc » et ne trouve jamais le nom qu'on voit a l'ecran.
                let element = document.body;
                for (;;) {
                    const enfant = [...element.children].find((e) => e.innerText?.includes(reel));
                    if (!enfant) break;
                    element = enfant;
                }
                if (element === document.body) break;
                const texteElement = element.innerText ?? '';
                element.textContent = pseudo(reel, genreAvant(texteElement, texteElement.indexOf(reel)));
            }
        }

        // La recherche par prenom : le terme tape, lui, n'est ni un noeud de
        // texte ni un nom complet. On reecrit sa valeur AFFICHEE sans declencher
        // d'evenement — l'etat de React garde le vrai terme, et la page ne se
        // re-rend pas avant la photo.
        if (PRENOM) {
            const motif = new RegExp(PRENOM.reel.replace(/[.*+?^$()|[\\]{}\\\\]/g, '\\\\$&'), 'gi');
            const reecrire = (s) => s.replace(motif, PRENOM.fictif);
            for (const champ of document.querySelectorAll('input, textarea')) {
                motif.lastIndex = 0;
                if (champ.value && motif.test(champ.value)) {
                    const proto = champ instanceof HTMLTextAreaElement
                        ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                    Object.getOwnPropertyDescriptor(proto, 'value').set.call(champ, reecrire(champ.value));
                }
            }
            const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            while (marcheur.nextNode()) {
                const n = marcheur.currentNode;
                motif.lastIndex = 0;
                if (n.nodeValue && motif.test(n.nodeValue)) n.nodeValue = reecrire(n.nodeValue);
            }
        }

        // Garde-fou : ce qui ressemble encore a une donnee personnelle apres
        // le passage. Mieux vaut manquer une capture que la publier.
        const texte = document.body.innerText;
        const restes = [];
        if (/[A-Za-z0-9._%+-]+@(?!exemple\\.fr)[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/.test(texte)) restes.push('courriel');
        if (/\\b0[1-9](?:[ .\\-]?\\d{2}){4}\\b/.test(texte.replace(/01 23 45 67 89/g, ''))) restes.push('téléphone');
        // Un nom de membre encore lisible : la capture est refusee. On ne dit
        // que le NOMBRE — ce script n'imprime jamais la donnee qu'il protege.
        const noms = REELS.filter((r) => texte.includes(r));
        if (noms.length) {
            // OU est le reste, jamais QUI : l'element le plus petit qui le porte.
            const ou = noms.map((reel) => {
                let element = document.body;
                for (;;) {
                    const enfant = [...element.children].find((e) => e.innerText?.includes(reel));
                    if (!enfant) break;
                    element = enfant;
                }
                return element.tagName.toLowerCase() + '.' + String(element.className).slice(0, 40)
                    + ' ← ' + (element.parentElement?.tagName.toLowerCase() ?? '');
            });
            restes.push(noms.length + ' nom(s) de membre [' + ou.join(' ; ') + ']');
        }
        return restes;
    })()`);

    if (restes.length) {
        throw new Error(`donnée personnelle encore visible (${restes.join(', ')})`);
    }
}

async function capture(name, clipSelector, annotations = [], densite = 1, clipUnion = false) {
    let clip;
    if (clipSelector) {
        clip = await clipFor(clipSelector, clipUnion);
        if (clip) clip = { ...clip, scale: 1 };
    }
    const reperes = annotations.length ? await reperesPour(annotations, clip, densite) : [];

    const { data } = await send('Page.captureScreenshot', {
        format: 'jpeg',
        // 100 plutot que 85 : la capture est reencodee ensuite (reperes,
        // optimisation). Partir d'un JPEG deja degrade additionne les pertes.
        quality: 100,
        ...(clip ? { clip } : {}),
    });
    const file = path.join(OUT_DIR, name);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    if (reperes.length) {
        fs.writeFileSync(file + '.reperes.json', JSON.stringify(reperes, null, 2));
    }
    return fs.statSync(file).size;
}

/**
 * Impose le theme clair.
 *
 * app/providers.tsx monte next-themes en `defaultTheme="system"` avec
 * `enableSystem` : au montage, la bibliotheque REECRIT « system » dans
 * localStorage, ce qui efface un « light » pose avant la navigation. On agit
 * donc en deux temps — la preference du systeme emulee pour que « system »
 * signifie clair, et la classe forcee juste avant la photo, apres toute
 * hydratation.
 */
async function forcerThemeClair() {
    await send('Emulation.setEmulatedMedia', {
        media: 'screen',
        features: [{ name: 'prefers-color-scheme', value: 'light' }],
    });
    // Forcer la classe ne suffit pas : ThemeToggle rappelle setTheme au montage
    // et next-themes repose la sienne. On actionne donc le bouton de
    // l'application, dont le choix explicite, lui, est retenu.
    const sombre = await evaluate(`document.documentElement.classList.contains('dark')`);
    if (sombre) {
        const bascule = await evaluate(`(() => {
            const b = document.querySelector('button[aria-label="Activer le thème clair"]');
            if (!b) return false;
            b.click();
            return true;
        })()`);
        if (!bascule) console.log('     ! bouton de theme introuvable — capture en sombre');
        await sleep(600);
    }
}

async function signIn() {
    await goto(`${BASE}/auth/signin`);
    await forcerThemeClair();
    await goto(`${BASE}/auth/signin`);
    await waitFor('#email');

    /**
     * Les deux champs sont controles par React : ecrire `.value` ne suffit pas,
     * il faut passer par le setter natif du prototype puis emettre l'evenement,
     * sinon le rendu suivant remet la valeur de l'etat (vide).
     */
    const fill = async () => evaluate(`(() => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        const put = (id, value) => {
            const el = document.getElementById(id);
            if (!el) return null;
            setter.call(el, value);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return el.value;
        };
        put('email', ${JSON.stringify(EMAIL)});
        put('password', ${JSON.stringify(PASSWORD)});
        return {
            email: document.getElementById('email')?.value ?? null,
            password: document.getElementById('password')?.value ? 'rempli' : 'vide',
        };
    })()`);

    let filled = await fill();
    // Un premier passage peut tomber pendant une re-hydratation : on retente.
    if (!filled?.email) {
        await sleep(1000);
        filled = await fill();
    }
    if (process.env.AIDE_DEBUG) console.log('  champs :', filled);
    if (!filled?.email) throw new Error("impossible de renseigner l'email");

    await clickText('Se connecter');
    // Le premier passage compile /api/auth cote serveur de dev : large marge.
    for (let i = 0; i < 180; i++) {
        const url = await evaluate('location.pathname');
        if (!url.startsWith('/auth')) return;
        await sleep(500);
    }
    const diagnostic = await evaluate(`({
        path: location.pathname,
        search: location.search,
        alerte: document.body.innerText.slice(0, 400),
    })`);
    throw new Error('la connexion a echoue : ' + JSON.stringify(diagnostic, null, 2));
}

// ── Programme ────────────────────────────────────────────────────────────────

async function main() {
    const filter = process.argv[2];
    const specs = filter ? SPECS.filter((s) => s.name.includes(filter)) : SPECS;
    if (!specs.length) {
        console.error(`Aucune capture ne correspond à « ${filter} ».`);
        process.exit(1);
    }

    const chrome = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
    if (!chrome) throw new Error('ni Chrome ni Edge sur ce poste');

    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aide-shots-'));
    const browser = spawn(chrome, [
        '--headless=new',
        `--remote-debugging-port=${PORT}`,
        `--user-data-dir=${profile}`,
        `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
        '--hide-scrollbars',
        '--no-first-run',
        '--force-device-scale-factor=1',
        // Un micro et une autorisation factices, pour photographier l'enregistreur
        // des listes de livres (liste-de-livres-03 a 07).
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        'about:blank',
    ], { stdio: 'ignore' });

    const failures = [];
    try {
        await connect();
        await send('Page.enable');
        await send('Runtime.enable');
        await send('Emulation.setDeviceMetricsOverride', {
            ...VIEWPORT, deviceScaleFactor: 1, mobile: false,
        });
        await signIn();
        const combien = await chargerNomsReels();
        console.log(`Connecté. ${combien} noms de membres à masquer. ${specs.length} capture(s) à prendre.\n`);

        for (const spec of specs) {
            try {
                /**
                 * Une fenetre plus haute pour les modales qui depassent.
                 *
                 * La modale d'une facture mesure plus que les 900 px de la
                 * fenetre : « Imprimer la facture » en haut et « Supprimer la
                 * facture » en bas ne tenaient pas dans la meme image, et les
                 * reperes qui les visaient tombaient hors cadrage. Plutot que
                 * de couper le guide en deux captures qui se repondent mal, on
                 * agrandit la fenetre le temps de la photo.
                 */
                await send('Emulation.setDeviceMetricsOverride', {
                    width: spec.viewport?.width ?? VIEWPORT.width,
                    height: spec.viewport?.height ?? VIEWPORT.height,
                    /**
                     * `densite` : les captures ETROITES (une colonne, pas la
                     * page). /admin/aide etire chaque image a la largeur du
                     * texte, environ 735 px : une capture de 548 px y etait
                     * agrandie, donc floue. A densite 2 elle en fait 1096, que
                     * l'ecran reduit et que le PDF imprime net.
                     */
                    deviceScaleFactor: spec.densite ?? 1,
                    mobile: false,
                });
                await goto(BASE + spec.url);
                if (spec.waitFor) await waitFor(spec.waitFor);
                await sleep(spec.sleep ?? 600);
                for (const step of spec.steps ?? []) {
                    if (step.clickText) await clickText(step.clickText);
                    if (step.clickExact) await clickText(step.clickExact, true);
                    if (step.clickSelector) await clickSelector(step.clickSelector);
                    if (step.hoverNav) await hoverNavText(step.hoverNav);
                    if (step.clickInRow) await clickInRow(step.clickInRow.cell, step.clickInRow.text, step.clickInRow.sauf);
                    if (step.typeIn) await typeIn(step.typeIn.selector, step.typeIn.value);
                    if (step.importAudio) await importFile(step.importAudio, wavMuet());
                    if (step.scrollToText) await scrollToText(step.scrollToText);
                    if (step.scrollToSelector) await scrollToSelector(step.scrollToSelector);
                    if (step.searchFor) await searchFor(step.searchFor);
                    if (step.waitFor) await waitFor(step.waitFor);
                    if (step.sleep) await sleep(step.sleep);
                }
                await forcerThemeClair();
                // Le badge « N » de `next dev`, en bas a gauche : il n'existe pas
                // en production, et une capture non cadree l'emporterait.
                await evaluate(`document.querySelectorAll('nextjs-portal').forEach((e) => e.remove())`);
                await sleep(300);
                if (spec.notesFictives) await notesFictives();
                // Juste avant la photo : apres toute la navigation, donc plus
                // rien ne peut recharger de vraies donnees par-dessus.
                await anonymiser(spec.pseudonymes ?? [], spec.prenomFictif ?? null);
                if (spec.remplacer) await remplacerTextes(spec.remplacer);
                const size = await capture(spec.name, spec.clip, spec.annotations ?? [], spec.densite ?? 1, spec.clipUnion ?? false);
                console.log(`  ✓ ${spec.name.padEnd(26)} ${String(Math.round(size / 1024)).padStart(4)} Ko   ${spec.why}`);
            } catch (error) {
                failures.push([spec.name, error.message]);
                console.log(`  ✗ ${spec.name.padEnd(26)} ${error.message}`);
            }
        }
    } finally {
        try { socket?.close(); } catch { /* déjà fermé */ }
        browser.kill();
    }

    if (failures.length) {
        console.error(`\n${failures.length} capture(s) manquée(s).`);
        process.exit(1);
    }
    console.log('\nToutes les captures sont à jour.');
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
