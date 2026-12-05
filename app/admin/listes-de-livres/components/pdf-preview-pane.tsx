'use client';

import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { loadOnDemand } from '@/lib/load-on-demand';
import { visibleListEntries } from '@/lib/books/listEntries';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import { ListBook, ListFeatured, ListNotes, orderedListBooks } from './list-book';

/**
 * Posé sur chaque ligne de livre de l'éditeur (BooksSection) : l'aperçu y lit
 * quel livre est au milieu de l'écran.
 */
export const LIST_BOOK_ROW_ATTR = 'data-list-book-id';

/**
 * Le retour du volet au livre de l'éditeur : assez long pour qu'on voie dans
 * quel sens il part, assez court pour ne pas faire attendre. Sans animation
 * quand le système demande moins de mouvement.
 */
const GLIDE_MS = 350;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export interface PdfPreviewInput {
    listId?: number;
    title: string;
    description: string;
    books: ListBook[];
    notes: ListNotes;
    customOrder: boolean;
    featured: ListFeatured;
}

interface RenderedPage {
    /** L'image de la page, en URL data : rien à libérer quand elle est remplacée. */
    src: string;
    /** Hauteur / largeur de la page. */
    ratio: number;
}

/** Où un livre commence dans le PDF : sa page, et sa hauteur sur la page (0 en haut, 1 en bas). */
interface BookAnchor {
    page: number;
    y: number;
}

interface RenderedPreview {
    pages: RenderedPage[];
    anchors: Map<number, BookAnchor>;
    /** Livres de la liste que le PDF n'imprime pas : fiche supprimée, ou masquée du catalogue. */
    omitted: number;
}

/** Plafond de la largeur dessinée, en pixels : au-delà, le volet ne montre rien de plus net. */
const MAX_RENDER_WIDTH = 1600;

/** Posé à `cancelled` quand le rendu ne sert plus : il s'arrête à la page suivante. */
interface RenderToken {
    cancelled: boolean;
}

class RenderCancelled extends Error {}

type AdminListBook = CoupDeCoeur['books'][number] & {
    book: { deletedAt?: string | null; hiddenFromCatalogue?: boolean };
};

/**
 * Le PDF que « Imprimer la liste de livres » produirait, mais à partir de ce
 * qui est dans l'éditeur, enregistré ou non. Les fiches sont relues en base
 * (la ligne de l'éditeur ne porte pas toujours la présentation, l'éditeur ou la
 * durée), puis réduites à ce qu'imprime le bouton : visibleListEntries.
 *
 * Le PDF est dessiné page par page avec pdf.js plutôt que montré dans une
 * iframe : le lecteur PDF du navigateur se recharge à chaque version, revient à
 * la page 1, et ne laisse pas la page faire défiler le document.
 *
 * `width` : la largeur affichée des pages, en pixels de l'écran.
 */
