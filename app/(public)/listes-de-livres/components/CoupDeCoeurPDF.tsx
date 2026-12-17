// CoupDeCoeurPDF.tsx
import { Document, Page, View, Text, Image, StyleSheet, Font } from '@react-pdf/renderer';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import { multiCdCount, type PublicBook } from '@/lib/books/publicBook';
import { groupListByGenre, sectionTitle } from '@/lib/books/listGenres';
import { DEFAULT_LIST_LAYOUT, layoutLeading, type ListLayout } from '@/lib/books/listLayout';
import { parseEmphasis, stripEmphasis } from '@/lib/books/emphasis';

/**
 * Aucun mot n'est coupé en fin de ligne : un mot qui ne tient pas passe entier
 * à la ligne suivante. Sans consigne, react-pdf coupe avec les motifs anglais
 * (« simplic-ité », « sex-ualité ») ; les motifs français essayés en octobre
 * 2026 coupaient juste, mais les lecteurs malvoyants lisent mieux des mots
 * entiers (même raison pour les présentations alignées à gauche plutôt que
 * justifiées : des espaces réguliers entre les mots). Passé Text par Text
 * (`hyphenationCallback`), jamais par `Font.registerHyphenationCallback`, qui
 * vaut pour tous les PDF du site — la facture et les étiquettes comprises,
 * selon celui qui a été imprimé le premier (voir MailingLabelPDF).
 */
const noHyphenation = (word: string): string[] => [word];

/**
 * Mise en page « papier » : la liste s'imprime et se poste aux auditeurs, donc
 * chaque page économisée compte (24 pages pour ~50 titres dans la version
 * précédente, contre 12 au plus pour les listes d'origine). Elle suit la liste
 * du 12 mai 2026 : un seul corps (11 pt) — sauf la ligne éditeur / pages /
 * durée, plus petite —, la hiérarchie vient du gras et de l'alignement, un
 * paragraphe par livre (aligné à gauche, voir noHyphenation), et aucun saut de
 * page forcé : seuls les titres ne restent jamais seuls en bas de page. Les
 * présentations étant désormais résumées, la mise en page peut respirer un peu
 * (interlignes, marges et espaces entre notices élargis deux fois, en mai puis en
 * octobre 2026 ; l'auteur repris sur la dernière ligne du titre rend une partie
 * de la place).
 *
 * Depuis décembre 2026, le corps, l'interligne et les blancs entre notices et
 * genres sont réglés par les permanents (lib/books/listLayout.ts, depuis
 * l'aperçu de l'éditeur) : une seule mise en page pour toutes les listes, dont
 * les valeurs d'origine sont celles décrites ici (11 pt, 14,5 pt d'interligne).
 */
const TITLE = 16;

/** Les marges haute et basse de la page, et la hauteur de texte qu'elles laissent sur une page A4 (842 pt). */
const PAGE_MARGIN_TOP = 52;
const PAGE_MARGIN_BOTTOM = 56;
const PAGE_TEXT_HEIGHT = 842 - PAGE_MARGIN_TOP - PAGE_MARGIN_BOTTOM;

/** Le blanc au-dessus et au-dessous de l'encadré — gardé quand il n'y a pas d'encadré (noticeSpace). */
const NOTICE_MARGIN_TOP = 16;
const NOTICE_MARGIN_BOTTOM = 12;

/** Le premier genre, 3 pt sous l'espace avant les autres : 18 pt pour les 21 d'origine. */
const FIRST_GENRE_OFFSET = 3;

// Les polices intégrées de react-pdf (Times-Roman…) ne couvrent que le latin
// occidental : le « ł » d'un auteur polonais sortait en signe illisible. Liberation
// Serif (OFL, public/fonts) a les mêmes chasses que Times et couvre le latin étendu.
const SERIF = 'Liberation Serif';
Font.register({
    family: SERIF,
    fonts: [
        { src: '/fonts/LiberationSerif-Regular.ttf' },
        { src: '/fonts/LiberationSerif-Bold.ttf', fontWeight: 'bold' },
        // Pour le sous-titre d'un livre et sa note propre à la liste, les seuls textes en italique.
        { src: '/fonts/LiberationSerif-Italic.ttf', fontStyle: 'italic' },
    ],
});

