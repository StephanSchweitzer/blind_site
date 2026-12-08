'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SearchBar } from '@/listes-de-livres/SearchBar';
import { CoupDeCoeurList } from '@/listes-de-livres/CoupDeCoeurList';
import { BookModal } from '@/components/BookModal';
import FrontendNavbar from '@/components/Frontend-Navbar';
import { PublicPaginatedList } from '@/components/ui/public-pagination';
import { outOfRangePage, pageInfo, parsePageParam } from '@/lib/pagination';
import { useListUrl } from '@/hooks/useListUrl';
import { PDFButton } from '@/listes-de-livres/PDFButton';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import type { ListLayout } from '@/lib/books/listLayout';
import type { PublicBook } from '@/lib/books/publicBook';
import { PageHeader } from "@/components/PageHeader";
import { DemandeContact } from '@/components/DemandeContact';

type ListPage = { items: CoupDeCoeur[]; total: number };

/** `?page=N` ; la page 1 n'en porte pas. */
function pageParams(page: number): URLSearchParams {
    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    return params;
}

interface CoupsDeCoeurClientProps {
    /** La page 1, rendue dans le HTML statique. */
    initialContent: CoupDeCoeur[];
    /** Nombre de listes : une par page (COUPS_DE_COEUR_PAGE_SIZE). */
    initialTotal: number;
    /** Les coordonnées du back-office (SiteContact) ; absentes seulement au build ou en dev. */
    contact: { phones: string; email: string } | null;
    /** Le titre de chaque liste visible, dans l'ordre des pages (getActiveListTitles). */
    listTitles: string[];
    /** La mise en page commune des listes imprimées (getListLayout), pour « Exporter en PDF ». */
    layout: ListLayout;
}

/**
 * La page est servie en statique : la page 1 arrive avec le HTML, et la
 * navigation depuis le reste du site est instantanée (préchargée par les
 * liens). Les autres pages se chargent ici, par /api/listes-de-livres/page/N, et
 * restent en mémoire — revenir à une liste déjà vue ne recharge rien, et la
 * suivante est préchargée pendant qu'on lit celle-ci.
 *
 * La page vit dans l'URL (hooks/useListUrl.ts) : un lien `?page=3`, un retour
 * arrière, un rechargement retombent sur la même liste.
 */