async function renderPreview(input: PdfPreviewInput, width: number, token: RenderToken): Promise<RenderedPreview> {
    const check = () => {
        if (token.cancelled) throw new RenderCancelled();
    };
    const ordered = orderedListBooks(input.books, input.customOrder, input.featured);

    let entries: AdminListBook[] = [];
    if (ordered.length > 0) {
        const res = await fetch(`/api/books?ids=${ordered.map((book) => book.id).join(',')}`);
        if (!res.ok) throw new Error("Les livres de la liste n'ont pas pu être chargés.");
        const fetched: AdminListBook['book'][] = (await res.json()).books ?? [];
        const byId = new Map(fetched.map((book) => [book.id, book]));
        // Le rang de chaque livre est sa place dans l'éditeur, comme à l'enregistrement.
        entries = ordered.flatMap((book, index) => {
            const full = byId.get(book.id);
            return full ? [{ book: full, note: input.notes[book.id] ?? null, position: input.customOrder ? index : null, featured: input.featured.has(book.id) }] : [];
        });
    }
    const visible = visibleListEntries(entries);

    const [{ pdf }, { CoupDeCoeurPDF, bookAnchorId }, pdfjs] = await loadOnDemand(() =>
        Promise.all([import('@react-pdf/renderer'), import('@/listes-de-livres/CoupDeCoeurPDF'), import('pdfjs-dist')]),
    );
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

    const content: CoupDeCoeur[] = [
        {
            id: input.listId ?? 0,
            title: input.title.trim(),
            description: input.description.trim() || null,
            audioPath: null,
            books: visible,
        },
    ];
    check();
    const blob = await pdf(<CoupDeCoeurPDF content={content} anchors />).toBlob();

    check();
    const loading = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
    try {
        const doc = await loading.promise;
        const pages: RenderedPage[] = [];
        const heights: number[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
            check();
            const page = await doc.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(MAX_RENDER_WIDTH, width) / base.width });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            // `print` : dessinée d'une traite. L'intention par défaut attend une
            // image du navigateur entre deux morceaux, et n'avance plus quand
            // l'onglet est en arrière-plan.
            await page.render({ canvas, viewport, intent: 'print' }).promise;
            // toDataURL plutôt que toBlob : l'encodage coûte autant (~0,1 s par
            // page), mais le rappel de toBlob attend son tour, plusieurs secondes
            // quand la page n'est pas au premier plan.
            pages.push({ src: canvas.toDataURL('image/png'), ratio: base.height / base.width });
            heights.push(base.height);
        }

        // Chaque notice porte une destination nommée (CoupDeCoeurPDF, `anchors`) :
        // pdf.js dit sur quelle page et à quelle hauteur elle commence, sans
        // chercher les titres dans le texte.
        const anchors = new Map<number, BookAnchor>();
        for (const { book } of visible) {
            const dest = await doc.getDestination(bookAnchorId(book.id));
            if (!dest) continue;
            const page = await doc.getPageIndex(dest[0]);
            // [page, { name: 'XYZ' }, gauche, haut, zoom] — `haut` compté depuis le bas de la page.
            const top = typeof dest[3] === 'number' ? dest[3] : heights[page];
            anchors.set(book.id, { page, y: Math.min(1, Math.max(0, (heights[page] - top) / heights[page])) });
        }
        return { pages, anchors, omitted: ordered.length - visible.length };
    } finally {
        void loading.destroy();
    }
}

/**
 * Où en est l'éditeur : le livre au milieu de l'écran et la part de sa ligne
 * déjà passée, ou la distance qui reste avant le premier livre, ou celle
 * parcourue après le dernier. Le milieu plutôt que le haut : le haut de la page
 * est sous l'en-tête collant du back-office.
 */
type EditorPosition =
    | { kind: 'before'; ids: number[]; distance: number }
    | { kind: 'book'; ids: number[]; index: number; frac: number }
    | { kind: 'after' };

function editorPosition(): EditorPosition | null {
    const rows = Array.from(document.querySelectorAll<HTMLElement>(`[${LIST_BOOK_ROW_ATTR}]`));
    if (rows.length === 0) return null;
    const mid = window.innerHeight / 2;
    const ids = rows.map((row) => Number(row.getAttribute(LIST_BOOK_ROW_ATTR)));

    const first = rows[0].getBoundingClientRect();
    if (mid < first.top) return { kind: 'before', ids, distance: first.top - mid };

    for (let index = 0; index < rows.length; index++) {
        const rect = rows[index].getBoundingClientRect();
        // Entre deux livres (la ligne d'un genre) : le livre qui suit, pris à son début.
        if (mid < rect.top) return { kind: 'book', ids, index, frac: 0 };
        if (mid <= rect.bottom) return { kind: 'book', ids, index, frac: rect.height > 0 ? (mid - rect.top) / rect.height : 0 };
    }
    return { kind: 'after' };
}

/** Ce que l'éditeur sait de l'aperçu : s'il se dessine, et la version qu'il montre. */
export interface PdfPreviewStatus {
    rendering: boolean;
    /** `revision` de la version affichée ; null avant le premier rendu. */
    revision: string | null;
}

