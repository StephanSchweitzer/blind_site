import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { toPublicBook } from '@/lib/books/publicBook';
import { toListLayout } from '@/lib/books/listLayout';

/**
 * Une liste par page — chaque coup de cœur occupe la page entière.
 *
 * Exporté parce que /api/listes-de-livres/position traduit un résultat de
 * recherche en numéro de page et a besoin de la MÊME valeur : elle y était
 * recopiée sous la forme d'un « assuming 1 item per page », que rien ne
 * rattachait à celle-ci.
 */
export const COUPS_DE_COEUR_PAGE_SIZE = 1;

/**
 * Cached, paginated active "Coups de cœur" (one cache entry per page, all under
 * the `coups-de-coeur` tag). Invalidated on demand when an admin creates/edits/
 * deletes a coup or changes its books; `revalidate` is only a long fallback.
 */
export const getCoupsDeCoeurPage = unstable_cache(
    async (page: number, pageSize: number) => {
        const [rows, total] = await Promise.all([
            prisma.coupsDeCoeur.findMany({
                where: { active: true },
                // `select`, not `include`: this feeds the public page directly, and
                // it only ever reads id/title/description/audioPath off a coup de
                // cœur — the staff name that added it, and the raw timestamps, have
                // no reason to ship to every visitor.
                select: {
                    id: true,
                    title: true,
                    description: true,
                    audioPath: true,
                    // Le titre choisi pour la section « À la une » (lib/books/listGenres.ts).
                    featuredTitle: true,
                    books: {
                        // Nested relation filter: the global soft-delete extension
                        // (lib/prisma.ts) only patches direct `book.*` calls, so
                        // deletedAt needs stating here too, same as hiddenFromCatalogue.
                        where: { book: { hiddenFromCatalogue: false, deletedAt: null } },
                        select: {
                            // La note de ce livre pour cette liste (jamais sur la fiche).
                            note: true,
                            // Le rang choisi dans l'éditeur (lib/books/listGenres.ts).
                            position: true,
                            // « À la une » : sa section de tête plutôt que son genre.
                            featured: true,
                            book: {
                                include: {
                                    genres: { include: { genre: true } },
                                },
                            },
                        },
                    },
                },
                skip: (page - 1) * pageSize,
                take: pageSize,
                orderBy: { createdAt: 'desc' },
            }),
            prisma.coupsDeCoeur.count({ where: { active: true } }),
        ]);

        const items = rows.map((coup) => ({
            ...coup,
            books: coup.books.map((b) => ({ ...b, book: toPublicBook(b.book) })),
        }));

        return { items, total };
    },
    ['coups-de-coeur-page-v7'],
    { tags: [CACHE_TAGS.coupsDeCoeur], revalidate: 86400 },
);

/**
 * Le titre de chaque liste visible, dans l'ordre des pages (la plus récente en
 * premier, comme getCoupsDeCoeurPage) : la page N est la liste N-1 du tableau.
 * Pour « Toutes les listes » et le nom des boutons de pagination — des numéros
 * seuls ne disaient pas quelle liste se trouvait derrière. Une entrée de cache
 * à part, petite, sous la même étiquette : invalidée en même temps que les pages.
 */
export const getActiveListTitles = unstable_cache(
    async () =>
        prisma.coupsDeCoeur.findMany({
            where: { active: true },
            select: { id: true, title: true },
            orderBy: { createdAt: 'desc' },
        }),
    ['coups-de-coeur-titles-v1'],
    { tags: [CACHE_TAGS.coupsDeCoeur], revalidate: 86400 },
);

/**
 * La mise en page commune des listes imprimées (lib/books/listLayout.ts) : le
 * PDF du site se fabrique dans le navigateur, il la reçoit avec la page. Sous
 * la même étiquette que les listes, invalidée par
 * PUT /api/listes-de-livres/mise-en-page.
 */
export const getListLayout = unstable_cache(
    async () => toListLayout(await prisma.bookListLayout.findUnique({ where: { id: 1 } })),
    ['list-layout-v2'],
    { tags: [CACHE_TAGS.coupsDeCoeur], revalidate: 86400 },
);
