// CoupDeCoeurPDF.tsx
import { Document, Page, View, Text, Image, StyleSheet, Font } from '@react-pdf/renderer';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import type { PublicBook } from '@/lib/books/publicBook';
import { groupListByGenre } from '@/lib/books/listGenres';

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
 */
const BODY = 11;
const META = 9;
const TITLE = 16;
// Interligne en points, posé texte par texte (un lineHeight sur <Page>
// fait disparaître, sans erreur, le numéro de page — Text à `render` — et un
// coefficient posé sur un Text est multiplié par un corps que react-pdf choisit seul).
const LEADING = '14.5pt';
// Chasse de l'espace de Liberation Serif (250/1000 cadratin, comme Times) : l'écart
// entre deux mots d'un titre, posé mot à mot (voir BookEntry).
const WORD_SPACE = BODY * 0.25;
// Les points entre deux genres (voir sectionDots) : diamètre et écart, en points.
const SECTION_DOT = 2;
const SECTION_DOT_GAP = 6;
const SECTION_DOT_COUNT = 9;

// Les polices intégrées de react-pdf (Times-Roman…) ne couvrent que le latin
// occidental : le « ł » d'un auteur polonais sortait en signe illisible. Liberation
// Serif (OFL, public/fonts) a les mêmes chasses que Times et couvre le latin étendu.
const SERIF = 'Liberation Serif';
Font.register({
    family: SERIF,
    fonts: [
        { src: '/fonts/LiberationSerif-Regular.ttf' },
        { src: '/fonts/LiberationSerif-Bold.ttf', fontWeight: 'bold' },
        // Pour la note d'un livre propre à la liste, seul texte en italique.
        { src: '/fonts/LiberationSerif-Italic.ttf', fontStyle: 'italic' },
    ],
});

// Même fichier que la facture (BillPDF) : fond blanc opaque, volontairement léger
// (voir là-bas : l'ancien, quatre fois plus lourd, sortait tronqué à l'impression).
const LOGO_SRC = '/eca_logo_facture.png';
const LOGO_WIDTH = 92;
const LOGO_RATIO = 750 / 381;