/** Pour le bouton de la barre d'enregistrement, qui actualise aussi l'aperçu. */
export interface PdfPreviewHandle {
    refresh: () => void;
}

interface PdfPreviewPaneProps {
    id: string;
    input: PdfPreviewInput;
    /** Change à chaque modification de ce que le PDF montre. */
    revision: string;
    onClose: () => void;
    onStatus?: (status: PdfPreviewStatus) => void;
    ref?: React.Ref<PdfPreviewHandle>;
}

/**
 * Le volet « Aperçu PDF » de l'éditeur : la liste telle qu'elle s'imprimerait,
 * avec ses sauts de page. Il ne se met à jour que sur « Actualiser » — un
 * nouveau rendu à chaque frappe ralentirait la saisie, et un document qui
 * bouge pendant qu'on écrit se relit mal. Entre deux rendus, il suit le
 * défilement de l'éditeur, livre par livre ; le faire défiler à la main le
 * détache jusqu'au prochain défilement de l'éditeur.
 */
export function PdfPreviewPane({ id, input, revision, onClose, onStatus, ref }: PdfPreviewPaneProps) {
    const [preview, setPreview] = useState<RenderedPreview | null>(null);
    const [renderedRevision, setRenderedRevision] = useState<string | null>(null);
    const [isRendering, setIsRendering] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const scrollerRef = useRef<HTMLDivElement>(null);
    const pageRefs = useRef<(HTMLImageElement | null)[]>([]);
    const detached = useRef(false);
    // Le dernier état de l'éditeur, lu au moment d'actualiser.
    const latest = useRef({ input, revision, onStatus });
    useLayoutEffect(() => {
        latest.current = { input, revision, onStatus };
    });
    // La version affichée, pour la redire à l'éditeur quand un rendu échoue.
    const shownRevision = useRef<string | null>(null);

    // Le rendu en cours : abandonné si le volet se ferme avant la fin.
    const current = useRef<RenderToken | null>(null);

    const run = useCallback(() => {
        const { input: snapshot, revision: snapshotRevision } = latest.current;
        if (current.current) current.current.cancelled = true;
        const token: RenderToken = { cancelled: false };
        current.current = token;
        // Dessinées à la largeur où elles s'affichent (moins le p-4 du volet).
        const shown = (scrollerRef.current?.clientWidth ?? 700) - 32;
        const width = Math.ceil(shown * window.devicePixelRatio);
        return renderPreview(snapshot, width, token).then(
            (next) => {
                if (token.cancelled) return;
                setPreview(next);
                setRenderedRevision(snapshotRevision);
                setError(null);
                setIsRendering(false);
                shownRevision.current = snapshotRevision;
                latest.current.onStatus?.({ rendering: false, revision: snapshotRevision });
            },
            (err: unknown) => {
                if (token.cancelled) return;
                console.error("Échec de l'aperçu PDF de la liste :", err);
                setError(err instanceof Error ? err.message : "L'aperçu n'a pas pu être généré.");
                setIsRendering(false);
                latest.current.onStatus?.({ rendering: false, revision: shownRevision.current });
            },
        );
    }, []);

    // Premier rendu à l'ouverture du volet.
    useEffect(() => {
        latest.current.onStatus?.({ rendering: true, revision: null });
        void run();
        return () => {
            if (current.current) current.current.cancelled = true;
        };
    }, [run]);

    const refresh = useCallback(() => {
        if (isRendering) return;
        setIsRendering(true);
        latest.current.onStatus?.({ rendering: true, revision: shownRevision.current });
        void run();
    }, [isRendering, run]);
    useImperativeHandle(ref, () => ({ refresh }), [refresh]);

    /** Position d'un livre dans le volet, en pixels depuis le haut du document. */
    const offsetOf = useCallback(
        (bookId: number): number | null => {
            const anchor = preview?.anchors.get(bookId);
            const page = anchor ? pageRefs.current[anchor.page] : null;
            return anchor && page ? page.offsetTop + anchor.y * page.offsetHeight : null;
        },
        [preview],
    );

    /** Où le volet doit être pour montrer le livre au milieu de l'éditeur. */
    const targetScroll = useCallback((): number | null => {
        const scroller = scrollerRef.current;
        if (!scroller || !preview) return null;
        const position = editorPosition();
        if (!position) return null;

        const max = scroller.scrollHeight - scroller.clientHeight;
        const half = scroller.clientHeight / 2;
        let target: number;
        if (position.kind === 'before') {
            // En haut de l'éditeur (informations, présentation audio) : le haut du
            // PDF, puis le volet glisse vers le premier livre à mesure qu'il approche.
            const firstOffset = position.ids.map(offsetOf).find((offset) => offset !== null) ?? half;
            const t = Math.max(0, 1 - position.distance / (window.innerHeight / 2));
            target = t * Math.max(0, firstOffset - half);
        } else if (position.kind === 'after') {
            target = max;
        } else {
            const { ids, index, frac } = position;
            const here = offsetOf(ids[index]);
            const next = ids.slice(index + 1).map(offsetOf).find((offset) => offset !== null);
            if (here === null) {
                // Livre ajouté depuis le dernier rendu, ou absent du PDF : le suivant qui y est.
                const prev = ids.slice(0, index).reverse().map(offsetOf).find((offset) => offset !== null);
                target = (next ?? prev ?? 0) - half;
            } else {
                target = here + frac * ((next ?? scroller.scrollHeight) - here) - half;
            }
        }
        // En bas de l'éditeur, le dernier livre n'atteint jamais le milieu de
        // l'écran : sur la dernière demi-hauteur de défilement, le volet glisse
        // jusqu'à la fin du PDF (les coordonnées de la liste), comme il part du
        // haut en arrivant au premier livre.
        const remaining = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
        const ending = Math.max(0, 1 - remaining / (window.innerHeight / 2));
        target += ending * Math.max(0, max - target);
        return Math.min(max, Math.max(0, target));
    }, [preview, offsetOf]);

    // Le retour au livre de l'éditeur, après un défilement du volet lui-même.
    // Collé à l'éditeur, le volet suit chaque événement de défilement et paraît
    // glisser ; mais repris après qu'on l'a fait défiler, il peut être à des
    // pages de là, et s'y poser d'un coup déroutait : on ne voyait pas d'où il
    // venait. Il y glisse donc, en visant à chaque image la place du moment
    // (l'éditeur défile encore), puis le suit de nouveau directement.
    // scrollTo({ behavior: 'smooth' }) ne convient pas : relancé à chaque
    // événement de défilement, il repart de zéro et saccade.
    const glide = useRef<number | null>(null);
    const glideStart = useRef(0);
    const stopGlide = useCallback(() => {
        if (glide.current !== null) cancelAnimationFrame(glide.current);
        glide.current = null;
    }, []);

    const follow = useCallback(
        (reattach: boolean) => {
            const scroller = scrollerRef.current;
            if (!scroller || detached.current) return;
            if (glide.current !== null) {
                // Un glissement en cours vise déjà, à chaque image, la bonne place.
                if (performance.now() - glideStart.current < GLIDE_MS * 2) return;
                // Sauf s'il ne reçoit plus d'images (onglet passé en arrière-plan) :
                // le volet ne doit pas cesser de suivre pour autant, il se pose.
                stopGlide();
                reattach = false;
            }
            const target = targetScroll();
            if (target === null) return;
            const from = scroller.scrollTop;
            if (!reattach || Math.abs(target - from) < 2 || window.matchMedia(REDUCED_MOTION_QUERY).matches) {
                scroller.scrollTop = target;
                return;
            }
            const start = performance.now();
            glideStart.current = start;
            const step = (now: number) => {
                const t = Math.min(1, (now - start) / GLIDE_MS);
                const to = targetScroll() ?? from;
                scroller.scrollTop = from + (to - from) * (1 - (1 - t) ** 3);
                glide.current = t < 1 ? requestAnimationFrame(step) : null;
            };
            glide.current = requestAnimationFrame(step);
        },
        [targetScroll, stopGlide],
    );

    // Un nouveau rendu se cale sur le livre au milieu de l'éditeur — en
    // glissant si l'on regardait ailleurs dans le volet.
    useLayoutEffect(() => {
        const reattach = detached.current;
        detached.current = false;
        stopGlide();
        follow(reattach);
    }, [follow, stopGlide]);

    useEffect(() => {
        const onEditorScroll = () => {
            const reattach = detached.current;
            detached.current = false;
            follow(reattach);
        };
        window.addEventListener('scroll', onEditorScroll, { passive: true });
        window.addEventListener('resize', onEditorScroll);
        return () => {
            window.removeEventListener('scroll', onEditorScroll);
            window.removeEventListener('resize', onEditorScroll);
            stopGlide();
        };
    }, [follow, stopGlide]);

    // On reprend la main sur le volet : un glissement en cours s'arrête là.
    const detach = () => {
        detached.current = true;
        stopGlide();
    };

    const stale = preview !== null && renderedRevision !== revision;
    const pageCount = preview?.pages.length ?? 0;

    return (
        <aside
            id={id}
            aria-label="Aperçu PDF de la liste"
            // Entre l'en-tête (81 px) et la barre d'enregistrement, qui garde
            // toute la largeur sous les deux colonnes : 1 rem sous la barre
            // (bottom-4), 1 rem d'écart au-dessus, sa hauteur mesurée par le formulaire.
            className="sticky top-[81px] flex h-[calc(100dvh-81px-2rem-var(--save-bar-h,62px))] min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm"
        >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2.5">
                <h2 className="text-base font-semibold text-foreground">Aperçu PDF</h2>
                <div className="flex items-center gap-2 text-sm" aria-live="polite">
                    {preview && (
                        <span className="text-muted-foreground">
                            {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                        </span>
                    )}
                    {stale && !isRendering && (
                        <span className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                            <span className="text-foreground">Modifications pas encore dans l&apos;aperçu</span>
                        </span>
                    )}
                </div>
                <div className="ml-auto flex items-center gap-1">
                    <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={isRendering}>
                        {isRendering ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                        Actualiser
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={onClose}
                        aria-label="Fermer l'aperçu PDF"
                    >
                        <X />
                    </Button>
                </div>
                {preview && preview.omitted > 0 && (
                    <p className="w-full text-sm text-muted-foreground">
                        {preview.omitted === 1
                            ? "1 livre de la liste n'y figure pas : sa fiche est supprimée ou masquée du catalogue public."
                            : `${preview.omitted} livres de la liste n'y figurent pas : leur fiche est supprimée ou masquée du catalogue public.`}
                    </p>
                )}
            </div>

            {error && (
                <Alert variant="destructive" className="m-3 w-auto">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            <div
                ref={scrollerRef}
                onWheel={detach}
                onTouchStart={detach}
                onPointerDown={detach}
                onKeyDown={detach}
                // Atteignable au clavier : les flèches font défiler les pages.
                tabIndex={0}
                role="region"
                aria-label="Pages de l'aperçu"
                // Le volet défile seul : arrivé au bout, la molette ne passe pas à la page.
                className="relative flex-1 overflow-y-auto overscroll-contain bg-muted/40 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
                {preview ? (
                    <div className={`space-y-4 transition-opacity ${stale || isRendering ? 'opacity-60' : ''}`}>
                        {preview.pages.map((page, index) => (
                            // eslint-disable-next-line @next/next/no-img-element -- une image dessinée ici, rien à optimiser
                            <img
                                key={index}
                                ref={(el) => {
                                    pageRefs.current[index] = el;
                                }}
                                src={page.src}
                                alt={`Page ${index + 1} sur ${pageCount}`}
                                style={{ aspectRatio: `1 / ${page.ratio}` }}
                                className="block w-full bg-white shadow-sm"
                            />
                        ))}
                    </div>
                ) : (
                    !error && (
                        <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            Génération de l&apos;aperçu…
                        </div>
                    )
                )}
            </div>
        </aside>
    );
}
