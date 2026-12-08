import React, { useId, useState } from 'react';
import { DragControls, Reorder, useDragControls } from 'framer-motion';
import { ChevronDown, ChevronRight, ChevronUp, GripVertical, Star } from 'lucide-react';
import { sectionSpine } from '@/lib/books/genreFamily';
import { Input } from '@/components/ui/input';
import { FEATURED_SECTION, FEATURED_TITLE_MAX, sectionTitle } from '@/lib/books/listGenres';
import { cn } from '@/lib/utils';
import { ListBook, ListFeatured } from './list-book';
import { LIST_BOOK_ROW_ATTR } from './pdf-preview-pane';

/** Ce que porte `data-order-handle`, pour remettre le focus sur la poignée d'une ligne déplacée. */
export const sectionHandleKey = (name: string) => `section:${name}`;
export const bookHandleKey = (id: number) => `book:${id}`;

/** « 1er », « 2e »… : la place d'une ligne, dite au lecteur d'écran. */
export const rang = (n: number) => (n === 1 ? '1er' : `${n}e`);

interface ListOrderEditorProps {
    /** Les sections dans l'ordre du site : « À la une » s'il y en a, puis les genres. */
    groups: [string, ListBook[]][];
    featured: ListFeatured;
    /** Le titre de la section « À la une » pour cette liste ; vide : « À la une ». */
    featuredTitle: string;
    onFeaturedTitleChange: (title: string) => void;
    customOrder: boolean;
    onReorderSections: (names: string[]) => void;
    onReorderBooks: (section: string, ids: number[]) => void;
    /** Un cran vers le haut (-1) ou le bas (1) ; `focusKey` : le bouton à refocaliser après. */
    onMoveSection: (name: string, step: -1 | 1, focusKey: string) => void;
    onMoveBook: (section: string, id: number, step: -1 | 1, focusKey: string) => void;
    onToggleFeatured: (book: ListBook) => void;
    onResetOrder: () => void;
}

/**
 * L'ordre de la liste, à part de son contenu.
 *
 * Le tableau des livres portait tout à la fois : case à cocher, deux flèches,
 * crayon et croix sur chaque ligne, deux flèches de plus sur chaque genre, et
 * une fenêtre de plus pour l'ordre des genres. Ranger et composer ne se font
 * pas en même temps : « Réorganiser » remplace le tableau par ce plan, où
 * chaque ligne ne porte que de quoi la placer — poignée, flèches, et l'étoile
 * de la une.
 *
 * Les genres sont pliés d'office : une quinzaine de lignes courtes tiennent à
 * l'écran, et un genre se glisse de la dernière place à la première sans
 * tirer une ligne au-delà du bord — la raison d'être de l'ancienne fenêtre
 * « Ordre des genres ». On déplie un genre pour en ranger les livres.
 * « À la une », elle, est dépliée : c'est la section qu'on vient composer.
 *
 * Même mécanique que l'Équipe (framer-motion `Reorder`, une poignée par
 * ligne), plus le clavier : la poignée prend les flèches haut et bas. Et des
 * flèches à cliquer (MoveArrows), pour qui ne fait pas glisser sans peine.
 */
