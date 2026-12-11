'use client';

import { useSearchParams } from 'next/navigation';
import { cancelNavigation } from '@/components/NavigationFeedback';
import { Button } from "@/components/ui/button";
import { AdminSearchField } from "@/components/ui/admin/AdminSearchField";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useEffect, useState, useCallback, useRef } from 'react';
import { newsTypeLabels, type NewsType } from '@/types/news';
import NewsTypeBadge from '@/components/NewsTypeBadge';
import { CopyableId, CopyIdButton } from '@/admin/CopyableId';
import {
    AddNewsFormBackend,
    EditNewsFormBackend,
    type NewsFormData,
} from '@/admin/NewsFormBackendBase';
import { toast } from '@/hooks/use-toast';
import { Loader2, Plus, Search } from 'lucide-react';
import { parisDate } from '@/lib/paris-day';
import { AideLink } from '@/components/ui/admin/AideLink';
import { AdminPageHeader } from "@/components/ui/admin/AdminPageHeader";
import { AdminEmptyState } from "@/components/ui/admin/AdminEmptyState";
import { SearchRescue } from '@/components/ui/search-rescue';
import { ADMIN_PAGE_SIZE, pageInfo, parsePageParam, parsePageSizeParam } from '@/lib/pagination';
import { AdminPaginatedList } from '@/admin/AdminPagination';
import {
    type AdminNewsQuery,
    type AdminNewsResult,
} from '@/lib/news/news-list-types';

const DEBOUNCE_DELAY = 300;
const NEWS_TYPES = Object.keys(newsTypeLabels) as NewsType[];

interface ArticlesTableProps {
    /** Server-rendered results for `initialQuery` — the first paint needs no fetch. */
    initial: AdminNewsResult;
    initialQuery: AdminNewsQuery;
}

/** The part of a query that decides the results — what the fetch is keyed on. */
type ListQuery = Pick<AdminNewsQuery, 'search' | 'type' | 'page' | 'limit'>;
const queryKey = (q: ListQuery) => JSON.stringify([q.search.trim(), q.type, q.page, q.limit]);

/**
 * La requête de la liste, telle qu'elle s'écrit dans l'URL — pour `updateURL`
 * et pour les liens de la barre de pages, qui ne voit pas les écritures de
 * `history.replaceState` (voir `query`, components/ui/admin/AdminPagination.tsx).
 */
function newsListQuery(q: ListQuery): URLSearchParams {
    const params = new URLSearchParams();
    if (q.search.trim()) params.set('search', q.search);
    if (q.type) params.set('type', q.type);
    if (q.page > 1) params.set('page', q.page.toString());
    if (q.limit !== ADMIN_PAGE_SIZE) params.set('perPage', q.limit.toString());
    return params;
}

/**
 * Les dernières infos du back-office.
 *
 * La recherche suit le modèle de la table des livres (app/admin/books/
 * books-table.tsx), et pour les mêmes raisons. Elle naviguait avec
 * `router.push` à chaque frappe, ce qui refaisait tout le rendu serveur de la
 * page : la table se vidait puis se remplissait, et une réponse lente pouvait
 * arriver après une plus récente. Ici la table interroge /api/news/search
 * elle-même, annule la requête dépassée, et garde l'URL à jour par l'History API
 * — recharger ou partager le lien redonne la même vue.
 */