// Même fichier que la facture (BillPDF) : fond blanc opaque, volontairement léger
// (voir là-bas : l'ancien, quatre fois plus lourd, sortait tronqué à l'impression).
const LOGO_SRC = '/eca_logo_facture.png';
const LOGO_WIDTH = 92;
const LOGO_RATIO = 750 / 381;

const makeStyles = (layout: ListLayout) => {
    const BODY = layout.bodySize;
    // La ligne éditeur / pages / durée et le numéro de page, deux points sous le texte.
    const META = BODY - 2;
    // Interligne en points, posé texte par texte (un lineHeight sur <Page>
    // fait disparaître, sans erreur, le numéro de page — Text à `render` — et un
    // coefficient posé sur un Text est multiplié par un corps que react-pdf choisit seul).
    const leading = layoutLeading(layout);
    const LEADING = `${leading}pt`;
    // Chasse de l'espace de Liberation Serif (250/1000 cadratin, comme Times) : l'écart
    // entre deux mots d'un titre, posé mot à mot (voir BookEntry).
    const WORD_SPACE = BODY * 0.25;
    const rule = layout.genreSeparator === 'rule';
    // Le blanc sous la dernière notice d'un genre (NoticeGap), avant le genre suivant.
    // D'ordinaire celui d'entre deux livres, et le titre du genre n'ajoute que la
    // différence (sans trait ; avec, voir genreRule). Un espace avant un genre plus
    // petit que celui entre deux livres (permis depuis décembre 2026, pour qu'on
    // puisse tout essayer) raccourcit ce blanc-là : tout l'espace, sans trait ; la
    // moitié, avec, l'autre moitié sous le trait.
    const lastGap =
        layout.spaceBeforeGenre >= layout.spaceBetweenBooks
            ? layout.spaceBetweenBooks
            : rule
              ? layout.spaceBeforeGenre / 2
              : layout.spaceBeforeGenre;
    const beforeGenre = Math.max(0, layout.spaceBeforeGenre - lastGap);
    return StyleSheet.create({
        page: { paddingTop: PAGE_MARGIN_TOP, paddingBottom: PAGE_MARGIN_BOTTOM, paddingHorizontal: 60, fontFamily: SERIF, fontSize: BODY, color: '#000000' },

        header: { flexDirection: 'row', alignItems: 'center' },
        logo: { width: LOGO_WIDTH, height: LOGO_WIDTH / LOGO_RATIO },
        headerText: { flex: 1, paddingLeft: 14, paddingRight: LOGO_WIDTH, alignItems: 'center' },
        title: { fontWeight: 'bold', fontSize: TITLE, textAlign: 'center', lineHeight: '19pt' },
        // La description sous l'encadré, sur toute la largeur du texte (décembre 2026).
        // Posée à côté du titre, entre le logo et la marge (~280 pt), elle doublait son
        // nombre de lignes et serrait l'en-tête contre l'encadré. Elle vient après lui :
        // l'encadré ne change jamais, comme le logo, alors que la description présente
        // les livres de cette liste-ci — elle mène aux notices.
        // Du même corps qu'une présentation de livre, elle se lisait comme une notice de
        // plus (l'hommage de la liste du 20 octobre 2026) : deux points au-dessus du texte
        // (13 pt pour 11), sous le titre (16), sur une mesure resserrée, puis un trait court qui ferme
        // l'introduction avant le premier titre de genre. Ni italique (le sous-titre et
        // la note d'un livre), ni gras (titres), ni cadre (l'encadré juste au-dessus).
        subtitle: { textAlign: 'center', fontSize: BODY + 2, marginTop: 6, marginBottom: 0, marginHorizontal: 40, lineHeight: `${leading + 3}pt` },
        subtitleRule: { alignSelf: 'center', width: 60, borderTopWidth: 0.75, borderColor: '#000000', marginTop: 14, marginBottom: 6 },
        notice: { borderWidth: 0.75, borderColor: '#000000', paddingVertical: 7, paddingHorizontal: 12, marginTop: NOTICE_MARGIN_TOP, marginBottom: NOTICE_MARGIN_BOTTOM, textAlign: 'center', lineHeight: LEADING },
        // Sans encadré (rien à y imprimer), le blanc qui l'entourait reste : l'en-tête
        // (logo, titre) ne vient pas buter contre la description ou le premier genre.
        noticeSpace: { height: NOTICE_MARGIN_TOP + NOTICE_MARGIN_BOTTOM },

        // Avant un genre : à l'origine 6 pt, plus les 15 de NoticeGap — 21 pt, assez pour
        // voir une section finir sans laisser un trou (33 pt jusqu'en décembre 2026).
        genreTitle: { fontWeight: 'bold', textAlign: 'center', marginTop: rule ? 0 : beforeGenre, marginBottom: layout.spaceAfterGenre, lineHeight: LEADING },
        // Le premier genre suit l'encadré ou l'introduction, pas un autre genre, et
        // n'a jamais de trait (l'introduction a déjà le sien). Il suit pourtant le
        // réglage « Espace avant un genre », point pour point (décembre 2026 : resté
        // fixe, il ne bougeait pas quand on réglait l'espace, et c'est lui qu'on voit
        // en premier) — avec 3 pt de moins, pour garder ses 18 pt d'origine.
        genreTitleFirst: { marginTop: Math.max(0, layout.spaceBeforeGenre - FIRST_GENRE_OFFSET) },
        // Le trait court entre deux genres, au milieu du blanc qui les sépare : la moitié
        // de l'espace choisi sous lui, l'autre au-dessus (le blanc sous la notice d'avant
        // compris). Quand ce blanc-là dépasse déjà la moitié, le trait se pose juste dessous.
        genreRule: { alignSelf: 'center', width: 60, borderTopWidth: 0.75, borderColor: '#000000', marginTop: Math.max(0, layout.spaceBeforeGenre / 2 - lastGap), marginBottom: layout.spaceBeforeGenre / 2 },

        // L'espace sous une notice : une vue à part, jamais une marge basse (voir NoticeGap).
        noticeGap: { height: layout.spaceBetweenBooks },
        // La même, sous la dernière notice d'un genre suivi d'un autre (voir lastGap).
        noticeGapBeforeGenre: { height: lastGap },
        // Le titre posé mot à mot dans une rangée qui passe à la ligne (flexWrap), puis
        // l'auteur : l'auteur se range ainsi au bout de la DERNIÈRE ligne du titre,
        // calé à droite, et ne prend une ligne à lui que s'il n'y tient pas. Un titre
        // d'un seul Text occupait toute la largeur dès qu'il passait à la ligne, et
        // l'auteur tombait toujours en dessous.
        bookHead: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 3 },
        titleWord: { fontWeight: 'bold', lineHeight: LEADING, marginRight: WORD_SPACE },
        titleLastWord: { fontWeight: 'bold', lineHeight: LEADING },
        // marginLeft auto : l'auteur est poussé au bout de sa ligne, qu'il la partage
        // avec le titre ou non.
        author: { fontWeight: 'bold', marginLeft: 'auto', paddingLeft: 12, textAlign: 'right', lineHeight: LEADING },
        // Le sous-titre, sur sa ligne sous le titre, comme dans la fiche du livre sur le
        // site (BookModal). Imprimé depuis décembre 2026 — « Louisiane, tome 4 » ou
        // « Journal d'un amour en deuil » disent ce que le titre tait. En romain du
        // corps du texte, il se lisait comme la première ligne de la présentation :
        // en italique, un point plus petit et collé au titre (la marge sous le titre
        // reprise), il se range avec lui. La note de la liste, l'autre italique, ne
        // s'y confond pas : elle est au corps du texte, et à l'autre bout de la notice.
        bookSubtitle: { fontStyle: 'italic', fontSize: BODY - 1, lineHeight: `${layoutLeading(layout, BODY - 1)}pt`, marginTop: -3, marginBottom: 3 },
        // La ligne éditeur / année / pages / durée se lit avant le résumé, sous le
        // titre : on sait de quoi il s'agit (et combien ça dure) avant de lire.
        meta: { fontSize: META, lineHeight: `${layoutLeading(layout, META)}pt`, marginBottom: 4 },
        // L'alignement choisi (À gauche d'origine, voir noHyphenation) ne touche que la
        // présentation et la note qui la suit : titre, auteur et genres gardent leur place.
        bookDesc: { lineHeight: LEADING, textAlign: layout.descriptionAlign },
        // La note de la liste, en italique juste après la présentation.
        bookNote: { fontStyle: 'italic', lineHeight: LEADING, marginTop: 2, textAlign: layout.descriptionAlign },
        // Le gras et l'italique saisis dans la présentation (lib/books/emphasis.ts).
        emphasisBold: { fontWeight: 'bold' },
        emphasisItalic: { fontStyle: 'italic' },
        // La même, dans le texte d'une présentation coupée (voir BookEntry).
        bookNoteInline: { fontStyle: 'italic' },

        contact: { textAlign: 'center', marginTop: 22, lineHeight: LEADING },
        footer: { position: 'absolute', bottom: 20, left: 0, right: 0 },
        pageNumber: { fontFamily: SERIF, fontSize: META, textAlign: 'center' },
    });
};