export function ListOrderEditor({
    groups,
    featured,
    featuredTitle,
    onFeaturedTitleChange,
    customOrder,
    onReorderSections,
    onReorderBooks,
    onMoveSection,
    onMoveBook,
    onToggleFeatured,
    onResetOrder,
}: ListOrderEditorProps) {
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set([FEATURED_SECTION]));
    const allExpanded = groups.every(([name]) => expanded.has(name));
    const toggle = (name: string) =>
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(name)) next.delete(name);
            else next.add(name);
            return next;
        });

    return (
        <div>
            {/* Une ligne d'aide, à la place de la barre de sélection du tableau :
                même fond, même hauteur, pour que rien ne saute au changement. */}
            <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border bg-muted/40 px-4 py-1.5 text-sm">
                <span className="text-muted-foreground">
                    Les flèches montent ou descendent une ligne ; vous pouvez aussi la faire glisser par sa poignée.{' '}
                    <Star aria-hidden="true" className="inline h-3.5 w-3.5 -translate-y-px" /> met un livre à la une.
                </span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:ml-auto">
                    {customOrder && (
                        <button
                            type="button"
                            className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
                            onClick={onResetOrder}
                        >
                            Rétablir l&apos;ordre alphabétique
                        </button>
                    )}
                    {groups.length > 1 && (
                        <button
                            type="button"
                            className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
                            onClick={() => setExpanded(allExpanded ? new Set() : new Set(groups.map(([name]) => name)))}
                        >
                            {allExpanded ? 'Tout replier' : 'Tout déplier'}
                        </button>
                    )}
                </span>
            </div>

            <Reorder.Group
                as="ul"
                axis="y"
                values={groups.map(([name]) => name)}
                onReorder={onReorderSections}
                className="space-y-2 p-4"
            >
                {groups.map(([name, books], index) => (
                    <SectionItem
                        key={name}
                        name={name}
                        books={books}
                        index={index}
                        sectionCount={groups.length}
                        expanded={expanded.has(name)}
                        onToggle={() => toggle(name)}
                        featured={featured}
                        featuredTitle={featuredTitle}
                        onFeaturedTitleChange={onFeaturedTitleChange}
                        onReorderBooks={(ids) => onReorderBooks(name, ids)}
                        onMoveSection={(step, focusKey) => onMoveSection(name, step, focusKey)}
                        onMoveBook={(id, step, focusKey) => onMoveBook(name, id, step, focusKey)}
                        onToggleFeatured={onToggleFeatured}
                    />
                ))}
            </Reorder.Group>
        </div>
    );
}

