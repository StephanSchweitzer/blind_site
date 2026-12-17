'use client';

import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { IntentLink } from '@/components/admin/IntentLink';
import { useRouter } from 'next/navigation';
import { ArrowLeft, AudioLines, BadgeCheck, FileText, History, Loader2, MoreHorizontal, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { AideLink } from '@/components/ui/admin/AideLink';
import { StickySubmitBar } from '@/components/ui/admin/StickySubmitBar';
import AudioRecorder from '@/components/AudioRecorder';
import { CoupDeCoeurPDFButton } from '@/admin/CoupDeCoeurPDFButton';
import { useWarnIfUnsavedChanges } from '@/components/userWarnIfUnsavedChanges';
import { toast } from '@/hooks/use-toast';
import { extensionForMimeType } from '@/lib/audio-file-extension';
import { parisDate } from '@/lib/paris-day';
import BooksSection from './books-section';
import { ListBook, ListFeatured, ListNotes, ListStatusBadge, orderedListBooks } from './list-book';
import { PdfPreviewPane, revealEditorRow, type PdfPreviewPaneHandle } from './pdf-preview-pane';
import { FinalizeListDialog, ListVersionsDialog, useListVersions } from './list-versions';
import { listVersionLabel } from '@/lib/books/listVersions';

export interface ListeDeLivresValues {
    title: string;
    description: string;
    audioPath: string | null;
    active: boolean;
    books: ListBook[];
    notes: ListNotes;
    /** Genres et livres dans l'ordre choisi (celui de `books`) ; faux : ordre alphabétique. */
    customOrder: boolean;
    /** Les livres mis « À la une ». */
    featured: ListFeatured;
    /** Le titre de leur section ; vide : « À la une » (lib/books/listGenres.ts, sectionTitle). */
    featuredTitle: string;
}

export interface ListeDeLivresPayload {
    title: string;
    description: string | null;
    audioPath: string | null;
    active: boolean;
    featuredTitle: string | null;
    /** Dans l'ordre affiché ; `position` null partout pour l'ordre alphabétique. */
    books: { bookId: number; note: string | null; position: number | null; featured: boolean }[];
}

interface ListeDeLivresFormProps {
    /** Absent à la création. */
    listId?: number;
    createdAt?: string;
    initialValues: ListeDeLivresValues;
    /** Lève une erreur au message lisible si l'enregistrement échoue. À la création, renvoie l'identifiant de la liste. */
    onSave: (payload: ListeDeLivresPayload) => Promise<{ id: number } | void>;
    onDelete?: () => Promise<void>;
}

const LIST_URL = '/admin/listes-de-livres';

/**
 * L'aperçu PDF prend la moitié droite de l'écran : en dessous de cette
 * largeur, l'éditeur n'y tiendrait plus. Il s'ouvre alors par-dessus
 * l'éditeur, sur toute la largeur, au lieu d'à côté. Le bouton restait masqué
 * en dessous (décembre 2026) : un navigateur zoomé à 125 ou 150 %, ou une
 * fenêtre pas tout à fait agrandie, suffisaient à le faire disparaître sans un
 * mot, et on le croyait supprimé. Une demi-largeur plus étroite n'aurait pas
 * aidé : c'est l'éditeur qui manque de place, et des pages réduites se
 * liraient mal, justement chez qui zoome pour lire plus gros.
 */
const WIDE_QUERY = '(min-width: 1280px)';
const subscribeWide = (onChange: () => void) => {
    const query = window.matchMedia(WIDE_QUERY);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
};
const isWide = () => window.matchMedia(WIDE_QUERY).matches;

/**
 * La barre d'enregistrement donne sa hauteur au formulaire (`--save-bar-h`) :
 * le volet d'aperçu s'arrête juste au-dessus d'elle au lieu de passer dessous.
 * Mesurée plutôt que supposée : elle passe sur deux lignes si le texte grossit.
 */
const measureSaveBar = (bar: HTMLDivElement | null) => {
    const form = bar?.parentElement;
    if (!bar || !form) return;
    const observer = new ResizeObserver(() => form.style.setProperty('--save-bar-h', `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
        observer.disconnect();
        form.style.removeProperty('--save-bar-h');
    };
};

const withNote = (map: ListNotes, bookId: number, note: string | null): ListNotes => {
    const next = { ...map };
    if (note) next[bookId] = note;
    else delete next[bookId];
    return next;
};

/**
 * L'éditeur d'une liste de livres, commun à la création et à la modification.
 *
 * Les deux pages étaient deux copies qui avaient divergé — composants de switch
 * différents, bouton d'enregistrement pleine largeur d'un côté et aligné à
 * droite de l'autre, avertissement de sortie sur une seule, messages d'erreur
 * en anglais sur l'autre. Elles ne diffèrent plus que par ce qu'elles chargent
 * et la route qu'elles appellent.
 */
export default function ListeDeLivresForm({ listId, createdAt, initialValues, onSave, onDelete }: ListeDeLivresFormProps) {
    const router = useRouter();
    const isNew = listId === undefined;

    const [title, setTitle] = useState(initialValues.title);
    const [description, setDescription] = useState(initialValues.description);
    const [active, setActive] = useState(initialValues.active);
    const [audioPath, setAudioPath] = useState(initialValues.audioPath);
    const [books, setBooks] = useState<ListBook[]>(initialValues.books);
    const [notes, setNotes] = useState<ListNotes>(initialValues.notes);
    const [customOrder, setCustomOrder] = useState(initialValues.customOrder);
    const [featured, setFeatured] = useState<ListFeatured>(initialValues.featured);
    const [featuredTitle, setFeaturedTitle] = useState(initialValues.featuredTitle);
    // La liste telle qu'enregistrée, à laquelle « Modifications non
    // enregistrées » se compare. Elle avance à chaque enregistrement — on reste
    // sur la page — et à chaque note posée seule (saveNote).
    const [saved, setSaved] = useState<ListeDeLivresValues>(initialValues);
    const [tempAudioBlob, setTempAudioBlob] = useState<Blob | null>(null);
    const [isReplacingAudio, setIsReplacingAudio] = useState(false);

    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDeleteOpen, setIsDeleteOpen] = useState(false);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Les versions finalisées (lib/books/listVersions.ts) : une trace interne de
    // la liste présentée à l'administration, contenu et mise en page. Relues à
    // chaque enregistrement (`saved`), pour que « modifiée depuis » le suive.
    const versions = useListVersions(listId, saved);
    const lastVersion = versions.data?.versions[0];
    const [isFinalizeOpen, setIsFinalizeOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);

    // Fermé à l'ouverture de la page, et rien n'est retenu : l'éditeur garde
    // toute la largeur tant qu'on ne demande pas l'aperçu.
    const [previewWanted, setPreviewWanted] = useState(false);
    const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
    const previewOpen = !isNew && previewWanted;
    // Côte à côte sur un grand écran ; ailleurs, par-dessus l'éditeur, qu'on
    // range au bord de l'écran pour corriger la liste et qu'on ressort pour la
    // relire, sans refermer l'aperçu ni attendre qu'il se refasse en entier.
    const split = previewOpen && wide;
    const overlay = previewOpen && !wide;
    const [collapsed, setCollapsed] = useState(false);
    const tucked = overlay && collapsed;
    const covering = overlay && !collapsed;
    const previewId = useId();
    const previewButtonRef = useRef<HTMLButtonElement>(null);
    // « Mise en page » (commune à toutes les listes) : ses réglages s'ouvrent en
    // tête de l'aperçu, pour voir les pages changer en réglant. Le bouton est ici,
    // avec ceux du PDF ; la mise en page en cours vit dans le volet, qui demande
    // avant de la perdre (requestCloseLayout).
    const [layoutWanted, setLayoutWanted] = useState(false);
    // Ouverts depuis le bouton de l'en-tête (le focus les rejoint) ou depuis la barre du volet (il y reste).
    const [layoutFromHeader, setLayoutFromHeader] = useState(false);
    const layoutOpen = previewOpen && layoutWanted;
    const layoutPanelId = useId();
    const paneRef = useRef<PdfPreviewPaneHandle>(null);
    // Réglée dans le volet sans être enregistrée : l'impression le dit avant (CoupDeCoeurPDFButton).
    const [layoutUnsaved, setLayoutUnsaved] = useState(false);
    const closeLayoutThen = (close: () => void) => (paneRef.current ? paneRef.current.requestCloseLayout(close) : close());
    const togglePreview = (open: boolean) => {
        if (open) {
            setPreviewWanted(true);
            setCollapsed(false);
        } else
            closeLayoutThen(() => {
                setPreviewWanted(false);
                setLayoutWanted(false);
            });
    };
    // Ressorti depuis l'en-tête ou « Mise en page » : refait s'il n'est plus à jour, comme par sa poignée.
    const untuck = () => {
        paneRef.current?.refreshIfStale();
        setCollapsed(false);
    };
    // Par-dessus l'éditeur, un clic sur un livre de l'aperçu range le volet pour
    // montrer sa ligne : sinon elle resterait cachée dessous.
    const showBookInEditor = (bookId: number) => {
        setCollapsed(true);
        requestAnimationFrame(() => revealEditorRow(bookId));
    };
    // Refermé, le volet qui couvrait l'éditeur rend le focus au bouton qui l'a
    // ouvert : l'en-tête était inerte dessous, le focus n'y était plus.
    const wasOverlay = useRef(false);
    useEffect(() => {
        if (wasOverlay.current && !previewOpen) previewButtonRef.current?.focus({ preventScroll: true });
        wasOverlay.current = overlay;
    }, [overlay, previewOpen]);
    const toggleLayout = (fromHeader: boolean) => {
        if (tucked) {
            untuck();
            setLayoutWanted(true);
            setLayoutFromHeader(fromHeader);
        } else if (!layoutOpen) {
            setPreviewWanted(true);
            setLayoutWanted(true);
            setLayoutFromHeader(fromHeader);
            setCollapsed(false);
        } else closeLayoutThen(() => setLayoutWanted(false));
    };
    // Tout ce que le PDF imprime : l'aperçu se dit « pas à jour » dès que cela change.
    const previewRevision = useMemo(
        () => JSON.stringify([title, description, featuredTitle.trim(), customOrder, orderedListBooks(books, customOrder, featured), notes]),
        [title, description, featuredTitle, customOrder, books, notes, featured]
    );

    const isDirty = useMemo(() => {
        // Les livres et leur note : la note d'un livre retiré de la liste ne compte pas.
        const entries = (list: ListBook[], map: ListNotes) =>
            JSON.stringify(
                list
                    .map((book): [number, string | null] => [book.id, map[book.id] ?? null])
                    .sort((a, b) => a[0] - b[0])
            );
        // L'ordre ne compte que s'il est choisi : en alphabétique, il découle des livres.
        const order = (list: ListBook[], custom: boolean, une: ListFeatured) =>
            custom ? JSON.stringify(orderedListBooks(list, true, une).map((book) => book.id)) : 'alphabétique';
        // La une d'un livre retiré de la liste ne compte pas.
        const featuredIds = (list: ListBook[], une: ListFeatured) =>
            JSON.stringify(list.filter((book) => une.has(book.id)).map((book) => book.id).sort((a, b) => a - b));
        return (
            title !== saved.title ||
            description !== saved.description ||
            active !== saved.active ||
            featuredTitle.trim() !== saved.featuredTitle.trim() ||
            audioPath !== saved.audioPath ||
            tempAudioBlob !== null ||
            entries(books, notes) !== entries(saved.books, saved.notes) ||
            order(books, customOrder, featured) !== order(saved.books, saved.customOrder, saved.featured) ||
            featuredIds(books, featured) !== featuredIds(saved.books, saved.featured)
        );
    }, [title, description, active, featuredTitle, audioPath, tempAudioBlob, books, notes, customOrder, featured, saved]);

    // Un livre déjà enregistré dans la liste a sa ligne en base : sa note s'y
    // enregistre aussitôt. Un livre ajouté depuis, ou une liste pas encore
    // créée, n'en a pas : sa note part avec « Enregistrer ».
    const savedBookIds = useMemo(() => new Set(saved.books.map((book) => book.id)), [saved.books]);
    const savesNoteNow = (bookId: number) => listId !== undefined && savedBookIds.has(bookId);

    const saveNote = async (bookId: number, note: string | null) => {
        if (savesNoteNow(bookId)) {
            const res = await fetch(`/api/listes-de-livres/${listId}/books/${bookId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ note }),
            });
            if (!res.ok) throw new Error("La note n'a pas pu être enregistrée. Réessayez.");
            setSaved((prev) => ({ ...prev, notes: withNote(prev.notes, bookId, note) }));
        }
        setNotes((prev) => withNote(prev, bookId, note));
    };

    const { navigateWithoutWarning } = useWarnIfUnsavedChanges({
        unsaved: isDirty && !isSaving && !isDeleting,
        prompt: {
            description:
                'Les modifications de cette liste de livres ne sont pas enregistrées.\n\n' +
                'Pour les garder, cliquez sur « Enregistrer » en bas de la page ; sinon quittez la page.',
        },
    });

    // La liste enregistrée imprimerait la même chose que la dernière version.
    // Avec des modifications en cours, jamais grisé : « Enregistrer et
    // finaliser » les enregistre d'abord (et si elles ramènent la liste à
    // l'identique, la route le dit dans la fenêtre).
    const nothingToFinalize = !isDirty && lastVersion !== undefined && versions.data?.changedSinceLast === false;
    const openFinalize = () => {
        setIsMenuOpen(false);
        setIsFinalizeOpen(true);
    };
    // Qui finalise avec des modifications en cours veut les y voir : la fenêtre
    // enregistre d'abord, plutôt que de proposer une version sans elles.
    const saveBeforeFinalize = async (): Promise<string | null> => {
        // Les mêmes refus que « Enregistrer », dits avec ses mots, et en tête de
        // l'éditeur comme après un échec d'enregistrement.
        if (missing) {
            const message = `La liste ne peut pas être enregistrée : ${missing.charAt(0).toLowerCase()}${missing.slice(1)}.`;
            setError(message);
            return message;
        }
        if (isSaving || isDeleting) return 'Un enregistrement est déjà en cours. Réessayez dans un instant.';
        return save({ quiet: true });
    };

    const leave = () => {
        navigateWithoutWarning(LIST_URL);
        router.refresh();
    };

    const missing = title.trim() === '' ? 'Donnez un titre à la liste' : books.length === 0 ? 'Ajoutez au moins un livre' : null;
    const canSave = title.trim() !== '' && books.length > 0 && !isSaving && !isDeleting;

    const handleSubmit = async (e: React.FormEvent) => {
        // Les fenêtres de la section Livres (nouvelle fiche, modification d'un
        // livre) ont leurs propres formulaires, rendus en portail : leur
        // `submit` remonte quand même jusqu'ici par l'arbre React.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!canSave) return;
        await save();
    };

    /**
     * Enregistre la liste. Rend null si tout est enregistré, sinon le message
     * d'erreur, déjà affiché en tête de l'éditeur. Appelé par « Enregistrer »,
     * et par « Enregistrer et finaliser » (`quiet` : le message « Version N
     * finalisée » dira les deux).
     */
    const save = async ({ quiet = false }: { quiet?: boolean } = {}): Promise<string | null> => {
        setIsSaving(true);
        setError(null);

        try {
            let finalAudioPath = audioPath;
            if (tempAudioBlob) {
                const filename = `coup_description_${Date.now()}.${extensionForMimeType(tempAudioBlob.type)}`;
                const audioFormData = new FormData();
                audioFormData.append('audio', tempAudioBlob, filename);
                const uploadRes = await fetch('/api/upload-audio', { method: 'POST', body: audioFormData });
                if (!uploadRes.ok) throw new Error("Échec de l'envoi de l'enregistrement audio.");
                finalAudioPath = (await uploadRes.json()).filepath;
            }

            // Dans l'ordre affiché : en ordre choisi, le rang de chaque livre
            // est sa place ici, et celui d'un genre la place de son premier livre.
            const ordered = orderedListBooks(books, customOrder, featured);
            const payload: ListeDeLivresPayload = {
                title: title.trim(),
                description: description.trim() || null,
                audioPath: finalAudioPath || null,
                active,
                featuredTitle: featuredTitle.trim() || null,
                books: ordered.map((book, index) => ({
                    bookId: book.id,
                    note: notes[book.id] ?? null,
                    position: customOrder ? index : null,
                    featured: featured.has(book.id),
                })),
            };
            const created = await onSave(payload);

            // Une liste créée s'ouvre à sa propre page : elle existe désormais,
            // avec son bouton d'impression, et ses notes s'enregistrent seules.
            if (isNew) {
                if (created) navigateWithoutWarning(`${LIST_URL}/${created.id}`);
                else leave();
                return null;
            }

            // Une liste modifiée reste ouverte. Revenir au tableau après chaque
            // enregistrement décourageait d'enregistrer en cours de route, et
            // obligeait à rouvrir la liste pour l'imprimer ou la poursuivre.
            const next: ListeDeLivresValues = {
                title: payload.title,
                description: payload.description ?? '',
                audioPath: payload.audioPath,
                active,
                books: ordered,
                notes: Object.fromEntries(
                    books.filter((book) => notes[book.id]).map((book) => [book.id, notes[book.id]])
                ),
                customOrder,
                featured: new Set(ordered.filter((book) => featured.has(book.id)).map((book) => book.id)),
                featuredTitle: payload.featuredTitle ?? '',
            };
            setBooks(ordered);
            setFeatured(next.featured);
            setFeaturedTitle(next.featuredTitle);
            setTitle(next.title);
            setDescription(next.description);
            setAudioPath(next.audioPath);
            setTempAudioBlob(null);
            setIsReplacingAudio(false);
            setNotes(next.notes);
            setSaved(next);
            setIsSaving(false);
            if (!quiet) toast({ title: 'Liste enregistrée' });
            return null;
        } catch (err) {
            const message = err instanceof Error ? err.message : "Échec de l'enregistrement de la liste de livres.";
            setError(message);
            setIsSaving(false);
            return message;
        }
    };

    const handleDelete = async () => {
        if (!onDelete) return;
        setIsDeleting(true);
        setError(null);
        try {
            await onDelete();
            leave();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Échec de la suppression de la liste de livres.');
            setIsDeleting(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {/* ── en-tête ─────────────────────────────────────────────── */}
            <div className={`space-y-3 ${tucked ? 'pr-8' : ''}`} inert={covering}>
                <IntentLink
                    href={LIST_URL}
                    className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                    <ArrowLeft className="h-4 w-4" /> Listes de livres
                </IntentLink>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            {/* Le titre de la liste plutôt que « Modifier la liste de
                                livres » : le lien de retour dit déjà où l'on est, et
                                le sous-titre répétait ce titre entre guillemets. */}
                            <h1 className="break-words text-2xl font-bold text-foreground">
                                {isNew ? 'Nouvelle liste de livres' : saved.title}
                            </h1>
                            {/* Pas de statut avant la création : une liste qui
                                n'existe pas encore n'est ni visible ni masquée. */}
                            {!isNew && <ListStatusBadge active={active} />}
                            <AideLink section="liste-de-livres" />
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {isNew
                                ? 'Choisissez les livres, ajoutez si vous le souhaitez une présentation audio, puis rendez-la visible quand elle est prête.'
                                : `Liste de livres${createdAt ? ` créée le ${parisDate(createdAt)}` : ''}`}
                            {/* Un fait, en gris comme la date de création — pas un badge :
                                il ouvre l'historique des versions finalisées. */}
                            {lastVersion && (
                                <>
                                    {' · '}
                                    <button
                                        type="button"
                                        aria-haspopup="dialog"
                                        onClick={() => setIsHistoryOpen(true)}
                                        className="underline underline-offset-2 hover:text-foreground"
                                    >
                                        {listVersionLabel(lastVersion).toLowerCase()} finalisée le {parisDate(lastVersion.createdAt)}
                                    </button>
                                    {versions.data?.changedSinceLast && ', modifiée depuis'}
                                </>
                            )}
                        </p>
                    </div>
                    {!isNew && (
                        <div className="flex items-center gap-2">
                            {/* Le PDF tel qu'il s'imprimerait, modifications non enregistrées
                                comprises : c'est ce que reçoivent les auditeurs, et ses sauts
                                de page ne se voient nulle part ailleurs. À côté de « Imprimer »
                                plutôt que dans la barre d'enregistrement : là, entre « Fermer »
                                et « Enregistrer », il passait pour une façon de plus de
                                quitter l'éditeur ; ici son voisin dit de quel PDF il s'agit.
                                Ouvert, le volet porte lui-même « Actualiser », son point
                                orange et sa croix, et suit la liste : on ne revient en haut
                                que pour l'ouvrir. */}
                            <Button
                                ref={previewButtonRef}
                                type="button"
                                variant="outline"
                                aria-expanded={previewOpen && !tucked}
                                aria-controls={previewOpen ? previewId : undefined}
                                // Rangé au bord de l'écran, le bouton le ressort plutôt que de le fermer.
                                onClick={() => (tucked ? untuck() : togglePreview(!previewOpen))}
                                className={`flex items-center gap-2 border-border text-foreground hover:bg-muted ${previewOpen ? 'bg-muted' : 'bg-card'}`}
                            >
                                <FileText className="h-4 w-4" />
                                Aperçu PDF
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                aria-expanded={layoutOpen && !tucked}
                                aria-controls={layoutOpen ? layoutPanelId : undefined}
                                onClick={() => toggleLayout(true)}
                                className={`flex items-center gap-2 border-border text-foreground hover:bg-muted ${layoutOpen ? 'bg-muted' : 'bg-card'}`}
                            >
                                <SlidersHorizontal className="h-4 w-4" />
                                Mise en page
                            </Button>
                            <CoupDeCoeurPDFButton coupDeCoeurId={listId} unsaved={isDirty} unsavedLayout={layoutUnsaved} />
                            <Popover
                                open={isMenuOpen}
                                onOpenChange={(open) => {
                                    if (open) versions.refresh();
                                    setIsMenuOpen(open);
                                }}
                            >
                                <PopoverTrigger asChild>
                                    <Button type="button" variant="outline" size="icon" className="h-9 w-9" aria-label="Plus d'actions">
                                        <MoreHorizontal />
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="w-56 p-1 bg-card border-border">
                                    {/* Grisé quand la liste imprimerait la même chose que la dernière
                                        version : finaliser n'y ajouterait rien (la route le refuse
                                        aussi). aria-disabled plutôt que disabled : l'élément reste
                                        atteignable au clavier, et sa raison se fait entendre. Seuls l'icône et
                                        le libellé pâlissent : la raison reste lisible. */}
                                    <button
                                        type="button"
                                        aria-disabled={nothingToFinalize || undefined}
                                        className={`flex w-full items-start gap-2 rounded-sm px-3 py-2 text-left text-sm text-foreground ${nothingToFinalize ? 'cursor-default' : 'hover:bg-muted'}`}
                                        onClick={() => {
                                            if (!nothingToFinalize) void openFinalize();
                                        }}
                                    >
                                        <BadgeCheck className={`mt-0.5 h-4 w-4 shrink-0 ${nothingToFinalize ? 'opacity-50' : ''}`} />
                                        <span>
                                            <span className={nothingToFinalize ? 'opacity-50' : undefined}>Finaliser la liste…</span>
                                            {nothingToFinalize && lastVersion && (
                                                <span className="block text-xs text-muted-foreground">
                                                    {/* « enregistré » quand l'aperçu montre une autre mise en
                                                        page : elle n'entrerait pas dans la version. */}
                                                    {`Aucun changement${layoutUnsaved ? ' enregistré' : ''} depuis la ${listVersionLabel(lastVersion).toLowerCase()}`}
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                    {/* Toujours là, même sans version : c'est ici qu'on les cherche.
                                        Le lien « finalisée le … » sous le titre n'existe qu'une fois
                                        la liste finalisée. */}
                                    <button
                                        type="button"
                                        className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-sm text-foreground hover:bg-muted"
                                        onClick={() => {
                                            setIsMenuOpen(false);
                                            setIsHistoryOpen(true);
                                        }}
                                    >
                                        <History className="h-4 w-4" /> Versions finalisées
                                        {versions.data && versions.data.versions.length > 0 && ` (${versions.data.versions.length})`}
                                    </button>
                                    <button
                                        type="button"
                                        className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-sm text-red-600 hover:bg-red-500/10 dark:text-red-400"
                                        onClick={() => {
                                            setIsMenuOpen(false);
                                            setIsDeleteOpen(true);
                                        }}
                                    >
                                        <Trash2 className="h-4 w-4" /> Supprimer la liste
                                    </button>
                                </PopoverContent>
                            </Popover>
                        </div>
                    )}
                </div>
            </div>

            {/* Volet ouvert sur un grand écran : l'éditeur à gauche, l'aperçu PDF à
                droite. Ailleurs, l'aperçu le couvre, et l'éditeur dessous est
                inerte : le clavier ne s'y perd pas derrière le volet. Rangé au
                bord de l'écran, seule sa poignée dépasse, et l'éditeur lui laisse
                sa place (pr-8) pour qu'elle ne cache rien. */}
            <div className={split ? 'grid grid-cols-2 items-start gap-6' : undefined}>
            <div className={`min-w-0 space-y-6 ${tucked ? 'pr-8' : ''}`} inert={covering}>
            {error && (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            {/* Deux colonnes d'égale hauteur, sans vide : la visibilité rejoint
                la présentation audio à droite, et la description, à gauche,
                prend la hauteur qui reste. Seule, la carte audio s'étirait
                jusqu'au bas des Informations autour de deux boutons. Sur une
                demi-largeur (aperçu ouvert), elles ne se mettent côte à côte
                que sur un très grand écran. */}
            <div className={`grid gap-6 ${split ? '2xl:grid-cols-5' : 'lg:grid-cols-5'}`}>
                {/* ── informations ────────────────────────────────────── */}
                <Card className={`flex min-w-0 flex-col bg-card border-border ${split ? '2xl:col-span-3' : 'lg:col-span-3'}`}>
                    <CardHeader className="pb-4">
                        <CardTitle as="h2" className="text-lg text-foreground">Informations</CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col gap-5">
                        <div className="space-y-2">
                            <label htmlFor="title" className="text-sm font-medium text-foreground">
                                Titre <span className="text-muted-foreground">*</span>
                            </label>
                            <Input
                                id="title"
                                required
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Par exemple : Liste de septembre 2026"
                                className="bg-field border-border text-foreground placeholder:text-muted-foreground"
                            />
                        </div>

                        <div className="flex flex-1 flex-col gap-2">
                            <label htmlFor="description" className="text-sm font-medium text-foreground">
                                Description <span className="font-normal text-muted-foreground">(facultative)</span>
                            </label>
                            <Textarea
                                id="description"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Informations générales affichées en haut de la liste de livres"
                                className="min-h-[120px] flex-1 bg-field border-border text-foreground placeholder:text-muted-foreground"
                            />
                        </div>
                    </CardContent>
                </Card>

                <div className={`flex min-w-0 flex-col gap-6 ${split ? '2xl:col-span-2' : 'lg:col-span-2'}`}>
                    {/* ── visibilité ──────────────────────────────────── */}
                    <Card className="bg-card border-border">
                        <label htmlFor="active" className="flex cursor-pointer items-center justify-between gap-4 p-5">
                            {/* L'interrupteur dit l'état ; la phrase dessous le répétait. */}
                            <div className="text-base font-semibold text-foreground">Visible sur le site public</div>
                            <Switch id="active" checked={active} onCheckedChange={setActive} />
                        </label>
                    </Card>

                    {/* ── présentation audio ──────────────────────────── */}
                    <Card className="flex flex-1 flex-col bg-card border-border">
                        <CardHeader className="pb-4">
                            <CardTitle as="h2" className="text-lg text-foreground">Présentation audio</CardTitle>
                            <CardDescription>
                                Facultative : une brève introduction enregistrée pour les auditeurs.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col gap-3">
                            {audioPath && !isReplacingAudio ? (
                                <div className="flex flex-1 flex-col justify-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
                                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                                        <AudioLines className="h-4 w-4 text-primary" aria-hidden="true" />
                                        Présentation enregistrée
                                    </div>
                                    <audio src={audioPath} controls className="w-full" />
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" variant="outline" size="sm" onClick={() => setIsReplacingAudio(true)}>
                                            Remplacer
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                            onClick={() => setAudioPath(null)}
                                        >
                                            Retirer
                                        </Button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <AudioRecorder
                                        className="flex-1"
                                        idleTitle={audioPath && isReplacingAudio ? 'Nouvelle présentation audio' : undefined}
                                        onConfirm={setTempAudioBlob}
                                        onClear={() => setTempAudioBlob(null)}
                                    />
                                    {audioPath && isReplacingAudio && (
                                        <button
                                            type="button"
                                            className="self-start text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                            onClick={() => {
                                                setTempAudioBlob(null);
                                                setIsReplacingAudio(false);
                                            }}
                                        >
                                            Garder l&apos;audio actuel
                                        </button>
                                    )}
                                    {!audioPath && saved.audioPath && (
                                        <button
                                            type="button"
                                            className="self-start text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                            onClick={() => setAudioPath(saved.audioPath)}
                                        >
                                            Remettre l&apos;audio retiré
                                        </button>
                                    )}
                                </>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>

            {/* ── livres ──────────────────────────────────────────────── */}
            <BooksSection
                books={books}
                setBooks={setBooks}
                notes={notes}
                customOrder={customOrder}
                setCustomOrder={setCustomOrder}
                featured={featured}
                setFeatured={setFeatured}
                featuredTitle={featuredTitle}
                setFeaturedTitle={setFeaturedTitle}
                onSaveNote={saveNote}
                savesNoteNow={savesNoteNow}
                listId={listId}
                narrow={split}
            />
            </div>

            {previewOpen && (
                <PdfPreviewPane
                    id={previewId}
                    input={{ listId, title, description, books, notes, customOrder, featured, featuredTitle }}
                    revision={previewRevision}
                    onClose={() => togglePreview(false)}
                    overlay={overlay}
                    tucked={tucked}
                    onToggleTucked={() => setCollapsed((value) => !value)}
                    onShowBook={overlay ? showBookInEditor : undefined}
                    layoutOpen={layoutOpen}
                    layoutPanelId={layoutPanelId}
                    onToggleLayout={() => toggleLayout(false)}
                    layoutFocus={layoutFromHeader}
                    onLayoutDirtyChange={setLayoutUnsaved}
                    ref={paneRef}
                />
            )}
            </div>

            {/* ── barre d'enregistrement ──────────────────────────────────
                Collante : une liste d'une trentaine de livres repousse le
                bouton loin sous le pli, et c'est pourtant le geste qui compte.
                Hors des colonnes : elle garde toute la largeur, aperçu ouvert
                ou non, et le volet s'arrête au-dessus d'elle (measureSaveBar).
                Posée au bas de l'écran et pleine, comme celle des autres
                formulaires, plutôt qu'une carte flottante : flottante, on voyait
                la liste continuer dessous et au travers, quand le volet, lui,
                s'arrêtait au-dessus. Pleine, elle borne l'écran en bas comme
                l'en-tête en haut, et les deux colonnes s'y arrêtent pareil.
                z-30 plutôt que le z-10 du composant, gardé de la barre flottante. */}
            <StickySubmitBar ref={measureSaveBar} className="z-30 flex flex-wrap items-center justify-between gap-3">
                <div className={`items-center gap-2 text-sm ${isDirty || missing ? 'flex' : 'hidden sm:flex'}`}>
                    {isDirty ? (
                        <>
                            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                            <span className="text-foreground">Modifications non enregistrées</span>
                        </>
                    ) : (
                        // Une liste pas encore créée n'a rien à modifier : seul ce
                        // qui manque pour la créer y a sa place.
                        !isNew && <span className="text-muted-foreground">Aucune modification</span>
                    )}
                    {missing && (
                        <span className="text-muted-foreground">
                            {isDirty || !isNew ? '· ' : ''}
                            {missing}
                        </span>
                    )}
                </div>
                <div className="ml-auto flex gap-2">
                    <Button type="button" variant="outline" onClick={leave} disabled={isSaving || isDeleting}>
                        {/* Rien à annuler une fois tout enregistré : le bouton ne fait plus que sortir. */}
                        {isDirty || isNew ? 'Annuler' : 'Fermer'}
                    </Button>
                    <Button type="submit" disabled={!canSave} variant="save">
                        {isSaving && <Loader2 className="animate-spin" />}
                        {isSaving ? 'Enregistrement…' : isNew ? 'Créer la liste' : 'Enregistrer'}
                    </Button>
                </div>
            </StickySubmitBar>

            {isFinalizeOpen && listId !== undefined && (
                <FinalizeListDialog
                    listId={listId}
                    unsaved={isDirty ? { publicVisible: active } : null}
                    unsavedLayout={layoutUnsaved}
                    saveFirst={saveBeforeFinalize}
                    onClose={() => setIsFinalizeOpen(false)}
                    onFinalized={(version) => {
                        versions.add(version);
                        setIsFinalizeOpen(false);
                        toast({ title: `${listVersionLabel(version)} finalisée` });
                    }}
                />
            )}
            {isHistoryOpen && listId !== undefined && (
                <ListVersionsDialog
                    listId={listId}
                    versions={versions.data?.versions ?? null}
                    onClose={() => setIsHistoryOpen(false)}
                    failed={versions.failed}
                    onDeleted={versions.remove}
                />
            )}

            <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
                <AlertDialogContent className="bg-card border-border">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-foreground">Supprimer cette liste de livres ?</AlertDialogTitle>
                        <AlertDialogDescription>
                            La liste « {saved.title} » sera supprimée, et retirée du site si elle y est
                            visible. Les livres eux-mêmes restent au catalogue. Cette action est irréversible.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Annuler</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => void handleDelete()}
                            className="bg-red-600 text-white hover:bg-red-700"
                        >
                            Supprimer
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </form>
    );
}
