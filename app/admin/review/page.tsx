import { notFound } from 'next/navigation';
import { Prisma } from '@prisma/client';
import { getCurrentUser, isAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { titlePrefixMatch } from '@/lib/books/title-match';
import ReviewClient, { type ReviewBook, type ReviewPair } from './review-client';
import { pageInfo, pageSkip, parsePageParam, redirectPastLastPage } from '@/lib/pagination';
import { bookReviewIdClauses, buildBookReviewSearchWhere } from '@/lib/search';
import { rescueEmptySearch, RESCUE_CANDIDATES } from '@/lib/search-rescue';
import { listUndoableFusions } from '@/lib/books/fusionUndo';

export const metadata = { title: 'Doublons' };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Fixé, sans « Lignes par page » : chaque carte de cette file coûte ses
// propres requêtes (voir resizable, components/ui/admin/AdminPagination.tsx).
const PER_PAGE = 10;

/**
 * « Fusions manuelles » : les plus récentes encore annulables. Une plus ancienne
 * s'annule depuis la fiche absorbée (fenêtre « Restaurer ») — l'onglet sert à
 * rattraper vite une erreur, pas à tenir l'historique.
 */
const RECENT_FUSIONS = 20;

/** Past a handful the list stops being a shortlist; the search box takes over. */
const MAX_CANDIDATES = 5;

const BOOK_SELECT = {
    id: true,
    title: true,
    author: true,
    subtitle: true,
    publishedDate: true,
    isbn: true,
    description: true,
    publisher: true,
    pageCount: true,
    readingDurationMinutes: true,
    audio_filepath: true,
    audioLinkStatus: true,
    // Needed by isDoubleRecording: a path alone does not mean a recording exists,
    // and that distinction is what decides whether this card is merge-able.
    audioTrackCount: true,
    source_access_id: true,
    needsReview: true,
    id_arbre: true,
    escalatedAt: true,
} as const;

/**
 * Free-text filter over the queue. A permanent looking for one book knows its
 * title, its author or its number — paging through hundreds of pairs to reach it
 * is not a search. A bare number matches the id (and the Access source id), so
 * the "#123" written everywhere else in the back office works here too.
 */
function buildSearchWhere(q: string): Prisma.BookWhereInput | undefined {
    const raw = q.trim();

    // "#123" is unambiguous: the permanent wants that record, not every title
    // containing "123". Without the hash, a number searches the text too.
    if (raw.startsWith('#')) {
        const idMatches = bookReviewIdClauses(raw.replace(/^#+/, ''));
        if (idMatches.length > 0) return { OR: idMatches };
    }

    // Tokenisé et insensible aux apostrophes comme les autres barres : un
    // doublon se cherche autant par « camus etranger » que par son numéro.
    const tokenClauses = buildBookReviewSearchWhere(raw);
    return tokenClauses ? { AND: tokenClauses } : undefined;
}

/** The queue, or — scope `catalogue` — every book, for the same search. */
function reviewScopeWhere(q: string, scope?: string): Prisma.BookWhereInput {
    return scope === 'catalogue' ? buildSearchWhere(q) ?? {} : { needsReview: true, ...(buildSearchWhere(q) ?? {}) };
}

interface PageProps {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function AdminReviewPage({ searchParams }: PageProps) {
    const me = await getCurrentUser();
    if (!me || !isAdmin(me.accessLevel)) notFound();

    const params = await searchParams;
    const page = parsePageParam(params.page);
    const q = (Array.isArray(params.q) ? params.q[0] : params.q) || '';
    const tab = params.tab === 'fusions' ? 'fusions' : 'a-traiter';

    // Les deux onglets affichent les deux nombres : la file entière (sans la
    // recherche) et les fusions annulables.
    const [fusions, queueCount] = await Promise.all([
        listUndoableFusions(RECENT_FUSIONS),
        prisma.book.count({ where: { needsReview: true } }),
    ]);

    if (tab === 'fusions') {
        return (
            <ReviewClient
                tab="fusions"
                fusions={fusions}
                queueCount={queueCount}
                pairs={[]}
                pagination={pageInfo(1, PER_PAGE, 0)}
                search=""
            />
        );
    }

    const searchWhere = buildSearchWhere(q);
    const where: Prisma.BookWhereInput = { needsReview: true, ...(searchWhere ?? {}) };

    const [flagged, total] = await Promise.all([
        prisma.book.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: pageSkip(page, PER_PAGE),
            take: PER_PAGE,
            select: BOOK_SELECT,
        }),
        prisma.book.count({ where }),
    ]);

    // Batch-resolve matches: a flagged book's `id_arbre` points at the `source_access_id`
    // of the book it should be compared against. One query, then map (first match wins).
    const arbreIds = [...new Set(flagged.map((b) => b.id_arbre).filter((v): v is number => v != null))];
    const matches = arbreIds.length
        ? await prisma.book.findMany({ where: { source_access_id: { in: arbreIds } }, select: BOOK_SELECT })
        : [];
    const matchBySource = new Map<number, ReviewBook>();
    for (const m of matches) {
        if (m.source_access_id != null && !matchBySource.has(m.source_access_id)) {
            matchBySource.set(m.source_access_id, m);
        }
    }

    const matchedByFlagged = new Map<number, ReviewBook | null>();
    for (const f of flagged) {
        const m = f.id_arbre != null ? matchBySource.get(f.id_arbre) ?? null : null;
        // A book never matches itself.
        matchedByFlagged.set(f.id, m && m.id !== f.id ? m : null);
    }

    /*
     * Candidats pour « ce n'est pas le bon livre ».
     *
     * POURQUOI LE CATALOGUE ENTIER PLUTÔT QU'UNE REQUÊTE CIBLÉE
     *
     * `titlePrefixMatch` travaille sur une forme désaccentuée que Postgres ne
     * sait pas produire à l'index : le préfiltre naturel,
     * `LOWER(immutable_unaccent(title)) LIKE '<souche>%'`, appelle la fonction
     * une fois par ligne et par souche. Mesuré sur la production (15 372 livres,
     * 10 cartes) : 750 ms, contre 245 ms sans unaccent — mais sans unaccent le
     * rappel tombe de 389 rapprochements à 293, un quart perdu, parce que les
     * titres français sont pleins d'accents (« Le Désespoir des singes »,
     * « Râdhâ au lotus », « Mémoires d'un anarchiste »).
     *
     * Lire `id + title` de toute la table coûte 200 ms — moins cher que la
     * requête unaccent, sans SQL brut, sans dépendre de `immutable_unaccent`, et
     * avec un rappel complet puisqu'il n'y a plus de préfiltre à rater. Environ
     * 1 Mo en mémoire pour le temps du rendu.
     *
     * Le deuxième aller-retour ne ramène que les gagnants (50 au plus), donc les
     * colonnes lourdes — `description` en tête — ne traversent jamais le réseau
     * pour 15 000 livres.
     */
    const catalogue = await prisma.book.findMany({ select: { id: true, title: true } });

    const candidateIds = new Map<number, number[]>();
    const wanted = new Set<number>();
    for (const f of flagged) {
        const matchedId = matchedByFlagged.get(f.id)?.id ?? null;
        const ids = catalogue
            .filter((c) => c.id !== f.id && c.id !== matchedId && titlePrefixMatch(f.title, c.title))
            .slice(0, MAX_CANDIDATES)
            .map((c) => c.id);
        candidateIds.set(f.id, ids);
        for (const id of ids) wanted.add(id);
    }

    const candidateBooks = wanted.size
        ? await prisma.book.findMany({ where: { id: { in: [...wanted] } }, select: BOOK_SELECT })
        : [];
    const candidateById = new Map(candidateBooks.map((b) => [b.id, b]));

    const pairs: ReviewPair[] = flagged.map((flaggedBook) => ({
        flagged: flaggedBook,
        matched: matchedByFlagged.get(flaggedBook.id) ?? null,
        candidates: (candidateIds.get(flaggedBook.id) ?? [])
            .map((id) => candidateById.get(id))
            .filter((b) => b !== undefined),
    }));

    // Only when the search found nothing in the queue — see lib/search-suggest.ts.
    const searchSuggestions =
        total === 0 && q
            ? await rescueEmptySearch({
                search: q,
                domains: ['books'],
                // A book missing from the queue is often in the catalogue — already
                // reviewed, or never flagged. Saying so, and opening its fiche, is the
                // answer the permanent needs; « Vouliez-vous dire » never was.
                scopes: [{ key: 'catalogue', label: 'Catalogue' }],
                count: (s) => prisma.book.count({ where: reviewScopeWhere(s.query, s.scope) }),
                find: (s) =>
                    prisma.book.findMany({
                        where: reviewScopeWhere(s.query, s.scope),
                        orderBy: { createdAt: 'desc' },
                        take: RESCUE_CANDIDATES,
                        select: { id: true, title: true, author: true },
                    }),
                rankText: (b) => `${b.title} ${b.author}`,
                toRow: (b) => ({ id: b.id, title: b.title, detail: b.author }),
            })
            : [];

    const pagination = pageInfo(page, PER_PAGE, total);
    redirectPastLastPage('/admin/review', params, pagination, flagged.length);

    return (
        <ReviewClient
            tab="a-traiter"
            fusions={fusions}
            queueCount={queueCount}
            searchSuggestions={searchSuggestions}
            pairs={pairs}
            pagination={pagination}
            search={q}
        />
    );
}