type Styles = ReturnType<typeof makeStyles>;

// Espace insécable : « 11 h 53 » ou « 381 p. » ne se coupent jamais en fin de ligne.
const NBSP = ' ';

/**
 * Le texte saisi au catalogue, remis au propre pour l'impression seulement — la
 * fiche du livre n'est pas touchée (relu en décembre 2026, sur une liste de 51
 * titres) :
 * - les espaces doublées s'élargissaient en trous (« Voici  l'histoire ») ;
 * - les espaces autour d'un retour à la ligne commençaient la ligne suivante ;
 * - l'accent grave tapé pour une apostrophe (« d`une ») devient ’ ;
 * - les guillemets droits, souvent saisis avec une espace dedans (« " Lily " »),
 *   laissaient un guillemet seul en tête de ligne : voir frenchQuotes.
 */
const cleanText = (text: string) =>
    frenchQuotes(
        text
            .trim()
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n[ \t]+/g, '\n')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/(\p{L})`(?=\p{L})/gu, '$1’'),
    );

const WORDLIKE = /[\p{L}\p{N}«“'’(]/u;

/**
 * Les guillemets droits en « » à espaces insécables, “ ” pour une citation dans
 * une citation (« … cette "maison" qu'ils fréquentent… » : alterner bêtement
 * ouvrait là où il fallait fermer). Chaque guillemet est lu à ses voisins : collé
 * au mot qui suit, il ouvre ; collé à ce qui précède, il ferme ; entre deux
 * espaces (« " Lily " »), il ouvre s'il n'y a rien d'ouvert, et ferme sinon. Si
 * la lecture ne retombe pas juste — une fermeture sans ouverture, une ouverture
 * jamais fermée —, le texte reste tel qu'il a été saisi : on ne devine pas.
 */
const frenchQuotes = (text: string) => {
    if (!text.includes('"')) return text;
    let out = '';
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch !== '"') {
            out += ch;
            continue;
        }
        const before = text[i - 1];
        const after = text[i + 1];
        const spaceBefore = before === undefined || /[\s([]/.test(before);
        const wordAfter = after !== undefined && WORDLIKE.test(after);
        const opens = spaceBefore && wordAfter ? true : !spaceBefore ? false : depth === 0;
        if (opens) {
            out += depth === 0 ? `«${NBSP}` : '“';
            depth++;
            while (text[i + 1] === ' ' || text[i + 1] === '\t') i++;
        } else {
            if (depth === 0) return text;
            depth--;
            out = out.replace(/[ \t]+$/, '') + (depth === 0 ? `${NBSP}»` : '”');
        }
    }
    return depth === 0 ? out : text;
};

/** « Éditions Hermann, 2011, 381 p., durée d'écoute : 11 h 53, 2 CD » — vide si rien n'est connu. */
const formatBookMeta = (book: PublicBook) => {
    const parts: string[] = [];
    // Trimmé : « Gallimard , 2026 » quand l'éditeur a été saisi avec une espace finale.
    const publisher = book.publisher && cleanText(book.publisher);
    if (publisher) parts.push(publisher);
    // `publishedDate` arrive en chaîne ISO une fois passé par le JSON de l'API.
    if (book.publishedDate) {
        const year = new Date(book.publishedDate).getUTCFullYear();
        if (Number.isFinite(year)) parts.push(String(year));
    }
    if (book.pageCount) parts.push(`${book.pageCount}${NBSP}p.`);
    if (book.readingDurationMinutes) {
        const h = Math.floor(book.readingDurationMinutes / 60);
        const min = String(book.readingDurationMinutes % 60).padStart(2, '0');
        parts.push(`durée d'écoute${NBSP}: ${h}${NBSP}h${NBSP}${min}`);
    }
    // Juste après la durée : un enregistrement de plusieurs CD coûte plus cher
    // (3 € par CD, lib/pricing.ts), le lecteur le sait avant de demander.
    const cds = multiCdCount(book);
    if (cds) parts.push(`${cds}${NBSP}CD`);
    return parts.join(', ');
};

