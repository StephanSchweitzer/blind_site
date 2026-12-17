import { prisma } from '@/lib/prisma';
import { multiCdCount, toPublicBook, type PublicBook } from '@/lib/books/publicBook';
import { visibleListEntries } from '@/lib/books/listEntries';
import { DEFAULT_LIST_LAYOUT, toListLayout, type ListLayout } from '@/lib/books/listLayout';
import type { ListVersionSnapshot } from '@/lib/books/listVersions';

/**
 * La liste telle que « Imprimer la liste de livres » la sortirait maintenant,
 * depuis la base : les mêmes livres (visibleListEntries — ni masqués du
 * catalogue, ni supprimés), les champs publics de chaque fiche (toPublicBook,
 * pas la ligne entière : une version vit en base, sous le plafond de 500 Mo),
 * et la mise en page commune. null si la liste n'existe pas.
 *
 * Passé par JSON : c'est la forme qui sera stockée (jsonb) et relue pour
 * imprimer — les dates y sont déjà des chaînes, comme dans la réponse de la
 * route d'édition que lit l'impression ordinaire.
 */
export async function buildListSnapshot(listId: number): Promise<ListVersionSnapshot | null> {
    const [list, layoutRow] = await Promise.all([
        prisma.coupsDeCoeur.findUnique({
            where: { id: listId },
            include: { books: { include: { book: { include: { genres: { include: { genre: true } } } } } } },
        }),
        prisma.bookListLayout.findUnique({ where: { id: 1 } }),
    ]);
    if (!list) return null;

    const snapshot: ListVersionSnapshot = {
        list: {
            id: list.id,
            title: list.title,
            description: list.description,
            audioPath: list.audioPath,
            featuredTitle: list.featuredTitle,
            books: visibleListEntries(list.books)
                // L'ordre des lignes en base n'est pas garanti ; le PDF range
                // lui-même (position, puis alphabétique). Trié ici pour que deux
                // instantanés identiques se comparent égaux (sameSnapshot).
                .sort((a, b) => a.bookId - b.bookId)
                .map((entry) => ({
                    book: snapshotBook(toPublicBook(entry.book)),
                    note: entry.note,
                    position: entry.position,
                    featured: entry.featured,
                })),
        },
        layout: snapshotLayout(toListLayout(layoutRow)),
    };
    return JSON.parse(JSON.stringify(snapshot)) as ListVersionSnapshot;
}

/**
 * La fiche telle qu'une version la garde : `cdCount` seulement quand il
 * s'imprime (« 2 CD », CoupDeCoeurPDF). sameSnapshot compare le JSON, pas le
 * PDF : un `cdCount: 1` ou `null`, qui n'imprime rien, ferait passer pour
 * modifiée chaque liste finalisée avant que le champ existe — « Imprimer »
 * proposerait une nouvelle version partout. Une liste qui contient un
 * enregistrement de plusieurs CD, elle, s'imprime vraiment autrement depuis :
 * elle est bien signalée.
 */
function snapshotBook(book: PublicBook): PublicBook {
    const { cdCount, ...rest } = book;
    return multiCdCount(book) ? { ...rest, cdCount } : rest;
}

/**
 * La mise en page telle qu'une version la garde, sans les réglages ajoutés en
 * décembre 2026 (coupure et alignement des présentations) tant qu'ils gardent
 * leur valeur d'origine — même raison que snapshotBook : les versions
 * finalisées avant n'en ont pas la clé, et passeraient toutes pour modifiées.
 * Relue, une version sans eux reprend l'origine (toListLayout, printListVersion),
 * qui est bien ce qu'elle imprimait.
 */
function snapshotLayout(layout: ListLayout): Partial<ListLayout> {
    const { splitLongDescriptions, descriptionAlign, ...rest } = layout;
    return {
        ...rest,
        ...(splitLongDescriptions !== DEFAULT_LIST_LAYOUT.splitLongDescriptions && { splitLongDescriptions }),
        ...(descriptionAlign !== DEFAULT_LIST_LAYOUT.descriptionAlign && { descriptionAlign }),
    };
}

/** JSON aux clés triées : jsonb ne rend pas les clés dans l'ordre où on les a écrites. */
function canonical(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (value && typeof value === 'object') {
        const entries = Object.entries(value as Record<string, unknown>)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

/** Deux instantanés imprimeraient-ils la même liste ? */
export const sameSnapshot = (a: unknown, b: unknown) => canonical(a) === canonical(b);
