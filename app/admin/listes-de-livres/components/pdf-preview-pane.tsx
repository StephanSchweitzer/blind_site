'use client';

import React, { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ChevronLeft, ChevronRight, Loader2, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { loadOnDemand } from '@/lib/load-on-demand';
import { visibleListEntries } from '@/lib/books/listEntries';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import { ListBook, ListFeatured, ListNotes, orderedListBooks } from './list-book';
import { ListLayoutPanel, layoutSavedLine, layoutSaverOf, type ListLayoutSaver } from './list-layout-panel';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { LIST_LAYOUT_FIELDS, LIST_LAYOUT_TOGGLE_FIELDS, LIST_LAYOUT_URL, sameListLayout, toListLayout, type ListLayout } from '@/lib/books/listLayout';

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

/**
 * Par-dessus l'éditeur, le volet a toute la largeur : des pages aussi larges
 * que l'écran n'en montreraient qu'une moitié à la fois. Plafonnées, on voit
 * une page entière et le haut de la suivante, comme à côté de l'éditeur.
 */
const OVERLAY_PAGE_MAX_PX = 820;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Le livre sous un clic dans l'aperçu : celui dont la notice commence le plus
 * bas avant le point cliqué (`page` : l'index de la page, `y` : la hauteur sur
 * elle, de 0 à 1). Null au-dessus de la première notice — l'en-tête, l'encadré.
 */
function bookAt(anchors: Map<number, BookAnchor>, page: number, y: number): number | null {
    const clicked = page + y;
    let found: number | null = null;
    let best = -1;
    for (const [bookId, anchor] of anchors) {
        const at = anchor.page + anchor.y;
        if (at <= clicked && at > best) {
            best = at;
            found = bookId;
        }
    }
    return found;
}

/**
 * Amène au milieu de l'écran la ligne d'un livre de l'éditeur, et l'éclaire un
 * instant pour qu'on la trouve. On relit la liste sur l'aperçu : ce qu'on y
 * voit à reprendre, on le clique, plutôt que de le chercher dans le tableau. Le
 * volet suit ensuite le défilement de l'éditeur et se cale sur ce même livre.
 * Rien si la ligne n'est pas à l'écran (un genre replié dans « Réorganiser »).
 */
export function revealEditorRow(bookId: number): void {
    const row = document.querySelector<HTMLElement>(`[${LIST_BOOK_ROW_ATTR}="${bookId}"]`);
    if (!row) return;
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    row.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    // Une teinte du bleu d'action qui s'efface : sans classe à ajouter puis
    // retirer, ni état à garder dans le tableau.
    row.animate([{ backgroundColor: 'hsl(var(--primary) / 0.18)' }, { backgroundColor: 'hsl(var(--primary) / 0)' }], {
        duration: reduced ? 1200 : 1800,
        delay: reduced ? 0 : 250,
        easing: 'ease-out',
        fill: 'backwards',
    });
}

export interface PdfPreviewInput {
    listId?: number;
    title: string;
    description: string;
    books: ListBook[];
    notes: ListNotes;
    customOrder: boolean;
    featured: ListFeatured;
    featuredTitle: string;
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

/**
 * Un rendu posé dans le volet. `keepScroll` : il ne change que la mise en page
 * (même contenu que le rendu d'avant) — le volet reste où il est.
 */
interface ShownPreview extends RenderedPreview {
    keepScroll: boolean;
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
async function renderPreview(input: PdfPreviewInput, layout: ListLayout, width: number, token: RenderToken): Promise<RenderedPreview> {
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

    // L'édition « legacy » de pdf.js, pas celle par défaut : la version par
    // défaut ne vise que les navigateurs de l'année (Math.sumPrecise,
    // Promise.try, Uint8Array.toHex, sans repli) et l'aperçu tombait en erreur
    // sur un ordinateur plus ancien — Windows 7, un Mac qui ne se met plus à
    // jour. La « legacy » est la même bibliothèque, ces fonctions comprises.
    const [{ pdf }, { CoupDeCoeurPDF, bookAnchorId }, pdfjs] = await loadOnDemand(() =>
        Promise.all([import('@react-pdf/renderer'), import('@/listes-de-livres/CoupDeCoeurPDF'), import('pdfjs-dist/legacy/build/pdf.mjs')]),
    );
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();

    const content: CoupDeCoeur[] = [
        {
            id: input.listId ?? 0,
            title: input.title.trim(),
            description: input.description.trim() || null,
            featuredTitle: input.featuredTitle.trim() || null,
            audioPath: null,
            books: visible,
        },
    ];
    check();
    const blob = await pdf(<CoupDeCoeurPDF content={content} layout={layout} anchors />).toBlob();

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

/** Ce que l'éditeur demande au volet : refermer les réglages de mise en page, en demandant d'abord s'ils ne sont pas enregistrés. */
export interface PdfPreviewPaneHandle {
    /** `close` n'est appelé que s'il n'y a rien à perdre, ou sur « Abandonner » ; l'aperçu revient alors à la mise en page enregistrée. */
    requestCloseLayout: (close: () => void) => void;
    /** Ressorti du bord de l'écran : l'aperçu se refait s'il n'est plus à jour. */
    refreshIfStale: () => void;
}

interface PdfPreviewPaneProps {
    id: string;
    input: PdfPreviewInput;
    /** Change à chaque modification de ce que le PDF montre. */
    revision: string;
    onClose: () => void;
    /**
     * Par-dessus l'éditeur plutôt qu'à côté : la fenêtre est trop étroite pour
     * les deux (WIDE_QUERY de l'éditeur).
     */
    overlay: boolean;
    /** Par-dessus l'éditeur : rangé au bord droit de l'écran, seule sa poignée dépasse. */
    tucked: boolean;
    /** La poignée : range le volet au bord de l'écran, ou l'en ressort. */
    onToggleTucked: () => void;
    /** Par-dessus l'éditeur : un clic sur un livre range le volet et montre sa ligne. Absent, le volet reste et l'éditeur défile dessous. */
    onShowBook?: (bookId: number) => void;
    /** Les réglages « Mise en page » sont ouverts en tête du volet (bouton de l'en-tête de l'éditeur). */
    layoutOpen: boolean;
    /** L'id de ces réglages, pour l'aria-controls du bouton qui les ouvre. */
    layoutPanelId: string;
    /** Ouvre ou referme les réglages — la barre du volet, comme le bouton de l'en-tête (qui demande avant de perdre des réglages non enregistrés). */
    onToggleLayout: () => void;
    /** Ouverts depuis le bouton de l'en-tête : le focus rejoint les réglages. */
    layoutFocus: boolean;
    /**
     * La mise en page réglée ici n'est pas (ou plus) enregistrée : « Imprimer la
     * liste de livres » imprime la mise en page enregistrée, pas celle de
     * l'aperçu, et doit le dire avant (CoupDeCoeurPDFButton, unsavedLayout).
     * Faux de nouveau quand le volet se ferme : la mise en page réglée part avec lui.
     */
    onLayoutDirtyChange?: (dirty: boolean) => void;
    ref?: Ref<PdfPreviewPaneHandle>;
}

/**
 * Le volet « Aperçu PDF » de l'éditeur : la liste telle qu'elle s'imprimerait,
 * avec ses sauts de page. Le texte ne s'y met à jour que sur « Actualiser » — un
 * nouveau rendu à chaque frappe ralentirait la saisie, et un document qui
 * bouge pendant qu'on écrit se relit mal. Entre deux rendus, il suit le
 * défilement de l'éditeur, livre par livre ; le faire défiler à la main le
 * détache jusqu'au prochain défilement de l'éditeur.
 *
 * La mise en page commune des listes, elle, s'y voit aussitôt : le bouton
 * « Mise en page » de l'en-tête de l'éditeur ouvre le volet avec ses réglages en
 * tête (ListLayoutPanel), et chaque choix redessine l'aperçu sans attendre
 * « Actualiser ». Des réglages dans une fenêtre à part auraient caché les pages
 * qu'ils règlent.
 */
export function PdfPreviewPane({
    id,
    input,
    revision,
    onClose,
    overlay,
    tucked,
    onToggleTucked,
    onShowBook,
    layoutOpen,
    layoutPanelId,
    onToggleLayout,
    layoutFocus,
    onLayoutDirtyChange,
    ref,
}: PdfPreviewPaneProps) {
    const layoutBarId = useId();
    const contentId = useId();
    const handleRef = useRef<HTMLButtonElement>(null);
    const [preview, setPreview] = useState<ShownPreview | null>(null);
    const [renderedRevision, setRenderedRevision] = useState<string | null>(null);
    const [isRendering, setIsRendering] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // La mise en page commune des listes (lib/books/listLayout.ts) : celle qui est
    // enregistrée, et celle que l'aperçu montre pendant qu'on la règle.
    const [layout, setLayout] = useState<{ saved: ListLayout; draft: ListLayout } | null>(null);
    const [saver, setSaver] = useState<ListLayoutSaver>({ savedBy: null, savedAt: null, finalizedVersions: false });
    const layoutDirty = layout !== null && !sameListLayout(layout.draft, layout.saved);
    const layoutDiscard = useDiscardGuard({
        dirty: layoutDirty,
        description:
            'La mise en page réglée dans l’aperçu n’a pas été enregistrée. En fermant, les listes gardent la mise en page enregistrée.',
        // Quitter la page la perdrait aussi : Précédent, un lien, recharger.
        leaveDescription:
            'La mise en page réglée dans l’aperçu PDF n’est pas enregistrée. Pour la garder, cliquez sur « Enregistrer la mise en page ».',
    });
    // L'impression lit la mise en page enregistrée : l'éditeur doit savoir quand
    // l'aperçu en montre une autre (décembre 2026 : 11 pt réglé, 12 imprimé).
    useEffect(() => {
        onLayoutDirtyChange?.(layoutDirty);
    }, [layoutDirty, onLayoutDirtyChange]);
    useEffect(() => () => onLayoutDirtyChange?.(false), [onLayoutDirtyChange]);
    const draft = layout?.draft ?? null;
    // Ce que l'aperçu montre : la liste de l'éditeur, dans la mise en page réglée.
    const fullRevision = `${revision}|${JSON.stringify(draft)}`;

    const scrollerRef = useRef<HTMLDivElement>(null);
    const pageRefs = useRef<(HTMLImageElement | null)[]>([]);
    const detached = useRef(false);
    // Le dernier état de l'éditeur, lu au moment d'actualiser.
    const latest = useRef({ input, draft, revision: fullRevision, inputRevision: revision, overlay });
    useLayoutEffect(() => {
        latest.current = { input, draft, revision: fullRevision, inputRevision: revision, overlay };
    });
    // Le contenu (sans la mise en page) du dernier rendu posé : un rendu qui le
    // reprend tel quel ne fait que changer la mise en page.
    const shownInputRevision = useRef<string | null>(null);

    // Le rendu en cours : abandonné si le volet se ferme avant la fin.
    const current = useRef<RenderToken | null>(null);

    const run = useCallback(() => {
        const { input: snapshot, draft: snapshotLayout, revision: snapshotRevision, inputRevision: snapshotInput } = latest.current;
        if (!snapshotLayout) return Promise.resolve();
        if (current.current) current.current.cancelled = true;
        const token: RenderToken = { cancelled: false };
        current.current = token;
        // Dessinées à la largeur où elles s'affichent (moins le p-4 du volet).
        const available = (scrollerRef.current?.clientWidth ?? 700) - 32;
        const shown = latest.current.overlay ? Math.min(available, OVERLAY_PAGE_MAX_PX) : available;
        const width = Math.ceil(shown * window.devicePixelRatio);
        return renderPreview(snapshot, snapshotLayout, width, token).then(
            (next) => {
                if (token.cancelled) return;
                setPreview({ ...next, keepScroll: shownInputRevision.current === snapshotInput });
                shownInputRevision.current = snapshotInput;
                setRenderedRevision(snapshotRevision);
                setError(null);
                setIsRendering(false);
            },
            (err: unknown) => {
                if (token.cancelled) return;
                console.error("Échec de l'aperçu PDF de la liste :", err);
                setError(err instanceof Error ? err.message : "L'aperçu n'a pas pu être généré.");
                setIsRendering(false);
            },
        );
    }, []);

    // La mise en page d'abord : sans elle, l'aperçu montrerait une liste qui ne
    // s'imprimera pas ainsi.
    useEffect(() => {
        let cancelled = false;
        fetch(LIST_LAYOUT_URL)
            .then(async (res) => {
                if (!res.ok) throw new Error();
                return res.json();
            })
            .then(
                (data) => {
                    if (cancelled) return;
                    const saved = toListLayout(data);
                    setLayout({ saved, draft: saved });
                    setSaver(layoutSaverOf(data));
                },
                () => {
                    if (cancelled) return;
                    setError("La mise en page des listes n'a pas pu être chargée. Fermez l'aperçu puis rouvrez-le.");
                    setIsRendering(false);
                },
            );
        return () => {
            cancelled = true;
            if (current.current) current.current.cancelled = true;
        };
    }, []);

    // Premier rendu dès la mise en page connue, puis un nouveau à chaque réglage
    // changé : c'est tout l'intérêt de régler depuis l'aperçu. Un court délai
    // regroupe des changements faits coup sur coup ; le rendu en cours est
    // abandonné au profit du suivant (run). Un texte fixe (message de l'encadré,
    // contact) attend un peu plus : on le tape, et chaque rendu coûte une
    // seconde ou deux.
    const firstRender = useRef(true);
    const renderedDraft = useRef<ListLayout | null>(null);
    useEffect(() => {
        if (!draft) return;
        const previous = renderedDraft.current;
        renderedDraft.current = draft;
        const textOnly =
            previous !== null && [...LIST_LAYOUT_FIELDS, ...LIST_LAYOUT_TOGGLE_FIELDS].every((field) => previous[field] === draft[field]);
        const delay = firstRender.current ? 0 : textOnly ? 800 : 300;
        firstRender.current = false;
        const timer = setTimeout(() => {
            setIsRendering(true);
            void run();
        }, delay);
        return () => clearTimeout(timer);
    }, [draft, run]);

    const refresh = useCallback(() => {
        if (isRendering || !draft) return;
        setIsRendering(true);
        void run();
    }, [isRendering, draft, run]);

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
    // glissant si l'on regardait ailleurs dans le volet. Sauf un rendu qui ne
    // change que la mise en page : on regarde alors l'endroit qu'on règle, et le
    // volet ne bouge pas d'un pixel, pour qu'on voie le changement se faire sous
    // ses yeux. Recalé sur l'éditeur, il remontait le plus souvent en haut de la
    // première page — loin des genres dont on venait de changer l'espace, si bien
    // qu'on ne voyait rien changer (décembre 2026). Il reprend l'éditeur au
    // prochain défilement de celui-ci.
    const keepScroll = preview?.keepScroll ?? false;
    useLayoutEffect(() => {
        if (keepScroll) return;
        const reattach = detached.current;
        detached.current = false;
        stopGlide();
        follow(reattach);
    }, [follow, stopGlide, keepScroll]);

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

    // Un clic sur une page : le livre qui s'y trouve, retrouvé dans l'éditeur.
    const goToClickedBook = (event: React.MouseEvent<HTMLDivElement>) => {
        if (!preview || event.button !== 0) return;
        const page = (event.target as HTMLElement).closest<HTMLImageElement>('img[data-page]');
        if (!page) return;
        const rect = page.getBoundingClientRect();
        const bookId = bookAt(preview.anchors, Number(page.dataset.page), (event.clientY - rect.top) / rect.height);
        if (bookId === null) return;
        if (onShowBook) {
            // Les pages deviennent inertes : le focus passe à la poignée, qui reste.
            handleRef.current?.focus({ preventScroll: true });
            onShowBook(bookId);
        } else revealEditorRow(bookId);
    };

    // Ouvert par-dessus l'éditeur, le volet prend le focus : ce qu'il couvre
    // (le bouton qui l'a ouvert compris) devient inerte. Les réglages ouverts
    // depuis « Mise en page » le reprennent ensuite (focusOnOpen). Ressorti par
    // sa poignée, le focus y reste : elle le rangera de nouveau.
    const covering = overlay && !tucked;
    useEffect(() => {
        if (!covering) return;
        const scroller = scrollerRef.current;
        if (scroller && !scroller.closest('aside')?.contains(document.activeElement)) scroller.focus({ preventScroll: true });
    }, [covering]);

    const stale = preview !== null && renderedRevision !== fullRevision;

    // Refermer les réglages (ou tout le volet) sans les enregistrer : la question
    // d'abord, puis l'aperçu revient à la mise en page enregistrée. Les boutons
    // sont dans l'en-tête de l'éditeur, la mise en page en cours ici.
    useImperativeHandle(
        ref,
        () => ({
            requestCloseLayout: (close) =>
                layoutDiscard.requestClose(() => {
                    setLayout((prev) => (prev && !sameListLayout(prev.draft, prev.saved) ? { ...prev, draft: prev.saved } : prev));
                    close();
                }),
            refreshIfStale: () => {
                if (stale) refresh();
            },
        }),
        [layoutDiscard, stale, refresh],
    );
    const savedLine = layoutOpen && layout ? layoutSavedLine(saver) : null;
    const pageCount = preview?.pages.length ?? 0;

    return (
        <aside
            id={id}
            aria-label="Aperçu PDF de la liste"
            // Entre l'en-tête et la barre d'enregistrement, posée au bas de l'écran
            // sous les deux colonnes : 1 rem d'écart au-dessus d'elle, comme sous
            // l'en-tête (top-[81px]) ; sa hauteur mesurée par le formulaire.
            // Par-dessus l'éditeur : la même hauteur, posée sur toute la largeur du
            // contenu (les marges de <main>), sous la barre d'enregistrement (z-30).
            // Rangé, il glisse vers la droite jusqu'à ne laisser que sa poignée,
            // collée au bord de l'écran : la marge (--edge) en plus de sa largeur,
            // sinon le début des pages dépassait entre la poignée et le bord.
            // À l'ouverture, il arrive de là (animate-apercu-entree), poignée en
            // tête : on voit qu'il est venu du bord, et qu'on peut l'y renvoyer.
            // La durée du rangement en [transition-duration] : la classe duration-*
            // de tailwindcss-animate fixe aussi celle de l'entrée, qu'elle abrégeait.
            className={`${
                overlay
                    ? `fixed left-[var(--edge)] right-[var(--edge)] top-[81px] bottom-[calc(var(--save-bar-h,61px)+1rem)] z-20 flex-row animate-apercu-entree transition-transform ease-out [transition-duration:300ms] [--edge:1rem] motion-reduce:animate-none motion-reduce:transition-none sm:[--edge:1.5rem] lg:[--edge:2rem] ${
                          tucked ? 'translate-x-[calc(100%+var(--edge)-2.5rem)] rounded-r-none border-r-0' : 'shadow-xl'
                      }`
                    : 'sticky top-[81px] h-[calc(100dvh-81px-1rem-var(--save-bar-h,61px))] flex-col shadow-sm'
            } flex min-w-0 overflow-hidden rounded-lg border border-border bg-card`}
        >
            {/* La poignée, par-dessus l'éditeur seulement : ranger l'aperçu au bord
                de l'écran plutôt que le fermer garde ses pages et l'endroit où on
                les lisait. On le range pour corriger la liste, on le ressort pour
                relire : il se refait alors tout seul s'il n'est plus à jour, et
                rangé, le point orange dit déjà qu'il ne l'est plus. Le titre écrit
                le long de la poignée dit ce qu'elle ressort. */}
            {overlay && (
                <button
                    ref={handleRef}
                    type="button"
                    onClick={() => {
                        if (tucked && stale) refresh();
                        onToggleTucked();
                    }}
                    aria-expanded={!tucked}
                    aria-controls={contentId}
                    aria-label={tucked ? "Ressortir l'aperçu PDF" : "Ranger l'aperçu PDF sur le côté"}
                    title={tucked ? "Ressortir l'aperçu PDF" : "Ranger l'aperçu PDF sur le côté"}
                    className="flex w-10 shrink-0 flex-col items-center gap-3 border-r border-border bg-muted/40 py-3 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                    {tucked ? <ChevronLeft className="h-5 w-5" aria-hidden="true" /> : <ChevronRight className="h-5 w-5" aria-hidden="true" />}
                    {tucked && (
                        <span aria-hidden="true" className="text-sm font-semibold text-foreground [writing-mode:vertical-rl]">
                            Aperçu PDF
                        </span>
                    )}
                    {tucked && stale && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />}
                </button>
            )}
            <div id={contentId} inert={overlay && tucked} className="flex min-h-0 min-w-0 flex-1 flex-col">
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
                            // L'éditeur demande d'abord pour une mise en page non enregistrée (requestCloseLayout).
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

                {/* La barre « Mise en page » : le volet reste à l'écran quand la liste
                    défile, pas l'en-tête de la page. On ouvre et referme les réglages
                    ici, à côté des pages qu'ils règlent, sans remonter jusqu'au
                    bouton du haut (qui reste, et fait la même chose). Elle est aussi
                    le titre des réglages ouverts. */}
                {/* Ouverte, sans trait dessous : les réglages sont sa suite, et le volet les ferme d'un trait.
                    Au bout de la barre, réglages ouverts : qui a enregistré la mise en page en
                    dernier — elle vaut pour toutes les listes, chaque permanent peut la changer.
                    Là plutôt qu'en tête des réglages, où elle prenait une ligne aux pages. */}
                <div className={`flex min-w-0 items-center ${layoutOpen && layout ? '' : 'border-b border-border'}`}>
                    <h3 className="flex-[1_0_auto]">
                        <button
                            id={layoutBarId}
                            type="button"
                            aria-expanded={layoutOpen}
                            aria-controls={layoutOpen ? layoutPanelId : undefined}
                            onClick={onToggleLayout}
                            className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm font-semibold text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                            <ChevronRight
                                aria-hidden="true"
                                className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${layoutOpen ? 'rotate-90' : ''}`}
                            />
                            Mise en page de toutes les listes
                        </button>
                    </h3>
                    {savedLine && (
                        <p className="min-w-0 truncate pr-4 text-sm text-muted-foreground" title={savedLine}>
                            {savedLine}
                        </p>
                    )}
                </div>

                {layoutOpen && layout && (
                    <ListLayoutPanel
                        id={layoutPanelId}
                        labelledBy={layoutBarId}
                        focusOnOpen={layoutFocus}
                        saved={layout.saved}
                        draft={layout.draft}
                        onDraftChange={(next) => setLayout((prev) => prev && { ...prev, draft: next })}
                        // Le même dessin : l'aperçu n'a pas à se refaire.
                        onSaved={(saved, by) => {
                            setSaver(by);
                            setLayout((prev) => ({ saved, draft: prev && sameListLayout(prev.draft, saved) ? prev.draft : saved }));
                        }}
                        finalizedVersions={saver.finalizedVersions}
                    />
                )}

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
                    // À la souris seulement, en plus : au clavier, la ligne du livre est
                    // déjà dans l'éditeur, et l'aperçu la suit.
                    onClick={goToClickedBook}
                    // Atteignable au clavier : les flèches font défiler les pages.
                    tabIndex={0}
                    role="region"
                    aria-label="Pages de l'aperçu"
                    // Le volet défile seul : arrivé au bout, la molette ne passe pas à la page.
                    className="relative flex-1 overflow-y-auto overscroll-contain bg-muted/40 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                    {preview ? (
                        <div
                            className={`space-y-4 transition-opacity ${stale || isRendering ? 'opacity-60' : ''} ${overlay ? 'mx-auto' : ''}`}
                            style={overlay ? { maxWidth: OVERLAY_PAGE_MAX_PX } : undefined}
                        >
                            {preview.pages.map((page, index) => (
                                // eslint-disable-next-line @next/next/no-img-element -- une image dessinée ici, rien à optimiser
                                <img
                                    key={index}
                                    ref={(el) => {
                                        pageRefs.current[index] = el;
                                    }}
                                    src={page.src}
                                    data-page={index}
                                    alt={`Page ${index + 1} sur ${pageCount}`}
                                    title="Cliquez sur un livre pour le retrouver dans la liste"
                                    style={{ aspectRatio: `1 / ${page.ratio}` }}
                                    className="block w-full cursor-pointer bg-white shadow-sm"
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
            </div>
        </aside>
    );
}