// Pas de guillemets autour des présentations pour l'instant. Beaucoup de celles
// saisies sur le site portent déjà les leurs : on les retire quand elles ouvrent
// ET ferment la présentation, pour que toutes s'impriment pareil — les droits aussi,
// passés en « » par cleanText.
const unquoted = (description: string) => {
    const text = cleanText(description);
    return /^«/.test(text) && /»$/.test(text)
        ? text.replace(/^(?:«\s*)+/, '').replace(/(?:\s*»)+$/, '')
        : text;
};

type ListEntry = CoupDeCoeur['books'][number];

/**
 * Une présentation longue continue sur la page suivante plutôt que d'emporter
 * toute sa notice et de laisser un blanc en bas de page (demandé en décembre
 * 2026). Une notice courte reste d'un seul tenant : la couper ne gagnerait que
 * quelques lignes.
 *
 * Coupée, la notice est posée à plat dans la page — la tête (titre de genre,
 * titre, auteur, sous-titre, ligne éditeur) insécable, puis la présentation,
 * note comprise, en texte libre — et non dans une vue : react-pdf ne respecte minPresenceAhead
 * que sur un enfant direct de la page (sur le premier enfant d'une vue, il juge
 * qu'un saut « n'améliore rien », essayé). La tête exige ainsi deux lignes de
 * présentation sous elle, sinon elle passe à la page suivante : un titre ne
 * reste jamais seul en bas de page. La présentation se coupe avec au moins deux
 * lignes de chaque côté (orphans / widows, 2 par défaut) ; d'où le seuil, plus
 * de quatre lignes (~95 signes chacune), pour qu'elle ait toujours de quoi se
 * couper — une présentation de trois lignes passerait entière à la page
 * suivante et laisserait la tête seule.
 *
 * Réglable depuis décembre 2026 (« Couper les présentations longues entre deux
 * pages », lib/books/listLayout.ts) : décochée, aucune notice ne se coupe —
 * plus de pages, mais chaque notice se lit d'un seul tenant. Le seuil reste
 * quand elle est cochée, pour la même raison.
 */