export function ArticlesTable({ initial, initialQuery }: ArticlesTableProps) {
    const searchParams = useSearchParams();

    const [searchTerm, setSearchTerm] = useState(initialQuery.search);
    const [type, setType] = useState<NewsType | null>(initialQuery.type);
    const [currentPage, setCurrentPage] = useState(initialQuery.page);
    const [pageSize, setPageSize] = useState(initialQuery.limit);
    const [results, setResults] = useState<AdminNewsResult>(initial);
    const [isSearching, setIsSearching] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [isAddOpen, setIsAddOpen] = useState(false);
    /** Article open in the edit dialogue, with the content the list doesn't carry. */
    const [editing, setEditing] = useState<{ id: number; data: NewsFormData } | null>(null);
    // ✕, Échap, un clic à côté ou « Annuler » demandent d'abord si la saisie est en cours.
    const addGuard = useDiscardGuard({
        description: 'Cette info n’a pas encore été créée. En fermant, tout ce qui a été saisi sera perdu.',
    });
    const editGuard = useDiscardGuard({
        description: 'Les modifications apportées à cette info n’ont pas été enregistrées. En fermant, elles seront perdues.',
    });
    // The article being fetched. The dialogue opens at once and says
    // « Chargement… » inside — it used to black out the whole screen with a
    // spinner nobody's screen reader announced. The ref lets a close during
    // the fetch win: a late answer must not reopen what was just closed.
    const [loadingArticleId, setLoadingArticleId] = useState<number | null>(null);
    const loadingArticleRef = useRef<number | null>(null);

    const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    /** The query `results` currently answers; a matching query skips the fetch. */
    const shownKeyRef = useRef(queryKey(initialQuery));

    // History API, not router.replace: a router navigation would re-render
    // page.tsx on the server — the very flicker this table exists to avoid.
    // The `news` deep-link survives, so a dialogue opened by it isn't orphaned.
    const updateURL = useCallback((q: ListQuery) => {
        const params = newsListQuery(q);
        const deepLink = new URLSearchParams(window.location.search).get('news');
        if (deepLink) params.set('news', deepLink);
        const qs = params.toString();
        window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname);
    }, []);

    const performSearch = useCallback(async (q: ListQuery, force = false) => {
        const key = queryKey(q);
        if (!force && key === shownKeyRef.current) {
            abortControllerRef.current?.abort();
            abortControllerRef.current = null;
            setIsSearching(false);
            return;
        }

        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;
        updateURL(q);
        setIsSearching(true);
        setError(null);

        try {
            const params = new URLSearchParams({
                search: q.search,
                page: q.page.toString(),
                limit: q.limit.toString(),
                // « Vouliez-vous dire … ? » when nothing is found — see lib/search-suggest.ts.
                suggest: '1',
            });
            if (q.type) params.set('type', q.type);

            const response = await fetch(`/api/news/search?${params}`, {
                signal: controller.signal,
                cache: 'no-store',
            });
            if (!response.ok) throw new Error('Search failed');
            const data = (await response.json()) as AdminNewsResult;
            if (abortControllerRef.current !== controller) return;
            setResults(data);
            shownKeyRef.current = key;
            // Au-delà de la dernière page (infos supprimées depuis, lien périmé) :
            // on retombe sur la dernière — voir lib/pagination.ts.
            if (data.items.length === 0 && data.total > 0 && q.page > data.totalPages) {
                setCurrentPage(data.totalPages);
            }
        } catch (err) {
            if (err instanceof Error && err.name !== 'AbortError') {
                setError('Une erreur s’est produite lors de la recherche.');
                console.error('News search error:', err);
            }
        } finally {
            // A superseded request settles after its replacement started:
            // clearing the flag here would hide the spinner too early.
            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
                setIsSearching(false);
            }
        }
    }, [updateURL]);

    // Debounced while a term is typed, immediate for a click on a filter or a page.
    useEffect(() => {
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = setTimeout(() => {
            void performSearch({ search: searchTerm, type, page: currentPage, limit: pageSize });
        }, searchTerm ? DEBOUNCE_DELAY : 0);
        return () => {
            if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        };
    }, [searchTerm, type, currentPage, pageSize, performSearch]);

    useEffect(() => () => {
        abortControllerRef.current?.abort();
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    }, []);

    const handleSearchChange = useCallback((value: string) => {
        // Drop the in-flight request at the keystroke rather than when the
        // debounce fires, so its older results can't land mid-typing.
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setIsSearching(true);
        setSearchTerm(value);
        setCurrentPage(1);
    }, []);

    /**
     * The « Type » select. It used to be a row of pills carrying counts under
     * the title (« 7 infos au total · Annonce 5 … ») — a filter dressed as
     * figures, the total said again by « 1–7 sur 7 infos » below.
     */
    const handleTypeChange = useCallback((value: string) => {
        setType(value === 'all' ? null : (value as NewsType));
        setCurrentPage(1);
    }, []);

    // La barre de pages donne une adresse (lien réel, pour l'ouvrir ailleurs) ;
    // ici on n'en lit que la page et la taille, la liste se recharge seule.
    // Aucune page ne se charge : la barre de chargement, partie au clic sur le
    // lien, s'arrête ici — elle attendrait sinon un changement d'URL que Next ne
    // lui signale pas (voir cancelNavigation).
    const navigate = useCallback((href: string) => {
        cancelNavigation();
        const params = new URL(href, window.location.origin).searchParams;
        setPageSize(parsePageSizeParam(params.get('perPage')));
        setCurrentPage(parsePageParam(params.get('page')));
    }, []);
    const listInfo = pageInfo(currentPage, pageSize, results.total);

    /** After a save or a deletion: same view, fresh rows and counts. */
    const refresh = useCallback(() => {
        void performSearch({ search: searchTerm, type, page: currentPage, limit: pageSize }, true);
    }, [performSearch, searchTerm, type, currentPage, pageSize]);

    // The list only carries title/type/date — the content comes from the API
    // when the dialogue opens, the same way the catalogue loads a book.
    const markEditClean = editGuard.markClean;
    const openArticle = useCallback(async (articleId: number) => {
        // Une nouvelle fiche se charge : rien de la précédente n'est à perdre.
        markEditClean();
        loadingArticleRef.current = articleId;
        setLoadingArticleId(articleId);
        try {
            const res = await fetch(`/api/news/${articleId}`, {
                headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
            });
            if (!res.ok) throw new Error('Échec du chargement');
            const article = await res.json();
            if (loadingArticleRef.current !== articleId) return;
            setEditing({
                id: articleId,
                data: {
                    title: article.title ?? '',
                    content: article.content ?? '',
                    type: article.type ?? 'GENERAL',
                },
            });
        } catch {
            if (loadingArticleRef.current !== articleId) return;
            toast({
                title: 'Chargement impossible',
                description: 'L’information n’a pas pu être ouverte. Réessayez.',
                variant: 'destructive',
            });
        } finally {
            if (loadingArticleRef.current === articleId) {
                loadingArticleRef.current = null;
                setLoadingArticleId(null);
            }
        }
    }, [markEditClean]);

    // Deep-link: open the edit dialogue directly from /admin/news?news=<id>.
    // openedRef prevents re-firing on re-render for the same id.
    const newsParam = searchParams.get('news');
    const openedNewsRef = useRef<string | null>(null);

    useEffect(() => {
        if (newsParam && openedNewsRef.current !== newsParam) {
            openedNewsRef.current = newsParam;
            void openArticle(parseInt(newsParam, 10));
        } else if (!newsParam) {
            openedNewsRef.current = null;
        }
    }, [newsParam, openArticle]);

    // Strip the `news` param so closing/reopening behaves cleanly and the
    // deep-link state doesn't linger after the dialogue is dismissed.
    // Read from the live URL rather than `searchParams`: the table rewrites the
    // query string itself (updateURL), and this must keep what it wrote.
    const clearNewsParam = useCallback(() => {
        const params = new URLSearchParams(window.location.search);
        if (!params.has('news')) return;
        params.delete('news');
        const qs = params.toString();
        window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname);
    }, []);

    const handleEditClick = useCallback((e: React.MouseEvent, articleId: number) => {
        e.stopPropagation();
        void openArticle(articleId);
    }, [openArticle]);

    const handleSaved = useCallback(() => {
        setEditing(null);
        setIsAddOpen(false);
        clearNewsParam();
        refresh();
    }, [refresh, clearNewsParam]);

    const items = results.items;
    const hasFilters = !!searchTerm.trim() || type !== null;

    return (
        <Card className="bg-card border-border">
            <CardHeader className="border-b border-border">
                <AdminPageHeader
                    title="Dernières infos"
                    section="Dernières infos"
                    aide={<AideLink section="pages-publiques" />}
                    actions={
                        <Button
                            className="w-full sm:w-auto bg-primary hover:bg-primary/90"
                            onClick={() => setIsAddOpen(true)}
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Ajouter une info
                        </Button>
                    }
                />
            </CardHeader>
            <CardContent className="pt-6">
                <div className="flex flex-col sm:flex-row gap-2 w-full sm:items-end mb-4">
                    <AdminSearchField
                        id="news-search"
                        label="Rechercher les dernières infos"
                        placeholder="Rechercher les dernières infos…"
                        value={searchTerm}
                        onValueChange={handleSearchChange}
                        busy={isSearching}
                        className="w-full sm:flex-1 sm:max-w-xl"
                    />
                    <div className="w-full sm:w-56">
                        <label htmlFor="news-type" className="text-sm text-muted-foreground mb-1.5 block">Type</label>
                        <Select value={type ?? 'all'} onValueChange={handleTypeChange}>
                            <SelectTrigger id="news-type" className="bg-field border-border text-foreground">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-border">
                                <SelectItem value="all" className="text-foreground">Tous les types</SelectItem>
                                {NEWS_TYPES.map((t) => (
                                    <SelectItem key={t} value={t} className="text-foreground">
                                        {newsTypeLabels[t]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {error && (
                    <div role="alert" className="text-center py-4 bg-red-50 text-red-700 rounded-lg border border-red-200 mb-4 dark:bg-red-900/50 dark:text-red-200 dark:border-red-800">
                        {error}
                    </div>
                )}

                <AdminPaginatedList
                    info={listInfo}
                    query={newsListQuery({ search: searchTerm, type, page: currentPage, limit: pageSize }).toString()}
                    noun={{ one: 'info', many: 'infos', feminine: true }}
                    label="Pages des dernières infos"
                    onNavigate={navigate}
                    pending={isSearching}
                >
                {/* Comme le catalogue : la liste reste, grisée, pendant une
                    recherche ; partie d'une recherche vide, la boîte vide le dit. */}
                {items.length === 0 ? (
                    <AdminEmptyState
                        message={isSearching
                            ? 'Recherche en cours…'
                            : hasFilters ? 'Aucune info trouvée pour cette recherche' : 'Aucune info publiée'}
                        onClearFilters={!isSearching && type !== null && !results.searchSuggestions?.length ? () => handleTypeChange('all') : undefined}
                    >
                        {searchTerm.trim() && !isSearching && (
                            <SearchRescue
                                suggestions={results.searchSuggestions}
                                unit={{ one: 'info', many: 'infos', feminine: true }}
                                onApply={(s) => {
                                    if (s.lifted.includes('type')) setType(null);
                                    handleSearchChange(s.query);
                                }}
                                onOpenRow={(row) => void openArticle(Number(row.id))}
                            />
                        )}
                    </AdminEmptyState>
                ) : (
                    <div className="rounded-md border border-border bg-card">
                        <Table stickyHeader mobileCards>
                            <TableHeader className="bg-card">
                                <TableRow className="border-b border-border">
                                    <TableHead className="text-foreground font-medium">ID</TableHead>
                                    <TableHead className="text-foreground font-medium">Titre</TableHead>
                                    <TableHead className="text-foreground font-medium">Type</TableHead>
                                    <TableHead className="text-foreground font-medium">Auteur</TableHead>
                                    <TableHead className="text-foreground font-medium">Date de publication</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {items.map((article) => (
                                    <TableRow
                                        key={article.id}
                                        className="group border-b border-border hover:bg-muted cursor-pointer transition-colors"
                                        onClick={() => void openArticle(article.id)}
                                    >
                                        <TableCell className="font-medium text-foreground whitespace-nowrap">
                                            <CopyIdButton id={article.id} label="de l'information" />
                                        </TableCell>
                                        <TableCell className="text-foreground">
                                            {/* La ligne entière ouvre l'information ; le titre est
                                                le bouton qui le fait au clavier. */}
                                            <button
                                                type="button"
                                                className="text-left font-medium hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                                                onClick={(e) => handleEditClick(e, article.id)}
                                            >
                                                {article.title}
                                            </button>
                                            {article.excerpt && (
                                                <div className="mt-0.5 max-w-xl text-sm text-muted-foreground line-clamp-2">
                                                    {article.excerpt}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <NewsTypeBadge type={article.type} />
                                        </TableCell>
                                        <TableCell className="text-foreground">
                                            {article.author?.name || 'Inconnu'}
                                        </TableCell>
                                        <TableCell className="text-foreground whitespace-nowrap">
                                            {parisDate(article.publishedAt, {
                                                year: 'numeric',
                                                month: 'short',
                                                day: 'numeric'
                                            })}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}

                </AdminPaginatedList>
            </CardContent>

            {/* Add */}
            <Dialog open={isAddOpen} onOpenChange={(open) => addGuard.onOpenChange(open, setIsAddOpen)}>
                <DialogContent className="max-w-4xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                    <DialogHeader>
                        <DialogTitle className="text-foreground">Ajouter une info</DialogTitle>
                    </DialogHeader>
                    <div className="px-1">
                        <AddNewsFormBackend
                            onSuccess={handleSaved}
                            onCancel={() => addGuard.requestClose(() => setIsAddOpen(false))}
                            dirtyRef={addGuard.dirtyRef}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            {/* Edit */}
            {(editing || loadingArticleId !== null) && (
                <Dialog
                    open
                    onOpenChange={(open) => editGuard.onOpenChange(open, (open) => {
                        if (open) return;
                        loadingArticleRef.current = null;
                        setLoadingArticleId(null);
                        setEditing(null);
                        clearNewsParam();
                    })}
                >
                    <DialogContent className="max-w-4xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                        <DialogHeader>
                            <DialogTitle className="text-foreground flex flex-wrap items-center gap-3">
                                Modifier la dernière info
                                <CopyableId id={editing?.id ?? loadingArticleId!} label="de l'information" />
                                {editing && <NewsTypeBadge type={editing.data.type} />}
                            </DialogTitle>
                        </DialogHeader>
                        <div className="px-1">
                            {editing ? (
                                <EditNewsFormBackend
                                    newsId={editing.id}
                                    initialData={editing.data}
                                    onSuccess={handleSaved}
                                    onCancel={() => editGuard.requestClose(() => setEditing(null))}
                                    dirtyRef={editGuard.dirtyRef}
                                />
                            ) : (
                                <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                                    Chargement de l&apos;information…
                                </p>
                            )}
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </Card>
    );
}