function SectionItem({
    name,
    books,
    index,
    sectionCount,
    expanded,
    onToggle,
    featured,
    featuredTitle,
    onFeaturedTitleChange,
    onReorderBooks,
    onMoveSection,
    onMoveBook,
    onToggleFeatured,
}: {
    name: string;
    books: ListBook[];
    index: number;
    sectionCount: number;
    expanded: boolean;
    onToggle: () => void;
    featured: ListFeatured;
    featuredTitle: string;
    onFeaturedTitleChange: (title: string) => void;
    onReorderBooks: (ids: number[]) => void;
    onMoveSection: (step: -1 | 1, focusKey: string) => void;
    onMoveBook: (id: number, step: -1 | 1, focusKey: string) => void;
    onToggleFeatured: (book: ListBook) => void;
}) {
    const controls = useDragControls();
    const listId = useId();
    const titleId = useId();
    const isFeatured = name === FEATURED_SECTION;
    // Le nom affiché ; la section reste FEATURED_SECTION pour le rangement.
    const shown = sectionTitle(name, featuredTitle);

    return (
        <Reorder.Item
            value={name}
            dragListener={false}
            dragControls={controls}
            className={cn(
                'overflow-hidden rounded-lg border bg-background',
                isFeatured ? 'border-amber-500/50' : 'border-border'
            )}
        >
            <div
                className="flex items-center gap-1 px-1.5 py-1"
                // Plié, le genre tient la place de ses livres pour l'aperçu PDF, qui
                // suit le livre au milieu de l'écran.
                {...(!expanded && books[0] ? { [LIST_BOOK_ROW_ATTR]: books[0].id } : {})}
            >
                <Handle
                    controls={controls}
                    handleKey={sectionHandleKey(name)}
                    label={`Déplacer la section « ${shown} », ${rang(index + 1)} sur ${sectionCount}`}
                    enabled={sectionCount > 1}
                    onMove={onMoveSection}
                />
                <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={listId}
                    onClick={onToggle}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <ChevronRight
                        aria-hidden="true"
                        className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')}
                    />
                    <span aria-hidden="true" className={`block h-4 w-1.5 shrink-0 rounded-[1px] ${sectionSpine(index)}`} />
                    {isFeatured && <Star aria-hidden="true" className="h-4 w-4 shrink-0 fill-current text-amber-500" />}
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{shown}</span>
                    <span className="shrink-0 text-sm text-muted-foreground">
                        {books.length} {books.length === 1 ? 'livre' : 'livres'}
                    </span>
                </button>
                {sectionCount > 1 && (
                    <MoveArrows
                        handleKey={sectionHandleKey(name)}
                        subject={`la section « ${shown} »`}
                        canUp={index > 0}
                        canDown={index < sectionCount - 1}
                        onMove={onMoveSection}
                    />
                )}
                {/* La place de l'étoile des livres : les flèches des genres et celles
                    des livres tombent dans la même colonne. */}
                {sectionCount > 1 && <span aria-hidden="true" className="block w-11 shrink-0" />}
            </div>

            {/* Son titre, propre à la liste (« En hommage à… ») : sur le site et dans
                le PDF, la section porte ce nom ; vide, « À la une ». Ici plutôt que
                dans les informations de la liste : il n'a de sens qu'avec des
                livres à la une, et se relit à côté d'eux. */}
            {expanded && isFeatured && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border px-4 py-2.5">
                    <label htmlFor={titleId} className="text-sm font-medium text-foreground">
                        Titre de la section
                    </label>
                    <Input
                        id={titleId}
                        value={featuredTitle}
                        onChange={(event) => onFeaturedTitleChange(event.target.value)}
                        maxLength={FEATURED_TITLE_MAX}
                        placeholder={FEATURED_SECTION}
                        className="min-w-0 flex-1 bg-field border-border text-foreground placeholder:text-muted-foreground"
                    />
                </div>
            )}

            {expanded && (
                <Reorder.Group
                    as="ol"
                    id={listId}
                    axis="y"
                    values={books.map((book) => book.id)}
                    onReorder={onReorderBooks}
                    className="border-t border-border py-1"
                    aria-label={`Livres de « ${shown} »`}
                >
                    {books.map((book, bookIndex) => (
                        <BookItem
                            key={book.id}
                            book={book}
                            index={bookIndex}
                            count={books.length}
                            isFeatured={featured.has(book.id)}
                            onMove={(step, focusKey) => onMoveBook(book.id, step, focusKey)}
                            onToggleFeatured={() => onToggleFeatured(book)}
                        />
                    ))}
                </Reorder.Group>
            )}
        </Reorder.Item>
    );
}

function BookItem({
    book,
    index,
    count,
    isFeatured,
    onMove,
    onToggleFeatured,
}: {
    book: ListBook;
    index: number;
    count: number;
    isFeatured: boolean;
    onMove: (step: -1 | 1, focusKey: string) => void;
    onToggleFeatured: () => void;
}) {
    const controls = useDragControls();
    const title = book.title.trim();

    return (
        <Reorder.Item
            value={book.id}
            dragListener={false}
            dragControls={controls}
            {...{ [LIST_BOOK_ROW_ATTR]: book.id }}
            className="group flex items-center gap-1 bg-background py-0.5 pl-6 pr-1.5 hover:bg-muted/40"
        >
            <Handle
                controls={controls}
                handleKey={bookHandleKey(book.id)}
                label={`Déplacer « ${title} », ${rang(index + 1)} sur ${count}`}
                enabled={count > 1}
                onMove={onMove}
            />
            <div className="min-w-0 flex-1 truncate px-1.5 py-1 text-sm">
                <span className="font-medium text-foreground">{title}</span>
                <span className="text-muted-foreground"> — {book.author}</span>
            </div>
            <MoveArrows
                handleKey={bookHandleKey(book.id)}
                subject={`« ${title} »`}
                canUp={index > 0}
                canDown={index < count - 1}
                onMove={onMove}
                hidden={count < 2}
            />
            {/* Un peu à l'écart des flèches : un clic de travers ne met pas un livre à la une. */}
            <button
                type="button"
                aria-pressed={isFeatured}
                onClick={onToggleFeatured}
                title={isFeatured ? 'Retirer de la une' : 'Mettre à la une'}
                aria-label={isFeatured ? `Retirer « ${title} » de la une` : `Mettre « ${title} » à la une`}
                className={cn(
                    'ml-2 shrink-0 rounded-md p-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isFeatured ? 'text-amber-500' : 'text-muted-foreground hover:text-foreground'
                )}
            >
                <Star aria-hidden="true" className={cn('h-5 w-5', isFeatured && 'fill-current')} />
            </button>
        </Reorder.Item>
    );
}