const s = StyleSheet.create({
    page: { paddingTop: 52, paddingBottom: 56, paddingHorizontal: 60, fontFamily: SERIF, fontSize: BODY, color: '#000000' },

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
    // plus (l'hommage de la liste du 20 octobre 2026) : 13 pt, entre le texte (11) et
    // le titre (16), sur une mesure resserrée, puis un trait court qui ferme
    // l'introduction avant le premier titre de genre. Ni italique (la note d'un
    // livre), ni gras (titres), ni cadre (l'encadré juste au-dessus).
    subtitle: { textAlign: 'center', fontSize: 13, marginTop: 6, marginBottom: 0, marginHorizontal: 40, lineHeight: '17.5pt' },
    subtitleRule: { alignSelf: 'center', width: 60, borderTopWidth: 0.75, borderColor: '#000000', marginTop: 14, marginBottom: 6 },
    notice: { borderWidth: 0.75, borderColor: '#000000', paddingVertical: 7, paddingHorizontal: 12, marginTop: 16, marginBottom: 12, textAlign: 'center', lineHeight: LEADING },

    // Entre deux genres, une ligne courte de points : l'œil voit une section finir
    // avant de lire le genre suivant (décembre 2026). Elle remplace l'espace seul
    // (33 pt avant le titre, 10 sous lui), qui prenait de la place aux livres sans
    // rien marquer. Les points sont à égale distance, à l'œil, de la fin du genre et
    // du titre suivant : ~14 pt de blanc de chaque côté, mesurés sur la page rendue.
    // D'où une marge haute négative : les 15 pt de NoticeGap, plus le jambage et
    // l'interligne de la dernière ligne, laissaient ~18 pt au-dessus contre ~10 sous
    // eux (12 pt de marge, plus le haut de la ligne du titre). Puis 6 pt sous le
    // titre. Des points plutôt qu'un trait, pour séparer sans trancher ; le
    // trait plein reste celui qui ferme l'introduction (subtitleRule). Des points
    // ronds dessinés un à un, pas une bordure `dotted` : react-pdf y fixe l'écart à
    // 1,2 fois l'épaisseur, et les points, carrés et serrés, faisaient une ligne
    // grise. Le premier genre suit l'introduction ou l'encadré et garde sa marge haute.
    genreTitle: { fontWeight: 'bold', textAlign: 'center', marginBottom: 6, lineHeight: LEADING },
    genreTitleFirst: { marginTop: 18 },
    sectionDots: { flexDirection: 'row', justifyContent: 'center', marginTop: -3.5, marginBottom: 12 },
    sectionDot: { width: SECTION_DOT, height: SECTION_DOT, borderRadius: SECTION_DOT / 2, backgroundColor: '#000000', marginHorizontal: SECTION_DOT_GAP / 2 },

    // L'espace sous une notice : une vue à part, jamais une marge basse (voir NoticeGap).
    noticeGap: { height: 15 },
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
    // Le sous-titre, en romain sur sa ligne, sous le titre : comme dans la fiche du
    // livre sur le site (BookModal). Imprimé depuis décembre 2026 — « Louisiane,
    // tome 4 » ou « Journal d'un amour en deuil » disent ce que le titre tait.
    bookSubtitle: { lineHeight: LEADING, marginTop: -1, marginBottom: 3 },
    // La ligne éditeur / année / pages / durée se lit avant le résumé, sous le
    // titre : on sait de quoi il s'agit (et combien ça dure) avant de lire.
    meta: { fontSize: META, lineHeight: '12pt', marginBottom: 4 },
    bookDesc: { lineHeight: LEADING },
    // La note de la liste, en italique juste après la présentation.
    bookNote: { fontStyle: 'italic', lineHeight: LEADING, marginTop: 2 },
    // La même, dans le texte d'une présentation coupée (voir BookEntry).
    bookNoteInline: { fontStyle: 'italic' },

    contact: { textAlign: 'center', marginTop: 22, lineHeight: LEADING },
    footer: { position: 'absolute', bottom: 20, left: 0, right: 0 },
    pageNumber: { fontFamily: SERIF, fontSize: META, textAlign: 'center' },
});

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

/** « Éditions Hermann, 2011, 381 p., durée d'écoute : 11 h 53 » — vide si rien n'est connu. */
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
 */
const SPLIT_MIN_CHARS = 400;
const splitsAcrossPages = ({ book }: ListEntry) => (book.description?.length ?? 0) >= SPLIT_MIN_CHARS;
// Deux lignes de présentation (LEADING), plus une marge d'arrondi.
const HEAD_MIN_PRESENCE_AHEAD = 30;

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

/**
 * Le titre d'un genre, précédé du trait qui ferme le genre d'avant (sauf pour le
 * premier). Le trait est posé avec le titre, dans la même vue insécable que le
 * premier livre, plutôt qu'à la fin de la section : seul, il pouvait rester en
 * bas d'une page ou ouvrir la suivante sans rien sous lui.
 */
const GenreTitle = ({ genre, first }: { genre: string; first: boolean }) => (
    <>
        {!first && (
            <View style={s.sectionDots}>
                {Array.from({ length: SECTION_DOT_COUNT }, (_, i) => <View key={i} style={s.sectionDot} />)}
            </View>
        )}
        <Text style={first ? [s.genreTitle, s.genreTitleFirst] : s.genreTitle} hyphenationCallback={noHyphenation}>
            {genre}
        </Text>
    </>
);

// Sans la ponctuation laissée en fin de saisie (« Hors série, »).
const cleanSubtitle = (subtitle: string | null) => subtitle && cleanText(subtitle).replace(/[\s,;:]+$/, '');

