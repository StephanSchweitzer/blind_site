import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, BookPlus, Check, Loader2, Pencil, Plus, Search, Star, Undo2, X } from 'lucide-react';
import { useDebounce } from 'use-debounce';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { BookModalBackend } from "@/admin/BookModalBackend";
import { EditBookModal } from '@/admin/EditBookModal';
import { RecordLoadError, useRecordLoader } from '@/hooks/useRecordLoader';
import { BookFormData } from "@/admin/BookFormBackendBase";
import { toast } from "@/hooks/use-toast";
import { calendarYear } from '@/lib/calendar-date';
import { parisDate } from '@/lib/paris-day';
import { cn } from '@/lib/utils';
import { ListRef } from './list-membership';
import { BookBadges, ListBook, ListFeatured, ListNotes, listBookGroups, orderedListBooks } from './list-book';
import { LIST_BOOK_ROW_ATTR } from './pdf-preview-pane';
import { sectionSpine } from '@/lib/books/genreFamily';
import { FEATURED_SECTION, FEATURED_TITLE_MAX, listGenreOf, sectionTitle } from '@/lib/books/listGenres';
import { ListNoteDialog } from './list-note-dialog';
import { ListOrderEditor, rang } from './list-order-editor';
import { RecentBooksControl, RecentBooksDialog, useRecentWindow } from './recent-books-picker';

interface BooksSectionProps {
    books: ListBook[];
    setBooks: React.Dispatch<React.SetStateAction<ListBook[]>>;
    notes: ListNotes;
    /** Vrai quand genres et livres suivent l'ordre de `books` plutôt que l'alphabet. */
    customOrder: boolean;
    setCustomOrder: (custom: boolean) => void;
    /** Les livres mis « À la une » : sortis de leur genre, dans une section à part. */
    featured: ListFeatured;
    setFeatured: (featured: ListFeatured) => void;
    /** Le titre de cette section pour la liste ; vide : « À la une ». Réglé dans « Réorganiser ». */
    featuredTitle: string;
    setFeaturedTitle: (title: string) => void;
    /** Enregistre aussitôt la note d'un livre déjà enregistré dans la liste, sinon la garde pour « Enregistrer ». */
    onSaveNote: (bookId: number, note: string | null) => Promise<void>;
    savesNoteNow: (bookId: number) => boolean;
    /** La liste en cours d'édition, exclue des avertissements « déjà dans ». */
    listId?: number;
    /**
     * L'aperçu PDF est ouvert : le tableau n'a qu'une demi-largeur. La date d'ajout au
     * catalogue, la colonne la moins utile pour relire la liste, ne revient que sur
     * un très grand écran — sinon les boutons de chaque ligne sortaient du cadre.
     */
    narrow?: boolean;
}

/**
 * Les livres de la liste — ce qui est dans le tableau est ce qui sera enregistré.
 *
 * Il y avait autrefois un troisième état, « affiché mais décoché », hérité du
 * temps où la page chargeait d'office des centaines de nouveautés à trier. Il
 * fallait alors un compteur « N sélectionnés sur M » pour l'expliquer. Tous les
 * ajouts étant désormais délibérés (nouveautés, recherche, nouvelle fiche), une
 * ligne est dans la liste ou n'y est pas : on la retire, et les cases ne servent
 * qu'à retirer plusieurs livres d'un coup.
 */