/**
 * La poignée : glisser à la souris ou au doigt, flèches haut et bas au
 * clavier. Seule dans son groupe, une ligne n'a rien à échanger : une place
 * vide garde l'alignement des titres.
 */
function Handle({
    controls,
    handleKey,
    label,
    enabled,
    onMove,
}: {
    controls: DragControls;
    handleKey: string;
    label: string;
    enabled: boolean;
    onMove: (step: -1 | 1, focusKey: string) => void;
}) {
    if (!enabled) return <span aria-hidden="true" className="block h-7 w-7 shrink-0" />;
    return (
        <button
            type="button"
            data-order-handle={handleKey}
            onPointerDown={(event) => controls.start(event)}
            onKeyDown={(event) => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    onMove(event.key === 'ArrowUp' ? -1 : 1, handleKey);
                }
            }}
            className="shrink-0 cursor-grab touch-none rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            aria-label={`${label} (flèches haut et bas)`}
        >
            <GripVertical className="h-5 w-5" aria-hidden="true" />
        </button>
    );
}

/**
 * Monter / descendre d'un cran, en un clic. La poignée suffit à qui fait
 * glisser sans peine ; pour une main moins sûre, ou sur un pavé tactile,
 * tenir le bouton enfoncé jusqu'à la bonne place est le geste le plus
 * difficile, et un lâcher un peu tôt pose la ligne une place à côté. Les
 * flèches sont donc toujours visibles, pas au survol seulement, et larges.
 *
 * Au bout de son groupe, la flèche reste focalisable (`aria-disabled`, pas
 * `disabled`) : sinon le focus tomberait sur la page quand la ligne arrive en
 * tête. `data-order-handle` permet de le remettre sur la flèche utilisée.
 * Seule dans son groupe (`hidden`), la ligne garde la place des flèches pour
 * que les étoiles restent alignées.
 */
function MoveArrows({
    handleKey,
    subject,
    canUp,
    canDown,
    onMove,
    hidden = false,
}: {
    handleKey: string;
    /** « « Titre » » ou « la section « Romans » » — complète le nom du bouton. */
    subject: string;
    canUp: boolean;
    canDown: boolean;
    onMove: (step: -1 | 1, focusKey: string) => void;
    hidden?: boolean;
}) {
    if (hidden) return <span aria-hidden="true" className="block w-[4.75rem] shrink-0" />;
    const arrow =
        'flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent';
    return (
        <span className="flex shrink-0 gap-1">
            <button
                type="button"
                className={arrow}
                data-order-handle={`${handleKey}:up`}
                aria-disabled={!canUp || undefined}
                onClick={() => canUp && onMove(-1, `${handleKey}:up`)}
                title="Monter"
                aria-label={`Monter ${subject}`}
            >
                <ChevronUp className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
                type="button"
                className={arrow}
                data-order-handle={`${handleKey}:down`}
                aria-disabled={!canDown || undefined}
                onClick={() => canDown && onMove(1, `${handleKey}:down`)}
                title="Descendre"
                aria-label={`Descendre ${subject}`}
            >
                <ChevronDown className="h-5 w-5" aria-hidden="true" />
            </button>
        </span>
    );
}