/** Titre, auteur, sous-titre et ligne éditeur / pages / durée. */
const BookHead = ({ book }: { book: ListEntry['book'] }) => {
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
const NoticeGap = () => <View style={s.noticeGap} />;

/**
 * Une notice, précédée du titre de son genre si c'est la première : le titre de
 * genre ne se sépare jamais du premier livre. D'un seul tenant, ou coupée entre
 * deux pages si sa présentation est longue (splitsAcrossPages).
 */
const BookEntry = ({ entry, genre, firstGenre = false, anchors }: { entry: ListEntry; genre?: string; firstGenre?: boolean; anchors: boolean }) => {
    const { book, note } = entry;
    const id = anchors ? bookAnchorId(book.id) : undefined;
    const description = book.description && bindPunctuation(unquoted(book.description));
    const noteText = note && bindPunctuation(cleanText(note));

    if (!splitsAcrossPages(entry)) {
        return (
            <>
                <View wrap={false} id={id}>
                    {genre && <GenreTitle genre={genre} first={firstGenre} />}
                    <BookHead book={book} />
                    {description && <Text style={s.bookDesc} hyphenationCallback={noHyphenation}>{description}</Text>}
                    {noteText && <Text style={s.bookNote} hyphenationCallback={noHyphenation}>{noteText}</Text>}
                </View>
                <NoticeGap />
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
            <View wrap={false} minPresenceAhead={HEAD_MIN_PRESENCE_AHEAD} id={id}>
                {genre && <GenreTitle genre={genre} first={firstGenre} />}
                <BookHead book={book} />
            </View>
            <Text style={s.bookDesc} widows={Math.max(2, widows)} hyphenationCallback={noHyphenation}>
                {description}
                {noteText && <Text style={s.bookNoteInline}>{`\n${noteText}`}</Text>}
            </Text>
            <NoticeGap />
        </>
    );
};

// Fin de liste, coupée en trois lignes comme demandé par l'ECA.
const CONTACT = "Adressez vos demandes par courrier ou par téléphone\nau 01 88 32 31 47 ou 48 (en indiquant votre nom)\nou par mail à ecapermanence@gmail.com";

// Message fixe de l'ECA, repris de la liste papier : il ne dépend pas de la liste
// (le champ « description » d'une liste est une note propre à celle-ci). Sa
// dernière phrase est celle de la fin de liste (décembre 2026) : la version
// d'origine disait « par téléphone » sans le numéro, qu'il fallait chercher à la
// dernière page, et laissait l'adresse mail seule sur sa ligne.
const NOTICE = `Chers adhérentes et adhérents,\nN'oubliez pas de consulter également notre nouveau site ECA : https://www.eca-aveugles.fr\n${CONTACT}`;

export const CoupDeCoeurPDF = ({
    content,
    logoSrc = LOGO_SRC,
    anchors = false,
}: {
    content: CoupDeCoeur[];
    logoSrc?: string;
    /** Une destination nommée par notice (bookAnchorId) — l'aperçu de l'éditeur seulement. */
    anchors?: boolean;
}) => {
    const cdc = content[0];
    if (!cdc) return null;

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

                <Text style={s.notice} hyphenationCallback={noHyphenation}>{bindPunctuation(NOTICE)}</Text>

                {cdc.description && <Text style={s.subtitle} hyphenationCallback={noHyphenation}>{bindPunctuation(cleanText(cdc.description))}</Text>}
                {cdc.description && <View style={s.subtitleRule} />}

                {groupListByGenre(cdc.books).flatMap(([genre, entries], g) =>
                    entries.map((entry, i) => (
                        <BookEntry key={entry.book.id} entry={entry} genre={i === 0 ? genre : undefined} firstGenre={g === 0} anchors={anchors} />
                    )),
                )}

                <Text style={s.contact} hyphenationCallback={noHyphenation}>
                    {CONTACT}
                </Text>

            </Page>
        </Document>
    );
};
