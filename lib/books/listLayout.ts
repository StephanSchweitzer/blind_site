/**
 * La mise en page commune à toutes les listes de livres imprimées (modèle
 * BookListLayout, une seule ligne) : le PDF du site, l'impression du
 * back-office et l'aperçu de l'éditeur la lisent tous trois.
 *
 * Pourquoi des réglages plutôt qu'un export Word : chaque retouche
 * (interlignes, espace avant un genre…) passait jusqu'ici par le code, donc par
 * un échange de courriels. Un export Word aurait rendu la main, mais au prix de
 * plusieurs versions d'une même liste en circulation — or les auditeurs
 * demandent leurs livres d'après la liste reçue. La liste reste donc une seule
 * présentation officielle, que les permanents règlent eux-mêmes.
 *
 * Chaque réglage n'accepte que ses valeurs proposées : assez pour ajuster,
 * jamais de quoi rendre la liste illisible pour un lecteur malvoyant (pas de
 * texte sous 10 pt, pas d'interligne plus serré que 1,2).
 *
 * Sans import serveur : l'éditeur et la page publique l'utilisent aussi.
 */

export type GenreSeparator = 'none' | 'rule';

/**
 * L'alignement des présentations de livres (décembre 2026, demandé par l'ECA),
 * les seuls textes qu'il touche : titres, auteurs, genres, encadré et
 * description de la liste gardent leur place. À gauche d'origine, et pour
 * cause : sans coupure des mots (CoupDeCoeurPDF, noHyphenation), un texte
 * justifié élargit les espaces des lignes courtes, et les lecteurs malvoyants
 * lisent mieux des espaces réguliers. Le choix reste aux permanents, qui en
 * voient l'effet dans l'aperçu.
 */
export type DescriptionAlign = 'left' | 'justify' | 'center' | 'right';

/** Les réglages à menu : chacun n'accepte que ses valeurs proposées (LIST_LAYOUT_OPTIONS). */
export interface ListLayoutSettings {
    /** Corps du texte, en points. */
    bodySize: number;
    /** Interligne, en centièmes du corps. */
    lineSpacing: number;
    /** Blanc entre la fin d'une notice et le titre du genre suivant, en points. */
    spaceBeforeGenre: number;
    /** Blanc sous un titre de genre, en points. */
    spaceAfterGenre: number;
    /** Blanc entre deux notices du même genre, en points. */
    spaceBetweenBooks: number;
    genreSeparator: GenreSeparator;
    descriptionAlign: DescriptionAlign;
}

/**
 * Les deux textes fixes de la liste imprimée, réglés avec la mise en page
 * (décembre 2026) : un numéro de téléphone qui change ne passe plus par le code.
 * Communs à toutes les listes, comme le reste — c'est le message de l'ECA, pas
 * celui d'une liste (celui-là, c'est la description).
 */
export interface ListLayout extends ListLayoutSettings {
    /** Le message de l'encadré, en tête de liste ; vide, l'encadré ne garde que contactText. */
    noticeText: string;
    /** « Adressez vos demandes… » : la fin de l'encadré, et la fin de la liste. Jamais vide. */
    contactText: string;
    /** contactText à la fin de l'encadré, en tête de liste. */
    contactAtTop: boolean;
    /** contactText à la fin de la liste. */
    contactAtEnd: boolean;
    /**
     * Une présentation longue continue sur la page suivante (vrai, l'origine) ;
     * faux, chaque notice s'imprime d'un seul tenant, au prix de blancs en bas de
     * page et de quelques pages de plus — un choix entre papier et lecture.
     */
    splitLongDescriptions: boolean;
}

/**
 * Le message repris de la liste papier. Sa suite dans l'encadré est
 * ORIGINAL_CONTACT_TEXT (décembre 2026) : la version d'origine disait « par
 * téléphone » sans le numéro, qu'il fallait chercher à la dernière page.
 */
export const ORIGINAL_NOTICE_TEXT = "Chers adhérentes et adhérents,\nN'oubliez pas de consulter également notre nouveau site ECA : https://www.eca-aveugles.fr";

/** La fin de liste, coupée en trois lignes comme demandé par l'ECA. */
export const ORIGINAL_CONTACT_TEXT =
    'Adressez vos demandes par courrier ou par téléphone\nau 01 88 32 31 47 ou 48 (en indiquant votre nom)\nou par mail à ecapermanence@gmail.com';