/** Ce que les notices lisent de la mise en page : ses styles, et ce qui en découle. */
interface PdfLayout {
    s: Styles;
    /** Le seuil ci-dessus : 400 signes à 11 pt, ~95 par ligne — moins par ligne quand le corps grossit. */
    splitMinChars: number;
    /** Deux lignes de présentation (l'interligne), plus une marge d'arrondi : 30 pt à l'origine. */
    headMinPresenceAhead: number;
    genreRule: boolean;
    /** Faux : aucune présentation ne se coupe, chaque notice d'un seul tenant (réglage « Couper les présentations longues… »). */
    splitLongDescriptions: boolean;
    /** Au-delà, une notice ne tient pas sur une page : elle se coupe même quand le réglage dit non (voir splitsAcrossPages). */
    wholeMaxChars: number;
}

const makePdfLayout = (layout: ListLayout): PdfLayout => ({
    s: makeStyles(layout),
    splitMinChars: Math.round((400 * 11) / layout.bodySize),
    headMinPresenceAhead: 2 * layoutLeading(layout) + 1,
    genreRule: layout.genreSeparator === 'rule',
    splitLongDescriptions: layout.splitLongDescriptions,
    wholeMaxChars: Math.floor(((PAGE_TEXT_HEIGHT - 4 * layoutLeading(layout)) / layoutLeading(layout)) * ((95 * 11) / layout.bodySize) * 0.85),
});