export default function CoupsDeCoeurClient({
                                               initialContent,
                                               initialTotal,
                                               contact,
                                               listTitles,
                                               layout,
                                           }: CoupsDeCoeurClientProps) {
    const [currentPage, setCurrentPage] = useState(1);
    const [pages, setPages] = useState<Record<number, ListPage>>({
        1: { items: initialContent, total: initialTotal },
    });
    // La dernière page affichée : elle reste à l'écran, estompée, pendant que
    // la demandée arrive — plutôt qu'un blanc.
    const [displayedPage, setDisplayedPage] = useState(1);
    const [failedPage, setFailedPage] = useState<number | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedBook, setSelectedBook] = useState<PublicBook | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const requests = useRef(new Map<number, Promise<ListPage>>());

    if (pages[currentPage] && displayedPage !== currentPage) {
        setDisplayedPage(currentPage);
    }

    const writeUrl = useListUrl((params) => {
        setCurrentPage(parsePageParam(params.get('page')));
    });

    // Une seule requête par page, partagée entre le préchargement et le clic.
    const loadPage = useCallback((page: number) => {
        // La route ne connaît que les pages existant au déploiement, plus une
        // réserve (app/api/listes-de-livres/page/[page]/route.ts) : un lien vers
        // la page 40 y recevrait un 404. Une page qu'on sait vide n'est pas
        // demandée — outOfRangePage, plus bas, ramène à la dernière.
        if (page > initialTotal) return Promise.resolve<ListPage>({ items: [], total: initialTotal });
        let request = requests.current.get(page);
        if (!request) {
            request = fetch(`/api/listes-de-livres/page/${page}`).then(async (response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json() as Promise<ListPage>;
            });
            // Un échec n'est pas gardé : revenir sur la page refait la requête.
            request.catch(() => requests.current.delete(page));
            requests.current.set(page, request);
        }
        return request;
    }, [initialTotal]);

    useEffect(() => {
        if (pages[currentPage]) return;
        const page = currentPage;
        let cancelled = false;
        loadPage(page).then(
            (data) => {
                if (cancelled) return;
                // Un lien vers une page qui n'existe plus : la dernière, en
                // remplaçant l'entrée d'historique qui y ramènerait.
                const lastPage = outOfRangePage(pageInfo(page, 1, data.total), data.items.length);
                if (lastPage) {
                    writeUrl(pageParams(lastPage), { replace: true });
                    setCurrentPage(lastPage);
                    return;
                }
                setFailedPage(null);
                setPages((prev) => ({ ...prev, [page]: data }));
            },
            () => {
                if (!cancelled) setFailedPage(page);
            },
        );
        return () => {
            cancelled = true;
        };
    }, [currentPage, pages, loadPage, writeUrl]);

    // La liste suivante, préchargée pendant qu'on lit celle-ci : « Suivant »
    // l'affiche sans attente. Un échec ici ne dit rien — le clic réessaiera.
    const total = pages[displayedPage].total;
    useEffect(() => {
        const next = displayedPage + 1;
        if (next > total || pages[next]) return;
        let cancelled = false;
        loadPage(next).then(
            (data) => {
                if (!cancelled) setPages((prev) => ({ ...prev, [next]: data }));
            },
            () => {},
        );
        return () => {
            cancelled = true;
        };
    }, [displayedPage, total, pages, loadPage]);

    const content = pages[displayedPage].items;
    const failed = failedPage === currentPage && !pages[currentPage];
    const isLoading = !pages[currentPage] && !failed;

    const goToPage = (page: number) => {
        setCurrentPage(page);
        writeUrl(pageParams(page));
    };

    const handleResultSelect = async (id: number) => {
        try {
            const response = await fetch(`/api/listes-de-livres/position?id=${id}`);
            if (response.ok) {
                const { page } = await response.json();
                goToPage(page);
            }
        } catch (error) {
            console.error('Error finding coup de coeur position:', error);
        }
    };

    const handleBookClick = (book: PublicBook) => {
        setSelectedBook(book);
        setIsModalOpen(true);
    };

    return (
        <div className="flex min-h-screen flex-col">
            <FrontendNavbar />
        <main id="contenu-principal" className="relative flex-1">

            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
                <PageHeader title="Listes de livres">
                    {contact && (
                        <p>
                            À demander au{' '}
                            <DemandeContact phones={contact.phones} email={contact.email} />
                        </p>
                    )}
                </PageHeader>

                <div className="space-y-8">
                    <div className="mb-8" style={{ animationDelay: '100ms' }}>
                        <SearchBar
                            searchTerm={searchTerm}
                            onSearchChange={setSearchTerm}
                            onResultSelect={handleResultSelect}
                        />
                    </div>

                    {/* Toutes les listes, par leur titre. La pagination ne donnait que
                        des numéros : pour trouver « Liste de mars », il fallait ouvrir
                        les listes une à une. Un <details> : replié, il ne prend
                        qu'une ligne, et clavier comme lecteur d'écran l'ouvrent
                        d'office. Le choix laisse le focus sur le bouton ; la région
                        d'état de la pagination annonce la liste affichée.
                        Le triangle natif du <details>, à gauche, se lisait comme
                        un bouton « lecture » : il est masqué, au profit du chevron
                        à droite de l'index des genres juste en dessous. */}
                    {listTitles.length > 1 && (
                        <details className="group glass-card p-4 sm:px-6">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-base font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background [&::-webkit-details-marker]:hidden">
                                <span>
                                    Toutes les listes{' '}
                                    <span className="font-normal text-gray-700 dark:text-gray-300">({listTitles.length})</span>
                                </span>
                                <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" />
                            </summary>
                            <nav aria-label="Toutes les listes de livres" className="mt-3">
                                <ol className="grid list-none gap-1 p-0 sm:grid-cols-2">
                                    {listTitles.map((title, index) => {
                                        const page = index + 1;
                                        const isCurrent = page === currentPage;
                                        return (
                                            <li key={`${page}-${title}`}>
                                                <button
                                                    type="button"
                                                    aria-current={isCurrent ? 'page' : undefined}
                                                    onClick={() => {
                                                        if (!isCurrent) goToPage(page);
                                                    }}
                                                    className={`w-full rounded-lg px-3 py-2 text-left text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                                        isCurrent
                                                            ? 'bg-primary font-semibold text-primary-foreground forced-colors:[forced-color-adjust:none] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
                                                            : 'text-foreground hover:bg-primary/10 dark:hover:bg-white/10'
                                                    }`}
                                                >
                                                    {title}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ol>
                            </nav>
                        </details>
                    )}

                    <PublicPaginatedList
                        info={pageInfo(currentPage, 1, total)}
                        noun={{ one: 'liste', many: 'listes', feminine: true }}
                        label="Pages des listes de livres"
                        pageLabel={(page) => listTitles[page - 1]}
                        onPageChange={goToPage}
                        pending={isLoading}
                        announce={isLoading ? 'Chargement de la liste…' : failed ? '' : undefined}
                    >
                        {failed ? (
                            <div role="alert" className="text-center py-12 rounded-2xl bg-red-50 dark:bg-red-900/20 border-2 border-red-200 dark:border-red-800/50">
                                <p className="text-red-800 dark:text-red-300 font-medium">
                                    Cette liste n&apos;a pas pu être chargée. Vérifiez votre connexion, puis réessayez.
                                </p>
                            </div>
                        ) : content.length === 0 ? (
                            <div className="text-center py-12 glass-card">
                                <div className="max-w-md mx-auto">
                                    <div aria-hidden="true" className="w-16 h-16 bg-gray-200 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                                        <svg aria-hidden="true" focusable="false" className="w-8 h-8 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                        </svg>
                                    </div>
                                    <p className="text-gray-700 dark:text-gray-300 font-medium">Aucun résultat trouvé</p>
                                </div>
                            </div>
                        ) : (
                            <CoupDeCoeurList
                                content={content}
                                onBookClick={handleBookClick}
                                isTransitioning={isLoading}
                            />
                        )}
                    </PublicPaginatedList>

                    <BookModal
                        book={selectedBook}
                        isOpen={isModalOpen}
                        onClose={() => setIsModalOpen(false)}
                    />
                </div>
            </div>

            {content.length > 0 && (
                <PDFButton content={content} layout={layout} />
            )}
        </main>
        </div>
    );
}