/** La présentation de décembre 2026, celle d'avant les réglages. */
export const DEFAULT_LIST_LAYOUT: ListLayout = {
    bodySize: 11,
    lineSpacing: 132,
    spaceBeforeGenre: 21,
    spaceAfterGenre: 10,
    spaceBetweenBooks: 15,
    genreSeparator: 'none',
    descriptionAlign: 'left',
    noticeText: ORIGINAL_NOTICE_TEXT,
    contactText: ORIGINAL_CONTACT_TEXT,
    contactAtTop: true,
    contactAtEnd: true,
    splitLongDescriptions: true,
};

export type ListLayoutPlacement = 'contactAtTop' | 'contactAtEnd';

/**
 * Où s'imprime le contact (décembre 2026) : en tête, à la fin, les deux ou
 * aucun — un choix de présentation laissé à la responsable des listes, qui en
 * voit l'effet dans l'aperçu ; pas un garde-fou. Les deux par défaut : en tête,
 * on le voit d'abord ; à la fin, il est là quand on a fini de choisir, sans
 * revenir à la première page (une loupe, un lecteur d'écran qui lit le PDF de
 * haut en bas).
 */
export const LIST_LAYOUT_PLACEMENT_FIELDS: ListLayoutPlacement[] = ['contactAtTop', 'contactAtEnd'];

/** Les réglages à case à cocher : le placement du contact, et la coupure des présentations. */
export type ListLayoutToggle = ListLayoutPlacement | 'splitLongDescriptions';

export const LIST_LAYOUT_TOGGLE_FIELDS: ListLayoutToggle[] = [...LIST_LAYOUT_PLACEMENT_FIELDS, 'splitLongDescriptions'];

export type ListLayoutText = 'noticeText' | 'contactText';

export const LIST_LAYOUT_TEXT_FIELDS: ListLayoutText[] = ['noticeText', 'contactText'];

/** Assez pour quelques lignes ; un encadré plus long repousserait les livres d'une page. */
export const LIST_LAYOUT_TEXT_MAX: Record<ListLayoutText, number> = { noticeText: 400, contactText: 300 };

/**
 * Un texte fixe tel qu'il s'enregistre et s'imprime : fins de ligne unifiées,
 * espaces de bord de ligne retirées, au plus une ligne vide de suite. Pas pendant
 * la frappe (on ne pourrait plus taper d'espace en fin de ligne) : à la
 * comparaison et à l'enregistrement.
 */
export const normalizeLayoutText = (text: string) =>
    text
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

interface LayoutOption<T> {
    value: T;
    label: string;
}

const points = (values: number[]): LayoutOption<number>[] => values.map((value) => ({ value, label: `${value} pt` }));

/**
 * Les valeurs proposées pour chaque réglage, dans l'ordre du menu. Les blancs
 * vont point par point autour des valeurs d'origine, où l'on règle finement,
 * et descendent plus bas qu'avant (décembre 2026, demandé pour que les
 * permanents puissent s'exercer : les pas de 3 pt étaient trop grossiers). Une
 * valeur ajoutée ne change rien aux listes ; en retirer une ramène à l'origine
 * la mise en page enregistrée qui l'utilisait (toListLayout).
 */
export const LIST_LAYOUT_OPTIONS = {
    bodySize: points([10, 11, 12, 13]),
    // Jamais sous 1,2 (voir en tête) : le pas en plus est entre Serré et Normal.
    lineSpacing: [
        { value: 120, label: 'Serré' },
        { value: 126, label: 'Un peu serré' },
        { value: 132, label: 'Normal' },
        { value: 145, label: 'Aéré' },
        { value: 160, label: 'Très aéré' },
    ],
    spaceBeforeGenre: points([6, 8, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 24, 30, 36, 42]),
    spaceAfterGenre: points([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 18]),
    spaceBetweenBooks: points([4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 24]),
    genreSeparator: [
        { value: 'none', label: 'Aucun' },
        { value: 'rule', label: 'Un trait court' },
    ],
    descriptionAlign: [
        { value: 'left', label: 'À gauche' },
        { value: 'justify', label: 'Justifié' },
        { value: 'center', label: 'Centré' },
        { value: 'right', label: 'À droite' },
    ],
} satisfies { [K in keyof ListLayoutSettings]: LayoutOption<ListLayoutSettings[K]>[] };

export const LIST_LAYOUT_FIELDS = Object.keys(LIST_LAYOUT_OPTIONS) as (keyof ListLayoutSettings)[];

/** Ce que lit le menu d'un réglage : sa valeur, « (d'origine) » pour celle d'avant les réglages. */
export function layoutOptionLabel<K extends keyof ListLayoutSettings>(field: K, option: LayoutOption<ListLayoutSettings[K]>): string {
    return option.value === DEFAULT_LIST_LAYOUT[field] ? `${option.label} (d'origine)` : option.label;
}