/**
 * Réglage décoché, une notice plus haute qu'une page se coupe quand même :
 * d'un seul tenant (wrap={false}), react-pdf ne la repousse pas, il la pose
 * par-dessus la notice d'avant (essayé en décembre 2026 : « Je, François
 * Villon », 6 646 signes, imprimé sur la fin de « Je suis drôle »). Le seuil
 * compte les lignes d'une page moins la tête (quatre interlignes), ~95 signes
 * par ligne à 11 pt, et 15 % de marge pour les paragraphes qui finissent en
 * ligne courte : ~3 800 signes à l'origine, une trentaine de livres du catalogue.
 * Mesurée sans les marques de gras et d'italique, qui ne s'impriment pas.
 */
const splitsAcrossPages = ({ book }: ListEntry, { splitMinChars, splitLongDescriptions, wholeMaxChars }: PdfLayout) => {
    const length = stripEmphasis(book.description ?? '').length;
    return length >= splitMinChars && (splitLongDescriptions || length > wholeMaxChars);
};

/**
 * La présentation, son gras et son italique en Text imbriqués. Passée par
 * cleanText, unquoted et bindPunctuation d'abord : les marques ne gênent ni les
 * guillemets ni les espaces insécables, et sont lues sur le texte final. Ni
 * gras-italique (pas de police pour lui) ni imbrication : emphasis.ts n'en
 * produit pas.
 */
const emphasized = (text: string, s: Styles) =>
    parseEmphasis(text).map((segment, i) =>
        segment.bold ? (
            <Text key={i} style={s.emphasisBold}>{segment.text}</Text>
        ) : segment.italic ? (
            <Text key={i} style={s.emphasisItalic}>{segment.text}</Text>
        ) : (
            segment.text
        ),
    );

/**
 * La ponctuation haute (« ? », « ! », « : », « ; ») et le guillemet fermant ne
 * commencent jamais une ligne, le guillemet ouvrant n'en finit jamais une : leur
 * espace devient insécable. Sans cela, react-pdf coupe volontiers devant « ? »
 * ou « : » (essayé en octobre 2026). Pour tout texte imprimé : présentations,
 * titre et description de la liste, message aux adhérents, titres des livres.
 */
const bindPunctuation = (text: string) =>
    text
        .replace(/[ \t]+(?=[?!:;»])/g, NBSP)
        .replace(/«[ \t]+/g, `«${NBSP}`);

/**
 * Les mots du titre, un par élément de la rangée. Coupés aux seules espaces
 * ordinaires : une espace insécable (saisie, ou posée par bindPunctuation) lie
 * ses deux mots.
 */
const titleWords = (title: string) => bindPunctuation(cleanText(title)).split(/[ \t\r\n]+/);

/**
 * Destination nommée d'une notice, pour l'aperçu de l'éditeur
 * (app/admin/listes-de-livres/components/pdf-preview-pane.tsx) : pdf.js y lit
 * la page et la hauteur où chaque livre commence. Invisible, et posée
 * seulement à sa demande (`anchors`) : l'impression et le site n'en ont pas.
 *
 * Toujours sur une vue posée directement dans la page (celle qui porte aussi le
 * titre de genre du premier livre) : react-pdf note la hauteur d'une vue
 * imbriquée par rapport à sa vue parente, et des notices tombaient toutes à la
 * même hauteur, quelle que soit leur place sur la page — l'aperçu remontait
 * d'un coup puis redescendait en passant d'un genre au suivant.
 */
export const bookAnchorId = (bookId: number) => `livre-${bookId}`;

const GenreTitle = ({ genre, first, p }: { genre: string; first: boolean; p: PdfLayout }) => (
    <>
        {/* Dans la vue du premier livre, comme le titre : le trait ne reste jamais seul en bas de page. */}
        {p.genreRule && !first && <View style={p.s.genreRule} />}
        <Text style={first ? [p.s.genreTitle, p.s.genreTitleFirst] : p.s.genreTitle} hyphenationCallback={noHyphenation}>{genre}</Text>
    </>
);