export default function BooksSection({
    books,
    setBooks,
    notes,
    customOrder,
    setCustomOrder,
    featured,
    setFeatured,
    featuredTitle,
    setFeaturedTitle,
    onSaveNote,
    savesNoteNow,
    listId,
    narrow = false,
}: BooksSectionProps) {
    const win = useRecentWindow();
    const [isRecentOpen, setIsRecentOpen] = useState(false);
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [noteBook, setNoteBook] = useState<ListBook | null>(null);
    // Le dernier retrait, pour « Annuler » : l'état complet d'avant, effacé dès
    // que la liste change autrement.
    const [undo, setUndo] = useState<{ snapshot: ListBook[]; count: number } | null>(null);

    // Les listes qui contiennent déjà chaque livre, la liste en cours
    // d'édition exclue — elle n'est pas « une autre liste ». Chargée une fois
    // au montage : voir /api/listes-de-livres/memberships pour pourquoi tout
    // arrive d'un bloc plutôt que par identifiants.
    const [membership, setMembership] = useState<Map<number, ListRef[]>>(new Map());

    useEffect(() => {
        const loadMemberships = async () => {
            try {
                const response = await fetch('/api/listes-de-livres/memberships');
                if (!response.ok) return;

                const data: {
                    lists?: Record<string, { title: string; active: boolean }>;
                    books?: Record<string, number[]>;
                } = await response.json();

                const next = new Map<number, ListRef[]>();
                Object.entries(data.books ?? {}).forEach(([bookId, listIds]) => {
                    const refs = listIds
                        .filter((id) => id !== listId)
                        .map((id) => ({
                            id,
                            title: data.lists?.[id]?.title ?? `n°${id}`,
                            active: data.lists?.[id]?.active ?? true,
                        }));
                    if (refs.length > 0) next.set(Number(bookId), refs);
                });
                setMembership(next);
            } catch (error) {
                // L'avertissement est un confort : son absence ne doit pas
                // empêcher de composer la liste.
                console.error('Error loading coups de coeur memberships:', error);
            }
        };

        void loadMemberships();
    }, [listId]);

    const inListIds = useMemo(() => new Set(books.map((book) => book.id)), [books]);
    // Une case cochée sur un livre retiré entre-temps ne compte plus.
    const selectedIds = books.filter((book) => selected.has(book.id)).map((book) => book.id);
    const allSelected = books.length > 0 && selectedIds.length === books.length;
    const alreadyListed = books.filter((book) => membership.has(book.id));

    /**
     * Ajouts délibérés, sans doublon. Le tableau est rangé par genre : en ordre
     * alphabétique, un livre ajouté prend sa place d'office ; en ordre choisi,
     * il arrive à la fin de son genre (ou son genre, nouveau, à la fin).
     */
    const addBooks = (incoming: ListBook[]) => {
        if (incoming.length === 0) return;
        const ids = new Set(incoming.map((book) => book.id));
        setBooks((prev) => [...prev.filter((book) => !ids.has(book.id)), ...incoming]);
        setUndo(null);
    };

    // ── ordre ────────────────────────────────────────────────────────────
    // Les sections une fois chacune, dans l'ordre du site et du PDF : « À la
    // une » s'il y en a, puis les genres. Déplacer une section emporte ses
    // livres ; un livre ne bouge qu'au sein de sa section — l'étoile seule le
    // fait passer de son genre à la une, et retour.
    const groups = useMemo(() => listBookGroups(books, customOrder, featured), [books, customOrder, featured]);
    // « Réorganiser » : le tableau cède la place au plan de la liste (ListOrderEditor).
    // Un seul livre n'a rien à ranger : le mode se referme de lui-même.
    const [orderingWanted, setOrdering] = useState(false);
    const ordering = orderingWanted && books.length > 1;
    // Après un déplacement au clavier, le focus revient sur la poignée utilisée :
    // la ligne a changé de place dans le DOM, et le focus serait tombé sur la page.
    const pendingFocus = useRef<string | null>(null);
    const [moveMessage, setMoveMessage] = useState('');
    useEffect(() => {
        const key = pendingFocus.current;
        if (!key) return;
        pendingFocus.current = null;
        document.querySelector<HTMLElement>(`[data-order-handle="${CSS.escape(key)}"]`)?.focus();
    });

    const applyOrder = (next: [string, ListBook[]][]) => {
        setBooks(next.flatMap(([, group]) => group));
        setCustomOrder(true);
    };

    const reorderSections = (names: string[]) => {
        const bySection = new Map(groups);
        applyOrder(names.flatMap((name) => (bySection.has(name) ? [[name, bySection.get(name)!] as [string, ListBook[]]] : [])));
    };

    const reorderBooks = (section: string, ids: number[]) => {
        const byId = new Map(books.map((book) => [book.id, book]));
        applyOrder(groups.map(([name, group]) => [name, name === section ? ids.flatMap((id) => byId.get(id) ?? []) : group]));
    };

    const moveSection = (name: string, step: -1 | 1, focusKey: string) => {
        const names = groups.map(([section]) => section);
        const index = names.indexOf(name);
        const target = index + step;
        if (index < 0 || target < 0 || target >= names.length) return;
        [names[index], names[target]] = [names[target], names[index]];
        reorderSections(names);
        pendingFocus.current = focusKey;
        setMoveMessage(`« ${name} » : ${rang(target + 1)} sur ${names.length}.`);
    };

    const moveBook = (section: string, id: number, step: -1 | 1, focusKey: string) => {
        const group = groups.find(([name]) => name === section)?.[1] ?? [];
        const ids = group.map((book) => book.id);
        const index = ids.indexOf(id);
        const target = index + step;
        if (index < 0 || target < 0 || target >= ids.length) return;
        [ids[index], ids[target]] = [ids[target], ids[index]];
        reorderBooks(section, ids);
        pendingFocus.current = focusKey;
        setMoveMessage(`« ${group[index].title.trim()} » : ${rang(target + 1)} sur ${ids.length}.`);
    };

    /**
     * À la une, ou retour dans son genre. En ordre choisi, le livre arrive à la
     * fin de la une — créée en tête de liste si c'est la première —, et en
     * repartant, à la fin de son genre. En ordre alphabétique, la une passe
     * d'elle-même en tête (lib/books/listGenres.ts) : rien à ranger.
     */
    const toggleFeatured = (book: ListBook) => {
        const title = book.title.trim();
        const next = new Set(featured);
        const leaving = next.has(book.id);
        if (leaving) next.delete(book.id);
        else next.add(book.id);

        if (customOrder) {
            const destination = leaving ? listGenreOf(book) : FEATURED_SECTION;
            const without = groups
                .map(([name, group]): [string, ListBook[]] => [name, group.filter((other) => other.id !== book.id)])
                .filter(([, group]) => group.length > 0);
            const target = without.findIndex(([name]) => name === destination);
            if (target >= 0) without[target] = [destination, [...without[target][1], book]];
            else if (leaving) without.push([destination, [book]]);
            else without.unshift([destination, [book]]);
            applyOrder(without);
        }
        setFeatured(next);
        setMoveMessage(leaving ? `« ${title} » retiré de la une, de retour dans « ${listGenreOf(book)} ».` : `« ${title} » mis à la une.`);
    };

    const resetOrder = () => {
        setBooks(orderedListBooks(books, false, featured));
        setCustomOrder(false);
        setMoveMessage('Ordre alphabétique rétabli.');
    };

    const removeBooks = (ids: number[]) => {
        if (ids.length === 0) return;
        const drop = new Set(ids);
        setUndo({ snapshot: books, count: ids.length });
        setBooks(books.filter((book) => !drop.has(book.id)));
        setSelected((prev) => new Set([...prev].filter((id) => !drop.has(id))));
    };

    const fetchBooksByIds = async (ids: number[]): Promise<ListBook[]> => {
        const response = await fetch(`/api/books?ids=${ids.join(',')}`);
        if (!response.ok) throw new Error('Failed to fetch books');
        const data = await response.json();
        return data.books ?? [];
    };

    const handleBookCreated = async (newBookId: number) => {
        try {
            addBooks(await fetchBooksByIds([newBookId]));
        } catch (error) {
            console.error('Error loading the created book:', error);
            toast({ title: "Ajout à la liste impossible", description: "Le livre a été créé, mais n'a pas pu être ajouté à la liste.", variant: "destructive" });
        }
    };

    // The modal opens at once on its skeleton; the fiche loads in one request.
    const loadBookForEdit = async (bookId: string, signal: AbortSignal): Promise<BookFormData> => {
        const response = await fetch(`/api/books/${bookId}`, { signal });
        if (!response.ok) {
            // Never « réessayer » on a 404: the book is gone and retrying
            // cannot change that. A fusion re-points this list onto the
            // surviving fiche, so there is nothing to forward to here.
            if (response.status === 404) {
                throw new RecordLoadError(
                    `Le livre n°${bookId} n’existe plus. Rafraîchissez la liste : ` +
                    `il a pu être supprimé ou fusionné depuis son affichage.`
                );
            }
            throw new Error('Failed to fetch book details');
        }
        const details = await response.json();
        return {
            title: details.title || '',
            subtitle: details.subtitle || '',
            author: details.author || '',
            publisher: details.publisher || '',
            // UTC year: this field is saved back verbatim, so a local read
            // shifts the date on every edit west of Greenwich.
            publishedYear: (calendarYear(details.publishedDate) ?? '').toString(),
            genres: details.genres.map((g: { genre: { id: number | string } }) => g.genre.id.toString()),
            isbn: details.isbn || '',
            description: details.description || '',
            available: Boolean(details.available),
            hiddenFromCatalogue: Boolean(details.hiddenFromCatalogue),
            readingDurationMinutes: details.readingDurationMinutes?.toString() || '',
            pageCount: details.pageCount,
        };
    };
    const bookLoader = useRecordLoader(loadBookForEdit);
    const editingId = bookLoader.openId ? Number(bookLoader.openId) : null;

    const handleBookEdited = async () => {
        if (editingId === null) return;
        try {
            const [fresh] = await fetchBooksByIds([editingId]);
            if (fresh) setBooks((prev) => prev.map((book) => (book.id === fresh.id ? fresh : book)));
        } catch (error) {
            console.error('Error refreshing book data:', error);
        }
    };

    const handleBookDeleted = (deletedBookId: number) => {
        setBooks((prev) => prev.filter((book) => book.id !== deletedBookId));
        setUndo(null);
    };

    const isEmpty = books.length === 0;

    const addButtons = (
        <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setIsSearchOpen(true)}>
                <Search /> Rechercher un livre
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setIsCreateOpen(true)}>
                <BookPlus /> Créer une fiche
            </Button>
        </div>
    );

    return (
        <Card className="bg-card border-border">
            <CardHeader className="gap-4 space-y-0 border-b border-border pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle as="h2" className="flex items-center gap-2 text-lg text-foreground">
                            Livres
                            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                {books.length}
                            </span>
                        </CardTitle>
                        {ordering && (
                            <p className="mt-1 text-sm text-muted-foreground">
                                {customOrder ? 'Ordre choisi' : 'Par genre, puis par titre'}
                            </p>
                        )}
                        {/* Annonce les déplacements au lecteur d'écran. */}
                        <p className="sr-only" aria-live="polite">{moveMessage}</p>
                    </div>
                    {isEmpty && addButtons}
                    {/* Un seul bouton qui change de nom plutôt que deux échangés : le
                        focus clavier y reste d'un mode à l'autre. */}
                    {!isEmpty && books.length > 1 && (
                        <Button
                            type="button"
                            size="sm"
                            variant={ordering ? 'default' : 'outline'}
                            className="h-9"
                            onClick={() => setOrdering(!ordering)}
                        >
                            {ordering ? <Check /> : <ArrowUpDown />}
                            {ordering ? 'Terminé' : 'Réorganiser'}
                        </Button>
                    )}
                </div>
                {/* Les trois façons d'ajouter un livre sur une même ligne. Tant
                    que la liste est vide, les nouveautés s'affichent en grand
                    plus bas et les deux boutons restent seuls en haut. */}
                {!isEmpty && !ordering && (
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <RecentBooksControl win={win} onOpen={() => setIsRecentOpen(true)} listId={listId} />
                        {addButtons}
                    </div>
                )}
            </CardHeader>

            <CardContent className="p-0">
                {isEmpty ? (
                    <div className="flex flex-col items-center gap-5 px-6 py-14 text-center">
                        <div>
                            <p className="text-base font-medium text-foreground">Cette liste ne contient encore aucun livre</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Commencez par les nouveautés parues depuis la dernière liste, ou recherchez un livre du catalogue.
                            </p>
                        </div>
                        <RecentBooksControl win={win} onOpen={() => setIsRecentOpen(true)} listId={listId} size="hero" />
                    </div>
                ) : ordering ? (
                    <ListOrderEditor
                        groups={groups}
                        featured={featured}
                        featuredTitle={featuredTitle}
                        onFeaturedTitleChange={setFeaturedTitle}
                        customOrder={customOrder}
                        onReorderSections={reorderSections}
                        onReorderBooks={reorderBooks}
                        onMoveSection={moveSection}
                        onMoveBook={moveBook}
                        onToggleFeatured={toggleFeatured}
                        onResetOrder={resetOrder}
                    />
                ) : (
                    <>
                        {/* Barre contextuelle : sélection, retrait annulable, avertissement.
                            Toujours affichée, à hauteur fixe : apparaître à la première
                            case cochée décalait les lignes, et le clic suivant tombait
                            sur le livre d'en dessous. */}
                            <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-muted/40 px-4 py-1.5 text-sm">
                                {selectedIds.length > 0 ? (
                                    <>
                                        <span className="font-medium text-foreground">
                                            {selectedIds.length} sélectionné{selectedIds.length > 1 ? 's' : ''}
                                        </span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-8 border-red-500/40 text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400"
                                            onClick={() => removeBooks(selectedIds)}
                                        >
                                            <X /> Retirer de la liste
                                        </Button>
                                        <button
                                            type="button"
                                            className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                            onClick={() => setSelected(new Set())}
                                        >
                                            Désélectionner
                                        </button>
                                    </>
                                ) : undo ? (
                                    <>
                                        <span className="text-muted-foreground">
                                            {undo.count} livre{undo.count > 1 ? 's' : ''} retiré{undo.count > 1 ? 's' : ''} de la liste.
                                        </span>
                                        <button
                                            type="button"
                                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline underline-offset-2"
                                            onClick={() => {
                                                setBooks(undo.snapshot);
                                                setUndo(null);
                                            }}
                                        >
                                            <Undo2 className="h-3.5 w-3.5" /> Annuler
                                        </button>
                                    </>
                                ) : (
                                    // La note, dite une fois ici plutôt que sur chaque ligne :
                                    // son lien reste discret, et rien d'autre ne l'annonce.
                                    <span className="text-muted-foreground">
                                        Cochez des livres pour les retirer en une fois. « Ajouter une note », sous un
                                        titre, donne une précision sur le livre pour cette liste.
                                    </span>
                                )}
                                {/* Un avertissement, pas une règle : republier un titre est
                                    parfois voulu (une lecture reprise, une liste thématique).
                                    Rien n'est donc retiré d'office — mais le retrait tient en
                                    un clic, et s'annule. */}
                                {selectedIds.length === 0 && alreadyListed.length > 0 && (
                                    <span className="text-amber-700 dark:text-amber-400 sm:ml-auto">
                                        {alreadyListed.length === 1
                                            ? '1 livre figure déjà dans une autre liste.'
                                            : `${alreadyListed.length} livres figurent déjà dans une autre liste.`}{' '}
                                        <button
                                            type="button"
                                            className="font-medium underline underline-offset-2 hover:text-foreground"
                                            onClick={() => removeBooks(alreadyListed.map((book) => book.id))}
                                        >
                                            {alreadyListed.length === 1 ? 'Le retirer' : 'Les retirer'}
                                        </button>
                                    </span>
                                )}
                            </div>

                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="border-b border-border hover:bg-transparent">
                                        <TableHead className="w-10 pl-4">
                                            <Checkbox
                                                aria-label="Tout sélectionner"
                                                checked={allSelected}
                                                onCheckedChange={(value) =>
                                                    setSelected(value === true ? new Set(books.map((book) => book.id)) : new Set())
                                                }
                                            />
                                        </TableHead>
                                        <TableHead className="text-foreground font-medium">Titre</TableHead>
                                        <TableHead className="hidden text-foreground font-medium md:table-cell">Auteur</TableHead>
                                        <TableHead className={cn("hidden text-foreground font-medium whitespace-nowrap", narrow ? "2xl:table-cell" : "md:table-cell")}>Ajouté au catalogue</TableHead>
                                        <TableHead className="w-24 pr-4"><span className="sr-only">Actions</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {groups.map(([genre, group], genreIndex) => (
                                    <React.Fragment key={genre}>
                                        {/* Le genre, comme sur le site : sa couleur de dos et
                                            son nom. Le déplacer se fait dans « Réorganiser ». */}
                                        <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                                            <TableCell colSpan={5} className="py-2 pl-4 pr-4">
                                                <div className="flex items-center gap-2">
                                                    <span aria-hidden="true" className={`block h-4 w-1.5 shrink-0 rounded-[1px] ${sectionSpine(genreIndex)}`} />
                                                    {genre === FEATURED_SECTION && (
                                                        <Star aria-hidden="true" className="h-4 w-4 shrink-0 fill-current text-amber-500" />
                                                    )}
                                                    {genre === FEATURED_SECTION ? (
                                                        <FeaturedSectionTitle
                                                            title={featuredTitle}
                                                            count={group.length}
                                                            onRename={setFeaturedTitle}
                                                        />
                                                    ) : (
                                                        <>
                                                            <span className="text-sm font-semibold text-foreground">{genre}</span>
                                                            <span className="text-sm text-muted-foreground">
                                                                {group.length} {group.length === 1 ? 'livre' : 'livres'}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    {group.map((book) => {
                                        const isSelected = selected.has(book.id);
                                        return (
                                            <TableRow
                                                key={book.id}
                                                {...{ [LIST_BOOK_ROW_ATTR]: book.id }}
                                                className={cn(
                                                    'group border-b border-border last:border-0',
                                                    isSelected ? 'bg-primary/5 hover:bg-primary/10' : 'hover:bg-muted/50'
                                                )}
                                            >
                                                <TableCell className="pl-4">
                                                    <Checkbox
                                                        aria-label={`Sélectionner « ${book.title} »`}
                                                        checked={isSelected}
                                                        onCheckedChange={() =>
                                                            setSelected((prev) => {
                                                                const next = new Set(prev);
                                                                if (next.has(book.id)) next.delete(book.id);
                                                                else next.add(book.id);
                                                                return next;
                                                            })
                                                        }
                                                    />
                                                </TableCell>
                                                <TableCell className="text-foreground">
                                                    <div className="font-medium">{book.title}</div>
                                                    <div className="text-sm text-muted-foreground md:hidden">{book.author}</div>
                                                    <BookBadges book={book} membership={membership.get(book.id)} />
                                                    {/* La note et son action sous le titre, en mots : une icône
                                                        de plus à côté du crayon de la fiche se confondait avec
                                                        lui, et une note de liste écrite dans la fiche part au
                                                        catalogue et dans toutes les listes.
                                                        « Ajouter une note » a été caché jusqu'au survol, pour ne
                                                        pas se lire cinquante fois par liste : personne ne le
                                                        découvrait. Il reste donc affiché, petit et gris comme un
                                                        sous-titre. Pas plus pâle : en transparence, il tombait
                                                        sous le contraste minimal du texte (2,2:1 en thème clair). */}
                                                    {notes[book.id] && (
                                                        <p className="mt-1 whitespace-pre-wrap text-sm italic text-muted-foreground">
                                                            {notes[book.id]}
                                                        </p>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className="mt-1 inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                                        onClick={() => setNoteBook(book)}
                                                        aria-label={`${notes[book.id] ? 'Modifier la note' : 'Ajouter une note'} pour « ${book.title} »`}
                                                    >
                                                        {notes[book.id] ? (
                                                            'Modifier la note'
                                                        ) : (
                                                            <>
                                                                <Plus className="h-3 w-3" aria-hidden="true" /> Ajouter une note
                                                            </>
                                                        )}
                                                    </button>
                                                </TableCell>
                                                <TableCell className="hidden text-muted-foreground md:table-cell">{book.author}</TableCell>
                                                <TableCell className={cn("hidden text-muted-foreground whitespace-nowrap", narrow ? "2xl:table-cell" : "md:table-cell")}>
                                                    {parisDate(book.createdAt)}
                                                </TableCell>
                                                <TableCell className="pr-4">
                                                    <div className="flex justify-end gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                            onClick={() => bookLoader.open(book.id.toString())}
                                                            title="Modifier la fiche du livre"
                                                            aria-label={`Modifier la fiche de « ${book.title} »`}
                                                        >
                                                            <Pencil />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                                            onClick={() => removeBooks([book.id])}
                                                            title="Retirer de la liste"
                                                            aria-label={`Retirer « ${book.title} » de la liste`}
                                                        >
                                                            <X />
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                    </React.Fragment>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </>
                )}
            </CardContent>

            {isRecentOpen && (
                <RecentBooksDialog
                    win={win}
                    onClose={() => setIsRecentOpen(false)}
                    inListIds={inListIds}
                    membership={membership}
                    onAdd={addBooks}
                />
            )}

            {noteBook && (
                <ListNoteDialog
                    key={noteBook.id}
                    bookTitle={noteBook.title}
                    note={notes[noteBook.id] ?? null}
                    savesNow={savesNoteNow(noteBook.id)}
                    onClose={() => setNoteBook(null)}
                    onSave={async (note) => {
                        await onSaveNote(noteBook.id, note);
                        // Dit, puisque c'est le seul geste de la page qui n'attend pas « Enregistrer ».
                        if (savesNoteNow(noteBook.id)) {
                            toast({ title: note ? 'Note enregistrée' : 'Note supprimée' });
                        }
                        setNoteBook(null);
                    }}
                />
            )}

            {isSearchOpen && (
                <SearchBooksDialog
                    onClose={() => setIsSearchOpen(false)}
                    inListIds={inListIds}
                    membership={membership}
                    onAdd={(book) => addBooks([book])}
                />
            )}

            <BookModalBackend
                isOpen={isCreateOpen}
                onOpenChange={setIsCreateOpen}
                onBookAdded={handleBookCreated}
            />

            {bookLoader.openId && (
                <EditBookModal
                    key={bookLoader.openId}
                    isOpen
                    onOpenChange={(open) => { if (!open) bookLoader.close(); }}
                    bookId={bookLoader.openId}
                    initialData={bookLoader.data}
                    error={bookLoader.error}
                    onBookEdited={handleBookEdited}
                    onBookDeleted={handleBookDeleted}
                />
            )}
        </Card>
    );
}

interface SearchBooksDialogProps {
    onClose: () => void;
    inListIds: Set<number>;
    membership: Map<number, ListRef[]>;
    onAdd: (book: ListBook) => void;
}

/**
 * Recherche dans tout le catalogue, disponible ou non. Reste ouverte après un
 * ajout : on cherche rarement un seul livre.
 */
/**
 * Le bandeau de la section « À la une » dans le tableau : son titre, et
 * « Renommer la section » au bout, petit et gris comme « Ajouter une note ».
 * Le champ « Titre de la section » de « Réorganiser » ne se trouvait qu'une
 * fois un livre mis à la une et le mode changé ; ici on renomme la section
 * là où on la voit. Le titre suit le reste de la liste : il part avec
 * « Enregistrer ».
 *
 * Entrée valide, Échap annule — sans laisser Entrée envoyer le formulaire de
 * la liste, qui l'enregistrerait d'un coup.
 */
function FeaturedSectionTitle({ title, count, onRename }: { title: string; count: number; onRename: (title: string) => void }) {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(title);
    const linkRef = useRef<HTMLButtonElement>(null);
    // Le focus revient au lien une fois le champ refermé, pas au début de la page.
    const refocus = useRef(false);
    useEffect(() => {
        if (!editing && refocus.current) {
            refocus.current = false;
            linkRef.current?.focus();
        }
    }, [editing]);

    const close = (keep: boolean) => {
        if (keep) onRename(value.replace(/\s+/g, ' ').trim());
        refocus.current = true;
        setEditing(false);
    };

    const shown = sectionTitle(FEATURED_SECTION, title);
    const books = `${count} ${count === 1 ? 'livre' : 'livres'}`;

    if (editing) {
        return (
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <Input
                    autoFocus
                    aria-label="Titre de la section"
                    value={value}
                    maxLength={FEATURED_TITLE_MAX}
                    placeholder={FEATURED_SECTION}
                    onChange={(event) => setValue(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            close(true);
                        } else if (event.key === 'Escape') {
                            event.preventDefault();
                            close(false);
                        }
                    }}
                    className="h-8 min-w-0 max-w-sm flex-1 bg-field border-border text-foreground placeholder:text-muted-foreground"
                />
                <Button type="button" size="sm" variant="outline" onClick={() => close(true)}>
                    Valider
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => close(false)}>
                    Annuler
                </Button>
            </span>
        );
    }

    return (
        <>
            <span className="text-sm font-semibold text-foreground">{shown}</span>
            <span className="text-sm text-muted-foreground">{books}</span>
            <button
                ref={linkRef}
                type="button"
                className="ml-auto rounded-sm text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                onClick={() => {
                    setValue(title);
                    setEditing(true);
                }}
            >
                Renommer la section
            </button>
        </>
    );
}

function SearchBooksDialog({ onClose, inListIds, membership, onAdd }: SearchBooksDialogProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm] = useDebounce(searchTerm, 400);
    const [results, setResults] = useState<ListBook[]>([]);
    const [searchedTerm, setSearchedTerm] = useState('');
    const [isSearching, setIsSearching] = useState(false);

    useEffect(() => {
        if (!debouncedSearchTerm) return;
        let active = true;
        const searchBooks = async () => {
            setIsSearching(true);
            try {
                const params = new URLSearchParams({ search: debouncedSearchTerm, limit: '30' });
                const response = await fetch(`/api/books?${params.toString()}`);
                if (response.ok && active) {
                    const data = await response.json();
                    setResults(data.books ?? []);
                    setSearchedTerm(debouncedSearchTerm);
                }
            } catch (error) {
                console.error('Erreur lors de la recherche:', error);
            } finally {
                if (active) setIsSearching(false);
            }
        };
        void searchBooks();
        return () => {
            active = false;
        };
    }, [debouncedSearchTerm]);

    const shown = searchTerm ? results : [];

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col gap-0 p-0 bg-card border-border">
                <DialogHeader className="space-y-3 border-b border-border px-6 py-4">
                    <div>
                        <DialogTitle className="text-foreground">Rechercher un livre</DialogTitle>
                        <DialogDescription>Dans tout le catalogue — cliquez sur un livre pour l&apos;ajouter.</DialogDescription>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="search"
                            autoFocus
                            placeholder="Titre, auteur ou ISBN…"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-9 bg-field border-border text-foreground placeholder:text-muted-foreground"
                        />
                        {isSearching && (
                            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                        )}
                    </div>
                </DialogHeader>
                <div className="min-h-[10rem] flex-1 overflow-y-auto p-2">
                    {!searchTerm ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            Tapez un titre, un auteur ou un ISBN.
                        </p>
                    ) : shown.length === 0 ? (
                        !isSearching && searchedTerm === debouncedSearchTerm && (
                            <p className="py-10 text-center text-sm text-muted-foreground">
                                Aucun livre trouvé correspondant à votre recherche.
                            </p>
                        )
                    ) : (
                        <ul className="divide-y divide-border">
                            {shown.map((book) => {
                                const alreadyHere = inListIds.has(book.id);
                                return (
                                    <li key={book.id}>
                                        <button
                                            type="button"
                                            disabled={alreadyHere}
                                            onClick={() => onAdd(book)}
                                            className="flex w-full items-center gap-3 rounded-md px-4 py-2.5 text-left transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-transparent"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className={cn('font-medium text-foreground', alreadyHere && 'text-muted-foreground')}>
                                                    {book.title}
                                                    <span className="font-normal text-muted-foreground"> — {book.author}</span>
                                                </div>
                                                <BookBadges book={{ ...book, subtitle: null }} membership={membership.get(book.id)} />
                                            </div>
                                            {alreadyHere ? (
                                                <span className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                                                    <Check className="h-3.5 w-3.5" /> Dans la liste
                                                </span>
                                            ) : (
                                                <span className="shrink-0 text-sm font-medium text-primary">Ajouter</span>
                                            )}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