/** Ce qui empêche d'enregistrer un texte fixe, en mots ; null s'il convient. */
export function layoutTextProblem(field: ListLayoutText, text: string): string | null {
    const clean = normalizeLayoutText(text);
    if (field === 'contactText' && !clean) return 'Ce texte ne peut pas rester vide.';
    if (clean.length > LIST_LAYOUT_TEXT_MAX[field]) return `${LIST_LAYOUT_TEXT_MAX[field]} caractères au plus.`;
    return null;
}

/**
 * Le corps d'un enregistrement, réduit aux réglages connus, ses textes remis au
 * propre. Null si une valeur manque ou sort des valeurs proposées, ou si un
 * texte ne convient pas : on ne devine pas.
 */
export function parseListLayout(input: unknown): ListLayout | null {
    if (typeof input !== 'object' || input === null) return null;
    const body = input as Record<string, unknown>;
    const out: Partial<Record<keyof ListLayout, unknown>> = {};
    for (const field of LIST_LAYOUT_FIELDS) {
        const allowed = (LIST_LAYOUT_OPTIONS[field] as LayoutOption<unknown>[]).map((option) => option.value);
        if (!allowed.includes(body[field])) return null;
        out[field] = body[field];
    }
    for (const field of LIST_LAYOUT_TEXT_FIELDS) {
        const text = body[field];
        if (typeof text !== 'string' || layoutTextProblem(field, text)) return null;
        out[field] = normalizeLayoutText(text);
    }
    for (const field of LIST_LAYOUT_TOGGLE_FIELDS) {
        if (typeof body[field] !== 'boolean') return null;
        out[field] = body[field];
    }
    return out as ListLayout;
}

/**
 * Une ligne lue en base, ramenée aux valeurs proposées : une valeur qui n'y est
 * plus (menu resserré depuis) reprend celle d'origine plutôt que de casser le PDF.
 */
export function toListLayout(row: Partial<Record<keyof ListLayout, unknown>> | null | undefined): ListLayout {
    if (!row) return DEFAULT_LIST_LAYOUT;
    const out = { ...DEFAULT_LIST_LAYOUT } as Record<keyof ListLayout, unknown>;
    for (const field of LIST_LAYOUT_FIELDS) {
        const allowed = (LIST_LAYOUT_OPTIONS[field] as LayoutOption<unknown>[]).map((option) => option.value);
        if (allowed.includes(row[field])) out[field] = row[field];
    }
    // En base, null veut dire « le texte d'origine » ; un contact vide aussi.
    for (const field of LIST_LAYOUT_TEXT_FIELDS) {
        const text = row[field];
        if (typeof text === 'string' && (text || field === 'noticeText')) out[field] = text;
    }
    for (const field of LIST_LAYOUT_TOGGLE_FIELDS) {
        if (typeof row[field] === 'boolean') out[field] = row[field];
    }
    return out as ListLayout;
}

/** Ce que la base garde d'un texte fixe : null tant qu'il est celui d'origine. */
export const storedLayoutText = (field: ListLayoutText, text: string): string | null =>
    text === DEFAULT_LIST_LAYOUT[field] ? null : text;

export const sameListLayout = (a: ListLayout, b: ListLayout) =>
    LIST_LAYOUT_FIELDS.every((field) => a[field] === b[field]) &&
    LIST_LAYOUT_TOGGLE_FIELDS.every((field) => a[field] === b[field]) &&
    LIST_LAYOUT_TEXT_FIELDS.every((field) => normalizeLayoutText(a[field]) === normalizeLayoutText(b[field]));

/** L'interligne en points, arrondi au demi-point (11 pt × 1,32 → 14,5 pt, la valeur d'origine). */
export const layoutLeading = (layout: ListLayout, size = layout.bodySize) => Math.round(((size * layout.lineSpacing) / 100) * 2) / 2;

export const LIST_LAYOUT_URL = '/api/listes-de-livres/mise-en-page';

/** L'alignement des présentations, en mots — pour le journal des modifications. */
export const DESCRIPTION_ALIGN_LABELS: Record<DescriptionAlign, string> = Object.fromEntries(
    LIST_LAYOUT_OPTIONS.descriptionAlign.map(({ value, label }) => [value, label]),
) as Record<DescriptionAlign, string>;

/** Le séparateur entre deux genres, en mots — pour le journal des modifications. */
export const GENRE_SEPARATOR_LABELS: Record<GenreSeparator, string> = Object.fromEntries(
    LIST_LAYOUT_OPTIONS.genreSeparator.map(({ value, label }) => [value, label]),
) as Record<GenreSeparator, string>;