// Sans la ponctuation laissée en fin de saisie (« Hors série, »).
const cleanSubtitle = (subtitle: string | null) => subtitle && cleanText(subtitle).replace(/[\s,;:]+$/, '');

/** Titre, auteur, sous-titre et ligne éditeur / pages / durée. */
const BookHead = ({ book, s }: { book: ListEntry['book']; s: Styles }) => {
    const meta = formatBookMeta(book);
    const words = titleWords(book.title);
    const subtitle = cleanSubtitle(book.subtitle);
    return (
        <>
            <View style={s.bookHead}>
                {words.map((word, i) => (
                    <Text
                        key={i}
                        style={i === words.length - 1 ? s.titleLastWord : s.titleWord}
                        hyphenationCallback={noHyphenation}
                    >
                        {word}
                    </Text>
                ))}
                <Text style={s.author} hyphenationCallback={noHyphenation}>{bindPunctuation(cleanText(book.author))}</Text>
            </View>
            {subtitle && <Text style={s.bookSubtitle} hyphenationCallback={noHyphenation}>{bindPunctuation(subtitle)}</Text>}
            {meta && <Text style={s.meta} hyphenationCallback={noHyphenation}>{meta}</Text>}
        </>
    );
};

/**
 * L'espace qui suit une notice. react-pdf compte la marge basse d'un élément
 * dans la place qu'il lui faut : une présentation qui tenait juste en bas de
 * page, mais pas sa marge, partait entière à la page suivante — et laissait sa
 * tête seule en bas de page (« Mémé Anna », décembre 2026, à 3 pt du bas). Une
 * vue à part, elle, déborde sans rien emporter.
 */
const NoticeGap = ({ s, beforeGenre }: { s: Styles; beforeGenre: boolean }) => <View style={beforeGenre ? s.noticeGapBeforeGenre : s.noticeGap} />;

/**
 * Une notice, précédée du titre de son genre si c'est la première : le titre de
 * genre ne se sépare jamais du premier livre. D'un seul tenant, ou coupée entre
 * deux pages si sa présentation est longue (splitsAcrossPages).
 */
const BookEntry = ({
    entry,
    genre,
    firstGenre = false,
    beforeGenre = false,
    anchors,
    p,
}: {
    entry: ListEntry;
    genre?: string;
    firstGenre?: boolean;
    /** La dernière notice d'un genre suivi d'un autre : le blanc qui la suit est celui d'avant un genre. */
    beforeGenre?: boolean;
    anchors: boolean;
    p: PdfLayout;
}) => {
    const { s } = p;
    const { book, note } = entry;
    const id = anchors ? bookAnchorId(book.id) : undefined;
    const description = book.description && bindPunctuation(unquoted(book.description));
    const noteText = note && bindPunctuation(cleanText(note));

    if (!splitsAcrossPages(entry, p)) {
        return (
            <>
                <View wrap={false} id={id}>
                    {genre && <GenreTitle genre={genre} first={firstGenre} p={p} />}
                    <BookHead book={book} s={s} />
                    {description && <Text style={s.bookDesc} hyphenationCallback={noHyphenation}>{emphasized(description, s)}</Text>}
                    {noteText && <Text style={s.bookNote} hyphenationCallback={noHyphenation}>{noteText}</Text>}
                </View>
                <NoticeGap s={s} beforeGenre={beforeGenre} />
            </>
        );
    }

    // À plat dans la page, pas dans une vue : voir splitsAcrossPages. La note est
    // la dernière ligne de la présentation, pas un texte à elle : séparée, elle
    // passait seule en tête de la page suivante quand la présentation finissait
    // en bas de page ; dedans, la fin de texte minimale (widows) compte ses
    // lignes et une de présentation, pour qu'elle n'en parte jamais seule.
    const widows = noteText ? noteText.split('\n').length + 1 : 2;
    return (
        <>
            <View wrap={false} minPresenceAhead={p.headMinPresenceAhead} id={id}>
                {genre && <GenreTitle genre={genre} first={firstGenre} p={p} />}
                <BookHead book={book} s={s} />
            </View>
            <Text style={s.bookDesc} widows={Math.max(2, widows)} hyphenationCallback={noHyphenation}>
                {description && emphasized(description, s)}
                {noteText && <Text style={s.bookNoteInline}>{`\n${noteText}`}</Text>}
            </Text>
            <NoticeGap s={s} beforeGenre={beforeGenre} />
        </>
    );
};

