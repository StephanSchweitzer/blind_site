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

export interface ListLayout {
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
}

/** La présentation de décembre 2026, celle d'avant les réglages. */
export const DEFAULT_LIST_LAYOUT: ListLayout = {
    bodySize: 11,
    lineSpacing: 132,
    spaceBeforeGenre: 21,
    spaceAfterGenre: 10,
    spaceBetweenBooks: 15,
    genreSeparator: 'none',
};

interface LayoutOption<T> {
    value: T;
    label: string;
}

const points = (values: number[]): LayoutOption<number>[] => values.map((value) => ({ value, label: `${value} pt` }));

/** Les valeurs proposées pour chaque réglage, dans l'ordre du menu. */
export const LIST_LAYOUT_OPTIONS = {
    bodySize: points([10, 11, 12, 13]),
    lineSpacing: [
        { value: 120, label: 'Serré' },
        { value: 132, label: 'Normal' },
        { value: 145, label: 'Aéré' },
        { value: 160, label: 'Très aéré' },
    ],
    spaceBeforeGenre: points([12, 15, 18, 21, 24, 30, 36, 42]),
    spaceAfterGenre: points([4, 6, 8, 10, 12, 15, 18]),
    spaceBetweenBooks: points([8, 10, 12, 15, 18, 21, 24]),
    genreSeparator: [
        { value: 'none', label: 'Aucun' },
        { value: 'rule', label: 'Un trait court' },
    ],
} satisfies { [K in keyof ListLayout]: LayoutOption<ListLayout[K]>[] };

export const LIST_LAYOUT_FIELDS = Object.keys(DEFAULT_LIST_LAYOUT) as (keyof ListLayout)[];

/** Ce que lit le menu d'un réglage : sa valeur, « (d'origine) » pour celle d'avant les réglages. */
export function layoutOptionLabel<K extends keyof ListLayout>(field: K, option: LayoutOption<ListLayout[K]>): string {
    return option.value === DEFAULT_LIST_LAYOUT[field] ? `${option.label} (d'origine)` : option.label;
}

/**
 * Le corps d'un enregistrement, réduit aux réglages connus. Null si une valeur
 * manque ou sort des valeurs proposées : on ne devine pas.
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
    return out as ListLayout;
}

export const sameListLayout = (a: ListLayout, b: ListLayout) => LIST_LAYOUT_FIELDS.every((field) => a[field] === b[field]);

/** L'interligne en points, arrondi au demi-point (11 pt × 1,32 → 14,5 pt, la valeur d'origine). */
export const layoutLeading = (layout: ListLayout, size = layout.bodySize) => Math.round(((size * layout.lineSpacing) / 100) * 2) / 2;

export const LIST_LAYOUT_URL = '/api/listes-de-livres/mise-en-page';

/** Le séparateur entre deux genres, en mots — pour le journal des modifications. */
export const GENRE_SEPARATOR_LABELS: Record<GenreSeparator, string> = Object.fromEntries(
    LIST_LAYOUT_OPTIONS.genreSeparator.map(({ value, label }) => [value, label]),
) as Record<GenreSeparator, string>;