/**
 * L'encadré : le message de l'ECA, puis la fin de liste (« Adressez vos
 * demandes… »), pour qu'on ait le numéro sans chercher la dernière page. Les
 * deux textes viennent de la mise en page commune (lib/books/listLayout.ts),
 * réglée par les permanents ; un message vidé laisse le seul contact, un contact
 * imprimé à la fin seulement (contactAtTop) laisse le seul message. Vide des
 * deux, l'encadré ne s'imprime pas, plutôt qu'un cadre vide en tête de liste ;
 * le blanc qui l'entourait reste (noticeSpace).
 * Ni l'un ni l'autre ne dépend de la liste : sa note à elle, c'est la description.
 */
const noticeText = (layout: ListLayout) =>
    [layout.noticeText, layout.contactAtTop ? layout.contactText : '']
        .map((text) => cleanText(text))
        .filter(Boolean)
        .join('\n');

export const CoupDeCoeurPDF = ({
    content,
    logoSrc = LOGO_SRC,
    anchors = false,
    layout = DEFAULT_LIST_LAYOUT,
}: {
    content: CoupDeCoeur[];
    logoSrc?: string;
    /** Une destination nommée par notice (bookAnchorId) — l'aperçu de l'éditeur seulement. */
    anchors?: boolean;
    /** La mise en page commune des listes (lib/books/listLayout.ts). */
    layout?: ListLayout;
}) => {
    const cdc = content[0];
    if (!cdc) return null;
    const p = makePdfLayout(layout);
    const { s } = p;
    const groups = groupListByGenre(cdc.books);
    const notice = noticeText(layout);

    return (
        <Document title={`Liste de livres — ${cdc.title}`} language="fr-FR">
            <Page size="A4" style={s.page} wrap>
                {/* Pied de page : vue absolue fixée en bas, le Text numéroté dedans — un
                    Text `render` posé directement en absolu n'était pas calé en bas. */}
                <View style={s.footer} fixed>
                    <Text style={s.pageNumber} render={({ pageNumber }) => `${pageNumber}`} />
                </View>

                <View style={s.header}>
                    {/* jsx-a11y voit un <img> ; l'Image de react-pdf n'a pas d'attribut alt. */}
                    {/* eslint-disable-next-line jsx-a11y/alt-text */}
                    <Image src={logoSrc} style={s.logo} />
                    <View style={s.headerText}>
                        <Text style={s.title} hyphenationCallback={noHyphenation}>{bindPunctuation(cdc.title)}</Text>
                    </View>
                </View>

                {notice ? (
                    <Text style={s.notice} hyphenationCallback={noHyphenation}>{bindPunctuation(notice)}</Text>
                ) : (
                    <View style={s.noticeSpace} />
                )}

                {cdc.description && <Text style={s.subtitle} hyphenationCallback={noHyphenation}>{bindPunctuation(cleanText(cdc.description))}</Text>}
                {cdc.description && <View style={s.subtitleRule} />}

                {groups.flatMap(([genre, entries], g) =>
                    entries.map((entry, i) => (
                        <BookEntry
                            key={entry.book.id}
                            entry={entry}
                            genre={i === 0 ? sectionTitle(genre, cdc.featuredTitle) : undefined}
                            firstGenre={g === 0}
                            beforeGenre={i === entries.length - 1 && g < groups.length - 1}
                            anchors={anchors}
                            p={p}
                        />
                    )),
                )}

                {layout.contactAtEnd && (
                    <Text style={s.contact} hyphenationCallback={noHyphenation}>
                        {bindPunctuation(cleanText(layout.contactText))}
                    </Text>
                )}

            </Page>
        </Document>
    );
};
