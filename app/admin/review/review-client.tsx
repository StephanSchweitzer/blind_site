'use client';

import { useId, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { announceNavigation } from '@/components/NavigationFeedback';
import {
    ArrowLeftRight,
    Trash2,
    Check,
    FileAudio,
    FileX2,
    AlertTriangle,
    Loader2,
    Search,
    Send,
    Replace,
    X,
    MoreHorizontal,
    RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AdminSearchField } from '@/components/ui/admin/AdminSearchField';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CopyIdButton } from '@/admin/CopyableId';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogHeader,
    AlertDialogFooter,
    AlertDialogTitle,
    AlertDialogDescription,
    AlertDialogCancel,
    AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { apiErrorToast } from '@/admin/ApiErrorMessage';
import { UserFacingError } from '@/lib/user-error';
import { BookAudioModal } from '@/admin/BookAudioModal';
import {
    AudioLinkStatus,
    getAudioLinkStatusHint,
    getAudioLinkStatusLabel,
    bookHoldsTracks,
    isDoubleRecording,
} from '@/lib/audio-enums';
import { BookSearchCombobox, bookLabel } from '@/admin/BookSearchCombobox';
import { formatCalendarDate } from '@/lib/calendar-date';
import { fuseBooks, deleteBook, dismissReview, escalateReview, undoFusion, type ActionResult } from './actions';
import type { UndoableFusion } from '@/lib/books/fusionUndo';
import { parisDate } from '@/lib/paris-day';
import { AideLink } from '@/components/ui/admin/AideLink';
import { AdminPageHeader } from "@/components/ui/admin/AdminPageHeader";
import { SearchRescue } from '@/components/ui/search-rescue';
import type { RescueSuggestion } from '@/lib/search-suggestion-types';
import type { PageInfo } from '@/lib/pagination';
import { AdminPaginatedList } from '@/admin/AdminPagination';

export interface ReviewBook {
    id: number;
    title: string;
    author: string;
    subtitle: string | null;
    publishedDate: Date | string | null;
    isbn: string | null;
    description: string | null;
    publisher: string | null;
    pageCount: number | null;
    readingDurationMinutes: number | null;
    audio_filepath: string | null;
    audioLinkStatus?: AudioLinkStatus;
    audioTrackCount?: number | null;
    source_access_id: number | null;
    needsReview: boolean;
    id_arbre: number | null;
    /** Set once the pair has been handed over for manual DB treatment. */
    escalatedAt?: Date | string | null;
}

export interface ReviewPair {
    flagged: ReviewBook;
    matched: ReviewBook | null;
    /**
     * Autres livres du catalogue dont le titre est celui-ci, ou celui-ci suivi
     * d'un complément — voir lib/books/title-match.ts. Vide pour 90 % de la
     * file : la carte ne montre la liste que lorsqu'elle a quelque chose à dire,
     * et laisse la recherche libre faire le reste.
     */
    candidates: ReviewBook[];
}

export type ReviewTab = 'a-traiter' | 'fusions';

const TAB_LABELS: Record<ReviewTab, string> = {
    'a-traiter': 'À traiter',
    fusions: 'Fusions manuelles',
};

interface Props {
    tab: ReviewTab;
    /** Les fusions manuelles récentes encore annulables (onglet « Fusions manuelles »). */
    fusions: UndoableFusion[];
    /** Toute la file, sans la recherche : le nombre de l'onglet « À traiter ». */
    queueCount: number;
    pairs: ReviewPair[];
    /** Page courante, taille, et le total : les résultats de la recherche, ou toute la file. */
    pagination: PageInfo;
    search: string;
    /** « Vouliez-vous dire … ? », computed only when the search found nothing. */
    searchSuggestions?: RescueSuggestion[];
}

/** For real instants (escalatedAt…), which belong in the reader's own timezone. */
const fmtDate = (v: Date | string | null): string => {
    if (!v) return '—';
    const d = new Date(v);
    return isNaN(d.getTime()) ? '—' : parisDate(d);
};
const fmtText = (v: string | number | null): string => (v == null || v === '' ? '—' : String(v));
const fmtDuration = (v: number | null): string => (v == null ? '—' : `${v} min`);

interface FieldDef {
    label: string;
    key: keyof ReviewBook;
    render: (b: ReviewBook) => string;
    overridable: boolean;
}

// Order shown in comparisons. `overridable` fields can be pulled from the removed book;
// audio + source id are shown but never freely chosen (audio is auto/guarded, id is identity).
const FIELDS: FieldDef[] = [
    { label: 'Titre', key: 'title', render: (b) => fmtText(b.title), overridable: true },
    { label: 'Auteur', key: 'author', render: (b) => fmtText(b.author), overridable: true },
    { label: 'Sous-titre', key: 'subtitle', render: (b) => fmtText(b.subtitle), overridable: true },
    // Calendar date, not an instant: two candidates for a fusion have to be
    // compared on the year that is stored, not the one the viewer's timezone
    // makes of it.
    { label: 'Date de publication', key: 'publishedDate', render: (b) => formatCalendarDate(b.publishedDate, '—'), overridable: true },
    { label: 'ISBN', key: 'isbn', render: (b) => fmtText(b.isbn), overridable: true },
    { label: 'Éditeur', key: 'publisher', render: (b) => fmtText(b.publisher), overridable: true },
    { label: 'Pages', key: 'pageCount', render: (b) => fmtText(b.pageCount), overridable: true },
    // Mesurée sur l'audio : elle suit le dossier conservé (refreshBookAudioState
    // après la fusion), elle ne se choisit pas.
    { label: 'Durée', key: 'readingDurationMinutes', render: (b) => fmtDuration(b.readingDurationMinutes), overridable: false },
    { label: 'Description', key: 'description', render: (b) => fmtText(b.description), overridable: true },
    { label: 'Fichier audio', key: 'audio_filepath', render: (b) => fmtText(b.audio_filepath), overridable: false },
    { label: 'ID source (Access)', key: 'source_access_id', render: (b) => fmtText(b.source_access_id), overridable: false },
];

const hasAudio = (b: ReviewBook): boolean => !!b.audio_filepath?.trim();
const differs = (f: FieldDef, a: ReviewBook, b: ReviewBook): boolean => f.render(a) !== f.render(b);

type Pending =
    | {
          kind: 'fuse';
          survivorId: number;
          removedId: number;
          overrides: string[];
          pulledLabels: string[];
          /** Ce que l'import proposait, pour que la trace dise qui a choisi. */
          proposedMatchId: number | null;
          /** Venue de « Fusionner deux livres » : le panneau se ferme après. */
          fromPanel?: boolean;
      }
    | { kind: 'delete'; bookId: number; title: string }
    | { kind: 'undo'; fusion: UndoableFusion }
    | null;

/**
 * Le couple vient du permanent, pas de l'import — même règle que `manual` dans
 * fuseBooks. Une telle fusion s'annule ; celle d'un couple de l'import non.
 */
const isManualFusion = (p: { removedId: number; proposedMatchId: number | null }) =>
    p.proposedMatchId !== p.removedId;

/** The pair being handed over, while the note is being written. */
interface EscalationTarget {
    flaggedId: number;
    matchedId: number | null;
    title: string;
    /** Two different recordings: the note is then optional, the blocker is obvious. */
    audioConflict: boolean;
}

export default function ReviewClient({ tab, fusions, queueCount, pairs, pagination, search, searchSuggestions }: Props) {
    const total = pagination.total;
    const router = useRouter();
    const [searchTerm, setSearchTerm] = useState(search);
    const [pending, setPending] = useState<Pending>(null);
    /** « Fusionner deux livres » ouvert en tête de liste. */
    const [manualOpen, setManualOpen] = useState(false);
    /** Pair being handed over to Stéphan, and the note that goes with it. */
    const [escalation, setEscalation] = useState<EscalationTarget | null>(null);
    const [note, setNote] = useState('');
    const escalationGuard = useDiscardGuard({
        dirty: escalation !== null && note.trim() !== '',
        description: 'Ce doublon n’a pas été signalé. En fermant, la note saisie sera perdue.',
    });
    const closeEscalation = () => setEscalation(null);
    /** Book whose audio folder is open for listening. */
    const [audioBook, setAudioBook] = useState<ReviewBook | null>(null);
    const [isPending, startTransition] = useTransition();
    // Separate transition for page navigation so we can show a spinner + lock the
    // controls until the next page's data has loaded.
    const [isNavPending, startNav] = useTransition();

    const run = (fn: () => Promise<ActionResult>, onSuccess?: () => void, action?: string) => {
        startTransition(async () => {
            let res: ActionResult;
            try {
                res = await fn();
            } catch (error) {
                // L'action elle-même n'a pas répondu (réseau, plantage hors de son
                // try) : sans ce catch, rien ne s'affichait du tout.
                toast(apiErrorToast(error, { action }));
                setPending(null);
                return;
            }
            if (res.ok) {
                toast({ title: res.message });
            } else {
                toast(
                    apiErrorToast(
                        new UserFacingError(res.message, res.unexpected ? 'unexpected' : 'known', {
                            ref: res.ref,
                        }),
                        { action },
                    ),
                );
            }
            setPending(null);
            if (res.ok) {
                onSuccess?.();
                router.refresh();
            }
        });
    };

    const openEscalation = (target: EscalationTarget) => {
        setNote('');
        setEscalation(target);
    };

    // The dialogue stays open when the send fails — the note is the only thing
    // written by hand here, and losing it would mean writing it twice.
    const sendEscalation = () => {
        if (!escalation) return;
        const { flaggedId, matchedId } = escalation;
        const text = note;
        run(
            () => escalateReview(flaggedId, matchedId, text),
            () => {
                setEscalation(null);
                setNote('');
            },
            `Doublons : signaler #${flaggedId} / #${matchedId}`,
        );
    };

    const confirm = () => {
        if (!pending) return;
        if (pending.kind === 'fuse')
            run(
                () =>
                    fuseBooks(pending.survivorId, pending.removedId, pending.overrides, pending.proposedMatchId),
                pending.fromPanel ? () => setManualOpen(false) : undefined,
                `Doublons : fusionner #${pending.removedId} dans #${pending.survivorId}`,
            );
        else if (pending.kind === 'undo')
            run(
                () => undoFusion(pending.fusion.eventId),
                undefined,
                `Doublons : annuler la fusion de #${pending.fusion.removed.id} dans #${pending.fusion.survivor.id}`,
            );
        else run(() => deleteBook(pending.bookId), undefined, `Doublons : supprimer #${pending.bookId}`);
    };

    const selectTab = (t: ReviewTab) =>
        // Un onglet repart de la première page, sans la recherche de l'autre.
        startNav(() => router.push(t === 'fusions' ? '/admin/review?tab=fusions' : '/admin/review'));

    // Barre de pages : un clic simple navigue dans la transition de navigation.
    const goHref = (href: string) => startNav(() => router.push(href, { scroll: false }));
    // Vers le catalogue : une autre page, que la barre de chargement doit annoncer.
    const openCatalogue = (href: string) => {
        announceNavigation(href);
        router.push(href);
    };

    const runSearch = (term: string) => {
        const sp = new URLSearchParams(window.location.search);
        if (term.trim()) sp.set('q', term.trim());
        else sp.delete('q');
        // A new search always restarts at page 1 — page 7 of the old result set
        // would otherwise land on an empty page.
        sp.delete('page');
        startNav(() => router.push(`/admin/review?${sp.toString()}`));
    };

    const busy = isPending || isNavPending;

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="space-y-4 border-b border-border">
                    {/* Le nombre se lit dans « 1–10 sur N livres » sous la recherche :
                        l'en-tête ne parle que de la file vide. */}
                    <AdminPageHeader
                        title="Doublons"
                        section="Doublons"
                        aide={<AideLink section="doublons" />}
                        description={
                            tab === 'fusions'
                                ? 'Les fusions faites à la main, les plus récentes d’abord. Une fusion plus ancienne s’annule depuis la fiche du livre absorbé.'
                                : !search && total === 0 && 'Aucun livre en attente de révision.'
                        }
                        actions={
                            <Button
                                className="w-full sm:w-auto bg-primary hover:bg-primary/90"
                                disabled={busy || manualOpen}
                                onClick={() => setManualOpen(true)}
                            >
                                <ArrowLeftRight className="mr-2 h-4 w-4" />
                                Fusionner deux livres
                            </Button>
                        }
                    />

                    {/* Même rangée d'onglets qu'Audio orphelin : la file, et ce qui a
                        été traité à la main et peut encore se défaire. */}
                    <div className="flex flex-wrap gap-2">
                        {(Object.keys(TAB_LABELS) as ReviewTab[]).map((t) => (
                            <Button
                                key={t}
                                type="button"
                                size="sm"
                                variant={tab === t ? 'default' : 'outline'}
                                disabled={busy}
                                onClick={() => selectTab(t)}
                            >
                                {TAB_LABELS[t]} ({t === 'fusions' ? fusions.length : queueCount})
                            </Button>
                        ))}
                    </div>

                    {tab === 'a-traiter' && (
                    <div className="flex gap-2">
                        <AdminSearchField
                            id="review-search"
                            label="Rechercher un doublon"
                            placeholder="Rechercher un titre, un auteur, un ISBN ou un numéro…"
                            value={searchTerm}
                            onValueChange={setSearchTerm}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') runSearch(searchTerm);
                            }}
                            onClear={() => {
                                setSearchTerm('');
                                runSearch('');
                            }}
                            disabled={busy}
                        />
                        <Button variant="outline" disabled={busy} onClick={() => runSearch(searchTerm)}>
                            Rechercher
                        </Button>
                    </div>
                    )}
                </CardHeader>
            </Card>

            {manualOpen && (
                <ManualFusePanel
                    busy={busy}
                    onRequestFuse={(p) => setPending({ kind: 'fuse', ...p, fromPanel: true })}
                    onClose={() => setManualOpen(false)}
                    onListen={setAudioBook}
                />
            )}

            {tab === 'fusions' && (
                <div className="space-y-4">
                    {fusions.length === 0 ? (
                        <Card>
                            <CardContent className="py-10 text-center text-sm text-muted-foreground">
                                Aucune fusion manuelle à annuler.
                            </CardContent>
                        </Card>
                    ) : (
                        fusions.map((f) => (
                            <FusionCard
                                key={f.eventId}
                                fusion={f}
                                busy={busy}
                                onUndo={() => setPending({ kind: 'undo', fusion: f })}
                            />
                        ))
                    )}
                </div>
            )}

            {tab === 'a-traiter' && (
            <AdminPaginatedList
                info={pagination}
                noun={{ one: 'livre', many: 'livres' }}
                label="Pages des doublons"
                onNavigate={goHref}
                pending={isNavPending}
                resizable={false}
            >
            <div className="space-y-4">
            {search && pairs.length === 0 && (
                <Card>
                    <CardContent className="py-10 text-center text-sm text-muted-foreground">
                        Aucun livre de la file ne correspond à « {search} ».
                        <SearchRescue
                            suggestions={searchSuggestions}
                            unit={{ one: 'livre', many: 'livres' }}
                            onApply={(s) => {
                                if (s.kind === 'scope') {
                                    openCatalogue(`/admin/books?search=${encodeURIComponent(s.query)}`);
                                    return;
                                }
                                setSearchTerm(s.query);
                                runSearch(s.query);
                            }}
                            // Outside the queue there is no pair to show: the fiche is the answer.
                            onOpenRow={(row, s) =>
                                s.kind === 'scope'
                                    ? openCatalogue(`/admin/books?book=${row.id}`)
                                    : runSearch(`#${row.id}`)}
                        />
                    </CardContent>
                </Card>
            )}

            {pairs.map(({ flagged, matched, candidates }) => (
                <PairCard
                    key={flagged.id}
                    flagged={flagged}
                    matched={matched}
                    candidates={candidates}
                    busy={busy}
                    onRequestFuse={(p) => setPending({ kind: 'fuse', ...p })}
                    onRequestDelete={(book) => setPending({ kind: 'delete', bookId: book.id, title: book.title })}
                    onDismiss={(bookId) => run(() => dismissReview(bookId))}
                    onEscalate={openEscalation}
                    onListen={setAudioBook}
                />
            ))}

            </div>
            </AdminPaginatedList>
            )}

            <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {pending?.kind === 'fuse'
                                ? 'Confirmer la fusion'
                                : pending?.kind === 'undo'
                                  ? 'Annuler cette fusion ?'
                                  : 'Confirmer la suppression'}
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-2">
                                {pending?.kind === 'fuse' && (
                                    <>
                                        <p>Les deux fiches seront fusionnées en une seule.</p>
                                        <p>
                                            {pending.pulledLabels.length === 0
                                                ? 'La fiche fusionnée conserve ses valeurs actuelles.'
                                                : `Valeurs reprises de l’autre version : ${pending.pulledLabels.join(', ')}.`}
                                        </p>
                                        {isManualFusion(pending) ? (
                                            <p>
                                                La fiche absorbée est retirée du catalogue. Vous pourrez annuler la
                                                fusion depuis l’onglet « Fusions manuelles ».
                                            </p>
                                        ) : (
                                            <p className="text-destructive">Cette action est irréversible.</p>
                                        )}
                                    </>
                                )}
                                {pending?.kind === 'undo' && (
                                    <>
                                        <p>
                                            <strong>« {pending.fusion.removed.title} »</strong> (#{pending.fusion.removed.id})
                                            revient au catalogue, avec les demandes, attributions, genres, listes et
                                            l’enregistrement que la fusion avait passés sur « {pending.fusion.survivor.title} ».
                                        </p>
                                        <p>
                                            Les valeurs reprises sur « {pending.fusion.survivor.title} » retrouvent leur
                                            valeur d’avant, sauf celles modifiées depuis. Ce qui y a été ajouté depuis la
                                            fusion y reste.
                                        </p>
                                    </>
                                )}
                                {pending?.kind === 'delete' && (
                                    <>
                                        <p>
                                            Le livre <strong>« {pending.title} »</strong> (#{pending.bookId}) sera définitivement
                                            supprimé.
                                        </p>
                                        <p className="text-destructive">Cette action est irréversible.</p>
                                    </>
                                )}
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        {/* « Annuler » à côté d'« Annuler la fusion » se lirait comme
                            le même geste. */}
                        <AlertDialogCancel disabled={isPending}>
                            {pending?.kind === 'undo' ? 'Garder la fusion' : 'Annuler'}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                confirm();
                            }}
                            disabled={isPending}
                            // Annuler une fusion rend une fiche : rien de destructeur.
                            className={
                                pending?.kind === 'undo'
                                    ? undefined
                                    : 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                            }
                        >
                            {isPending ? 'En cours…' : pending?.kind === 'undo' ? 'Annuler la fusion' : 'Confirmer'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* The queue can only fuse, supprimer or écarter — a pair the import
                got wrong fits none of the three, so every card can hand it over
                instead. The note is what makes the mail actionable. */}
            <Dialog
                open={escalation !== null}
                onOpenChange={(open) => {
                    if (!open && !isPending) escalationGuard.requestClose(closeEscalation);
                }}
            >
                <DialogContent className="max-w-lg bg-card border-border">
                    <DialogHeader>
                        <DialogTitle>Signaler ce doublon à Stéphan</DialogTitle>
                        <DialogDescription>
                            {escalation?.audioConflict
                                ? 'Les deux fiches portent un enregistrement différent : seule une correction directe dans la base peut trancher. Ajoutez une précision si vous en avez une.'
                                : `Un mail part avec ${escalation?.matchedId != null ? 'les deux fiches' : 'la fiche'}. Dites ce qui ne va pas — sans cela, le message ne dit rien de plus que « regardez ».`}
                        </DialogDescription>
                    </DialogHeader>

                    {escalation && (
                        <p className="text-sm text-muted-foreground">
                            « {escalation.title} » <span className="font-normal">#{escalation.flaggedId}</span>
                            {escalation.matchedId != null && <> et #{escalation.matchedId}</>}
                        </p>
                    )}

                    <div className="space-y-1">
                        <Label htmlFor="escalation-note">
                            Ce qui bloque {escalation?.audioConflict ? '(facultatif)' : '*'}
                        </Label>
                        <Textarea
                            id="escalation-note"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Le livre rapproché n’est pas le bon : l’audio proposé est la partie 2, alors que cette fiche est le tome 1…"
                            rows={4}
                            disabled={isPending}
                        />
                    </div>

                    <DialogFooter>
                        <Button variant="outline" disabled={isPending} onClick={() => escalationGuard.requestClose(closeEscalation)}>
                            Annuler
                        </Button>
                        <Button
                            disabled={isPending || (!escalation?.audioConflict && !note.trim())}
                            onClick={sendEscalation}
                        >
                            {isPending ? (
                                <span className="flex items-center gap-2">
                                    <Loader2 className="h-4 w-4 animate-spin" /> Envoi…
                                </span>
                            ) : (
                                <>
                                    <Send className="h-4 w-4" /> Envoyer à Stéphan
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Listening to both folders is often the only way to tell two
                near-identical fiches apart — so the editor opens right here,
                without leaving the queue. */}
            {audioBook && (
                <BookAudioModal
                    isOpen={audioBook !== null}
                    onOpenChange={(open) => {
                        if (!open) setAudioBook(null);
                    }}
                    bookId={audioBook.id}
                    onChanged={() => router.refresh()}
                />
            )}
        </div>
    );
}

interface FusePayload {
    survivorId: number;
    removedId: number;
    overrides: string[];
    pulledLabels: string[];
    proposedMatchId: number | null;
}

function PairCard({
    flagged,
    matched: proposed,
    candidates,
    busy,
    onRequestFuse,
    onRequestDelete,
    onDismiss,
    onEscalate,
    onListen,
}: {
    flagged: ReviewBook;
    matched: ReviewBook | null;
    candidates: ReviewBook[];
    busy: boolean;
    onRequestFuse: (p: FusePayload) => void;
    onRequestDelete: (book: ReviewBook) => void;
    onDismiss: (bookId: number) => void;
    onEscalate: (target: EscalationTarget) => void;
    onListen: (book: ReviewBook) => void;
}) {
    const [mode, setMode] = useState<'collapsed' | 'fuse' | 'distinct'>('collapsed');
    /**
     * Le livre que le permanent a mis en face, à la place de celui que l'import
     * proposait. Le rapprochement de l'import est un indice, pas un verdict : il
     * rapproche « tome 1 » du dossier « pt 2 », et la file ne savait alors que
     * fusionner à tort, écarter le signalement ou passer la main.
     */
    const [chosenMatch, setChosenMatch] = useState<ReviewBook | null>(null);
    const [picking, setPicking] = useState(false);

    const matched = chosenMatch ?? proposed;

    // Changer de livre en face invalide les cases cochées : elles désignaient des
    // champs de l'ancienne fiche.
    const chooseMatch = (book: ReviewBook | null) => {
        // Les cases cochées vivent dans FuseComparison, remonté (key) quand le
        // livre en face change.
        setChosenMatch(book);
        setPicking(false);
        setMode(book ? 'fuse' : 'collapsed');
    };

    const picker = (
        <MatchPicker
            flagged={flagged}
            candidates={candidates}
            busy={busy}
            onChoose={chooseMatch}
            onCancel={proposed || chosenMatch ? () => setPicking(false) : undefined}
        />
    );

    if (!matched) {
        return (
            <Card>
                <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                    <div>
                        <CardTitle as="h2" className="text-base">
                            {flagged.title} <CopyIdButton id={flagged.id} label="du livre" className="text-muted-foreground font-normal" />
                        </CardTitle>
                        <CardDescription>{flagged.author}</CardDescription>
                    </div>
                    {candidates.length === 0 && <Badge variant="secondary">Aucun correspondant trouvé</Badge>}
                </CardHeader>
                <CardContent className="space-y-3">
                    <div className="flex justify-end gap-2">
                        <ListenButton book={flagged} onListen={onListen} />
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => onDismiss(flagged.id)}>
                            <Check className="h-4 w-4" /> Pas un doublon
                        </Button>
                    </div>
                    {/* L'import n'a rien trouvé, ce qui ne veut pas dire qu'il n'y
                        a rien : c'est exactement là que la recherche à la main
                        sert. Sans elle, la seule issue était d'écarter ou de
                        passer la main. */}
                    <div className="border-t border-border/60 pt-3">{picker}</div>
                    <EscalateRow
                        book={flagged}
                        matchedId={null}
                        audioConflict={false}
                        busy={busy}
                        onEscalate={onEscalate}
                        hint="Ce livre est signalé sans qu’aucune fiche ne lui corresponde ?"
                    />
                </CardContent>
            </Card>
        );
    }

    // Asked of the files, not of the path strings: a path at an empty or vanished
    // folder is a dead pointer, and a pair holding one recording between them is
    // perfectly merge-able. The server re-reads the bucket before it refuses, so
    // this can disagree with the outcome only when the cache is stale — in which
    // case the fusion succeeds and the card was merely pessimistic.
    const audioConflict = isDoubleRecording(flagged, matched);
    const diffCount = FIELDS.filter((f) => f.overridable && differs(f, flagged, matched)).length;

    // The card's secondary ways out, in one menu next to its main button rather
    // than three buttons scattered over it. Escalation is in there on every
    // card; a double recording keeps its own button in the amber box instead,
    // where it is the only way out.
    const moreActions = (
        <PairActionsMenu
            busy={busy}
            onReplace={picking ? undefined : () => setPicking(true)}
            onDistinct={mode === 'distinct' ? undefined : () => setMode('distinct')}
            onEscalate={
                audioConflict
                    ? undefined
                    : () =>
                          onEscalate({
                              flaggedId: flagged.id,
                              matchedId: matched.id,
                              title: flagged.title,
                              audioConflict: false,
                          })
            }
            escalated={!!flagged.escalatedAt}
        />
    );

    return (
        <Card>
            {/* Clicking the pair opens the comparison — the whole card is the
                obvious target, and comparing is never destructive. The buttons
                below stay the accessible path for keyboard and screen readers. */}
            <CardHeader
                className={`space-y-3 ${mode === 'collapsed' ? 'cursor-pointer' : ''}`}
                onClick={mode === 'collapsed' ? () => setMode('fuse') : undefined}
            >
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <BookHead book={flagged} onListen={onListen} />
                    <ArrowLeftRight className="hidden sm:block h-5 w-5 text-muted-foreground mx-auto" />
                    <BookHead book={matched} align="right" onListen={onListen} />
                </div>

                {chosenMatch && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Badge variant="secondary">Rapprochement modifié</Badge>
                        <span className="text-muted-foreground">
                            {proposed ? `L’import proposait #${proposed.id}.` : 'L’import n’avait rien trouvé.'}
                        </span>
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-sm"
                            disabled={busy}
                            onClick={(e) => {
                                e.stopPropagation();
                                chooseMatch(null);
                            }}
                        >
                            Rétablir
                        </Button>
                    </div>
                )}

                <div className="text-sm text-muted-foreground">
                    {diffCount === 0
                        ? 'Les champs comparés sont identiques.'
                        : `${diffCount} champ${diffCount > 1 ? 's' : ''} diffère${diffCount > 1 ? 'nt' : ''}.`}
                </div>

                {picking && (
                    <div
                        className="rounded-md border border-border bg-field p-3"
                        // Le clic sur l'en-tête ouvre la comparaison ; à l'intérieur
                        // du sélecteur il ne doit rien faire d'autre que sélectionner.
                        onClick={(e) => e.stopPropagation()}
                    >
                        {picker}
                    </div>
                )}

                {audioConflict && (
                    <div className="space-y-3 rounded-md border border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 p-3 text-sm text-amber-800 dark:text-amber-200">
                        <div className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                            <span>
                                Double enregistrement audio pour ce livre. La version à conserver n’étant pas évidente, une
                                vérification manuelle est nécessaire — la fusion et la suppression sont désactivées.
                            </span>
                        </div>
                        {/* Dead end for the queue: only a direct fix in the database can
                            sort these out, so the card offers the handover instead of
                            leaving the permanent with nothing but disabled buttons. */}
                        <EscalateRow
                            book={flagged}
                            matchedId={matched.id}
                            audioConflict
                            busy={busy}
                            onEscalate={onEscalate}
                            label="Impossible de fusionner, envoyer à Stéphan"
                            className="border-amber-500 bg-transparent text-amber-900 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900/40"
                            stampClassName="text-inherit"
                        />
                    </div>
                )}
            </CardHeader>

            <CardContent className="space-y-4">
                {mode === 'collapsed' && (
                    <div className="flex flex-wrap gap-2">
                        {/* Not "Fusionner": this only opens the comparison, and
                            nothing is merged until the dialogue is confirmed. */}
                        <Button size="sm" disabled={busy} onClick={() => setMode('fuse')}>
                            <ArrowLeftRight className="h-4 w-4" /> Comparer les deux fiches
                        </Button>
                        {moreActions}
                    </div>
                )}

                {mode === 'fuse' && (
                    <FuseComparison
                        key={matched.id}
                        // Always keep the flagged book — it's the live site catalogue
                        // entry that already carries the orders/attributions; the
                        // matched record (the Access import) is absorbed.
                        survivor={flagged}
                        removed={matched}
                        busy={busy}
                        onFuse={(fieldOverrides, pulledLabels) =>
                            onRequestFuse({
                                survivorId: flagged.id,
                                removedId: matched.id,
                                overrides: fieldOverrides,
                                pulledLabels,
                                proposedMatchId: proposed?.id ?? null,
                            })
                        }
                        onCancel={() => setMode('collapsed')}
                        extraActions={moreActions}
                    />
                )}

                {mode === 'distinct' && (
                    <div className="space-y-4">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-sm">
                                <thead>
                                    <tr className="border-b border-border text-left">
                                        <th className="py-2 pr-4 font-medium text-muted-foreground w-40">Champ</th>
                                        <th className="py-2 px-3 font-medium">
                                            {flagged.title} <CopyIdButton id={flagged.id} label="du livre" className="text-muted-foreground font-normal" />
                                        </th>
                                        <th className="py-2 px-3 font-medium">
                                            {matched.title} <CopyIdButton id={matched.id} label="du livre" className="text-muted-foreground font-normal" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {FIELDS.map((f) => {
                                        const d = differs(f, flagged, matched);
                                        return (
                                            <tr key={String(f.key)} className="border-b border-border/60 align-top">
                                                <td className="py-2 pr-4 text-muted-foreground">{f.label}</td>
                                                <td className={`py-2 px-3 ${d ? 'font-medium' : 'text-muted-foreground'}`}>
                                                    {f.render(flagged)}
                                                </td>
                                                <td className={`py-2 px-3 ${d ? 'font-medium' : 'text-muted-foreground'}`}>
                                                    {f.render(matched)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button variant="outline" size="sm" disabled={busy} onClick={() => onDismiss(flagged.id)}>
                                <Check className="h-4 w-4" /> Confirmer : livres distincts
                            </Button>
                            <span className="w-px h-6 bg-border mx-1" aria-hidden />
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={busy || audioConflict}
                                className="text-destructive hover:text-destructive"
                                onClick={() => onRequestDelete(flagged)}
                            >
                                <Trash2 className="h-4 w-4" /> Supprimer #{flagged.id}
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={busy || audioConflict}
                                className="text-destructive hover:text-destructive"
                                onClick={() => onRequestDelete(matched)}
                            >
                                <Trash2 className="h-4 w-4" /> Supprimer #{matched.id}
                            </Button>
                            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setMode('collapsed')}>
                                Annuler
                            </Button>
                            {moreActions}
                        </div>
                    </div>
                )}

                {/* Ce qui reste après le sélecteur. Un rapprochement faux se
                    corrige sur la carte — « pas le bon livre ? » — donc la
                    passe-main ne sert plus qu'au cas qu'aucun choix ne règle : le
                    bon livre n'est pas dans le catalogue. Mesuré sur la base,
                    c'est le cas de 90 % de la file : elle reste dans le menu
                    quel que soit l'état de la carte, et ce cachet dit, menu
                    fermé, qu'elle est déjà partie. Le double audio a déjà la
                    sienne dans l'encadré ci-dessus. */}
                {!audioConflict && flagged.escalatedAt && (
                    <p className="text-sm text-muted-foreground">
                        Signalé le {fmtDate(flagged.escalatedAt)} — traitement manuel en attente.
                    </p>
                )}
            </CardContent>
        </Card>
    );
}

/**
 * Le tableau des champs qui diffèrent, une case par valeur à garder, et le
 * bouton qui demande la fusion. Partagé par les cartes de la file et par
 * « Fusionner deux livres » : une seule façon de choisir ce que garde la fiche
 * fusionnée. Remonté (key) quand l'une des deux fiches change, ce qui remet les
 * cases à zéro — elles désignaient des champs de l'ancienne fiche.
 */
function FuseComparison({
    survivor,
    removed,
    busy,
    onFuse,
    onCancel,
    extraActions,
}: {
    /** Toujours la fiche conservée : celle de la file, ou la « Fiche conservée » choisie. */
    survivor: ReviewBook;
    removed: ReviewBook;
    busy: boolean;
    onFuse: (overrides: string[], pulledLabels: string[]) => void;
    onCancel: () => void;
    extraActions?: ReactNode;
}) {
    // Fields to pull FROM the removed record onto the kept book.
    const [overrides, setOverrides] = useState<Set<string>>(new Set());

    const audioConflict = isDoubleRecording(survivor, removed);
    // Mirrors resolveAudioSide: the folder that actually holds tracks is the one
    // the fused fiche keeps, not simply the survivor's.
    const resultingAudio = bookHoldsTracks(survivor)
        ? survivor.audio_filepath
        : bookHoldsTracks(removed)
          ? removed.audio_filepath
          : (survivor.audio_filepath ?? removed.audio_filepath);

    const toggleField = (key: string, takeFromRemoved: boolean) => {
        setOverrides((prev) => {
            const next = new Set(prev);
            if (takeFromRemoved) next.add(key);
            else next.delete(key);
            return next;
        });
    };

    const startFuse = () => {
        const pulledLabels = FIELDS.filter((f) => overrides.has(String(f.key))).map((f) => f.label);
        onFuse([...overrides], pulledLabels);
    };

    const diffFields = FIELDS.filter((f) => differs(f, survivor, removed));

    return (
        <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
                Pour chaque champ différent, cochez la valeur à garder dans la fiche fusionnée.
            </p>

            {diffFields.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                    Aucune différence à arbitrer. Le livre conservé garde toutes ses valeurs.
                </p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr className="border-b border-border text-left">
                                <th className="py-2 pr-4 font-medium text-muted-foreground w-40">Champ divergent</th>
                                <ColHeader book={survivor} />
                                <ColHeader book={removed} />
                            </tr>
                        </thead>
                        <tbody>
                            {diffFields.map((f) => {
                                const key = String(f.key);
                                const selectable = f.overridable;
                                // For auto/forced fields, the value that survives is locked:
                                // audio → whichever side actually has a file; otherwise the survivor.
                                const forcedKeptId = selectable
                                    ? null
                                    : f.key === 'audio_filepath'
                                      ? hasAudio(survivor)
                                          ? survivor.id
                                          : hasAudio(removed)
                                            ? removed.id
                                            : null
                                      : survivor.id;
                                return (
                                    <tr key={key} className="border-b border-border/60 align-top">
                                        <td className="py-2 pr-4 text-muted-foreground">{f.label}</td>
                                        {[survivor, removed].map((book) => {
                                            const isSurvivorCol = book.id === survivor.id;
                                            const checked = isSurvivorCol ? !overrides.has(key) : overrides.has(key);
                                            return (
                                                <td key={book.id} className="py-2 px-3">
                                                    {selectable ? (
                                                        <label className="flex items-start gap-2 cursor-pointer">
                                                            <Checkbox
                                                                checked={checked}
                                                                disabled={busy}
                                                                onCheckedChange={() =>
                                                                    toggleField(key, !isSurvivorCol)
                                                                }
                                                                className="mt-0.5"
                                                            />
                                                            <span className={checked ? 'font-medium' : 'text-muted-foreground'}>
                                                                {f.render(book)}
                                                            </span>
                                                        </label>
                                                    ) : (
                                                        <label className="flex items-start gap-2">
                                                            <Checkbox
                                                                checked={book.id === forcedKeptId}
                                                                disabled
                                                                className="mt-0.5"
                                                            />
                                                            <span
                                                                className={
                                                                    book.id === forcedKeptId
                                                                        ? 'font-medium'
                                                                        : 'text-muted-foreground'
                                                                }
                                                            >
                                                                {f.key === 'audio_filepath' && hasAudio(book) ? (
                                                                    <span className="inline-flex items-center gap-1">
                                                                        <FileAudio className="h-3.5 w-3.5" />
                                                                        {f.render(book)}
                                                                    </span>
                                                                ) : (
                                                                    f.render(book)
                                                                )}
                                                            </span>
                                                        </label>
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            <p className="text-sm text-muted-foreground inline-flex items-center gap-1">
                <FileAudio className="h-3.5 w-3.5" />
                Fichier audio conservé : <span className="font-medium">{fmtText(resultingAudio)}</span>
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
                {/* The audio conflict blocks the merge itself, never the comparison. */}
                <Button size="sm" disabled={busy || audioConflict} onClick={startFuse}>
                    <ArrowLeftRight className="h-4 w-4" /> Fusionner les deux fiches
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
                    Annuler
                </Button>
                {extraActions}
            </div>
        </div>
    );
}

/**
 * « Fusionner deux livres » : deux fiches que la file ne rapproche pas — l'import
 * ne les a pas signalées, ou pas ensemble. Le permanent les choisit toutes les
 * deux, et dit laquelle garder : sans signalement, aucune n'est « la fiche du
 * site » d'office, d'où le choix explicite et « Inverser ». Le reste — tableau,
 * confirmation, règle du double enregistrement — est celui de la file.
 *
 * Une telle fusion s'annule (onglet « Fusions manuelles ») : voir
 * lib/books/fusionUndo.ts.
 */
function ManualFusePanel({
    busy,
    onRequestFuse,
    onClose,
    onListen,
}: {
    busy: boolean;
    onRequestFuse: (p: FusePayload) => void;
    onClose: () => void;
    onListen: (book: ReviewBook) => void;
}) {
    const [kept, setKept] = useState<ReviewBook | null>(null);
    const [absorbed, setAbsorbed] = useState<ReviewBook | null>(null);
    const keptLabelId = useId();
    const absorbedLabelId = useId();

    const same = !!kept && !!absorbed && kept.id === absorbed.id;
    const ready = !!kept && !!absorbed && !same;
    const audioConflict = ready && isDoubleRecording(kept, absorbed);

    const swap = () => {
        setKept(absorbed);
        setAbsorbed(kept);
    };

    const pickerValue = (b: ReviewBook) => `#${b.id} — ${bookLabel(b)} · ${b.author}`;

    // Deux fiches retrouvées une à une, et les champs choisis dans le tableau :
    // « Fermer », « Annuler » ou quitter la page les perdaient sans un mot.
    const discard = useDiscardGuard({
        dirty: !busy && (!!kept || !!absorbed),
        description: 'La fusion n’a pas été faite. En fermant, les fiches choisies seront perdues.',
        leaveDescription: 'La fusion n’a pas été faite : les fiches choisies dans « Fusionner deux livres » seront perdues.',
        // Le panneau reste ouvert, fiches comprises, quand la file change de
        // page, de recherche ou d'onglet : seul quitter Doublons les perd.
        keptOnSamePath: true,
    });
    const requestClose = () => discard.requestClose(onClose);

    return (
        <Card>
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                <div className="space-y-1.5">
                    <CardTitle as="h2" className="text-base">
                        Fusionner deux livres
                    </CardTitle>
                    <CardDescription>
                        Pour deux fiches qui décrivent le même livre, même si la file ne les a pas rapprochées. La
                        fiche conservée reçoit les demandes, attributions, genres et listes de l’autre, qui est
                        retirée du catalogue. Une fusion faite ici peut être annulée.
                    </CardDescription>
                </div>
                <Button variant="ghost" size="sm" disabled={busy} onClick={requestClose}>
                    <X className="h-4 w-4" /> Fermer
                </Button>
            </CardHeader>

            <CardContent className="space-y-4">
                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
                    <div className="min-w-0 space-y-1">
                        <Label id={keptLabelId}>Fiche conservée</Label>
                        <BookSearchCombobox<ReviewBook>
                            value={kept}
                            onSelect={(b) => setKept(b)}
                            labelledBy={keptLabelId}
                            renderValue={pickerValue}
                            placeholder="Titre, auteur, ISBN ou numéro…"
                            viewHref={(b) => `/admin/books?book=${b.id}`}
                        />
                    </div>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={busy || (!kept && !absorbed)}
                        onClick={swap}
                        aria-label="Inverser la fiche conservée et la fiche absorbée"
                    >
                        <ArrowLeftRight className="h-4 w-4" /> Inverser
                    </Button>
                    <div className="min-w-0 space-y-1">
                        <Label id={absorbedLabelId}>Fiche absorbée</Label>
                        <BookSearchCombobox<ReviewBook>
                            value={absorbed}
                            onSelect={(b) => setAbsorbed(b)}
                            labelledBy={absorbedLabelId}
                            renderValue={pickerValue}
                            placeholder="Titre, auteur, ISBN ou numéro…"
                            viewHref={(b) => `/admin/books?book=${b.id}`}
                        />
                    </div>
                </div>

                {same && (
                    <p className="text-sm text-destructive">
                        Les deux champs désignent la même fiche : choisissez deux livres différents.
                    </p>
                )}

                {ready && (
                    <div className="space-y-4 border-t border-border/60 pt-4">
                        <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                            <BookHead book={kept} onListen={onListen} />
                            <ArrowLeftRight className="mx-auto hidden h-5 w-5 text-muted-foreground sm:block" />
                            <BookHead book={absorbed} align="right" onListen={onListen} />
                        </div>

                        {audioConflict && (
                            <div className="flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>
                                    Double enregistrement audio : les deux fiches ont chacune un enregistrement. La
                                    fusion est impossible, aucun des deux ne doit être perdu.
                                </span>
                            </div>
                        )}

                        <FuseComparison
                            key={`${kept.id}-${absorbed.id}`}
                            survivor={kept}
                            removed={absorbed}
                            busy={busy}
                            onFuse={(fieldOverrides, pulledLabels) =>
                                onRequestFuse({
                                    survivorId: kept.id,
                                    removedId: absorbed.id,
                                    overrides: fieldOverrides,
                                    pulledLabels,
                                    // Aucun rapprochement de l'import : la trace dira « manuel ».
                                    proposedMatchId: null,
                                })
                            }
                            onCancel={requestClose}
                        />
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

/**
 * Une fusion manuelle encore annulable. Même forme que les « Écartés »
 * d'Audio orphelin : ce qui a été fait, quand, et le geste qui le défait.
 */
function FusionCard({ fusion, busy, onUndo }: { fusion: UndoableFusion; busy: boolean; onUndo: () => void }) {
    const { survivor, removed } = fusion;
    return (
        <Card>
            <CardHeader className="space-y-0">
                <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                    <div>
                        <div className="text-sm text-muted-foreground">Fiche conservée</div>
                        <div className="font-semibold">
                            {survivor.title}{' '}
                            <CopyIdButton id={survivor.id} label="du livre" className="font-normal text-muted-foreground" />
                        </div>
                        <div className="text-sm text-muted-foreground">{survivor.author}</div>
                    </div>
                    <ArrowLeftRight className="mx-auto hidden h-5 w-5 text-muted-foreground sm:block" />
                    <div className="sm:text-right">
                        <div className="text-sm text-muted-foreground">Fiche absorbée</div>
                        <div className="font-semibold">
                            {removed.title}{' '}
                            <CopyIdButton id={removed.id} label="du livre" className="font-normal text-muted-foreground" />
                        </div>
                        <div className="text-sm text-muted-foreground">{removed.author}</div>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-field p-3">
                    <p className="text-sm text-muted-foreground">
                        Fusionnées le {fmtDate(fusion.at)}
                        {fusion.by ? ` par ${fusion.by}` : ''}.
                    </p>
                    <Button variant="outline" size="sm" disabled={busy} onClick={onUndo}>
                        <RotateCcw className="h-4 w-4" /> Annuler la fusion
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}

/**
 * Hand this pair over to Stéphan.
 *
 * On every card, not just on the double-recording dead end: the queue only
 * knows how to fusionner, supprimer or écarter, and a pair the import got wrong
 * fits none of the three. Escalating twice sends the same mail twice, so the
 * button locks once the stamp is there and says when it left.
 */
function EscalateRow({
    book,
    matchedId,
    audioConflict,
    busy,
    onEscalate,
    label = 'Signaler à Stéphan',
    hint,
    className,
    /** `text-inherit` inside the amber box, whose own colour already applies. */
    stampClassName = 'text-muted-foreground',
}: {
    book: ReviewBook;
    matchedId: number | null;
    audioConflict: boolean;
    busy: boolean;
    onEscalate: (target: EscalationTarget) => void;
    label?: string;
    hint?: string;
    className?: string;
    stampClassName?: string;
}) {
    const escalated = !!book.escalatedAt;

    return (
        <div className="flex flex-wrap items-center gap-2">
            {hint && !escalated && <span className="mr-auto text-sm text-muted-foreground">{hint}</span>}
            <Button
                variant="outline"
                size="sm"
                disabled={busy || escalated}
                // Wraps instead of the Button's nowrap: « Impossible de fusionner,
                // envoyer à Stéphan » ran past a phone's edge, cut by the layout.
                className={`h-auto min-h-9 whitespace-normal text-left ${className ?? ''}`}
                // The card behind this row opens the comparison on click.
                onClick={(e) => {
                    e.stopPropagation();
                    onEscalate({
                        flaggedId: book.id,
                        matchedId,
                        title: book.title,
                        audioConflict,
                    });
                }}
            >
                <Send className="h-4 w-4" /> {label}
            </Button>
            {escalated && (
                <span className={`text-sm ${stampClassName}`}>
                    Signalé le {fmtDate(book.escalatedAt ?? null)} — traitement manuel en attente.
                </span>
            )}
        </div>
    );
}

/**
 * « Autres actions » on a pair card: the three ways out that are not the
 * comparison itself. An item the card's state makes pointless is left out
 * (no « Livres distincts » while already looking at them as distinct, no
 * « Pas le bon livre ? » with the picker open).
 */
function PairActionsMenu({
    busy,
    onReplace,
    onDistinct,
    onEscalate,
    escalated,
}: {
    busy: boolean;
    onReplace?: () => void;
    onDistinct?: () => void;
    /** Absent on a double recording, whose amber box carries the escalation. */
    onEscalate?: () => void;
    /** Escalating twice sends the same mail twice: the item locks once sent. */
    escalated: boolean;
}) {
    const [open, setOpen] = useState(false);
    const run = (action: () => void) => {
        setOpen(false);
        action();
    };
    const itemClass =
        'flex w-full items-start gap-2 rounded-sm px-3 py-2 text-left text-sm text-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-50';

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" disabled={busy}>
                    <MoreHorizontal className="h-4 w-4" /> Autres actions
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-1 bg-card border-border">
                {onReplace && (
                    <button type="button" className={itemClass} onClick={() => run(onReplace)}>
                        <Replace className="h-4 w-4 mt-0.5 shrink-0" />
                        <span>
                            Pas le bon livre ?
                            <span className="block text-sm text-muted-foreground">Chercher un autre livre à mettre en face</span>
                        </span>
                    </button>
                )}
                {onDistinct && (
                    <button type="button" className={itemClass} onClick={() => run(onDistinct)}>
                        <Check className="h-4 w-4 mt-0.5 shrink-0" />
                        <span>
                            Livres distincts
                            <span className="block text-sm text-muted-foreground">Garder les deux fiches, ou en supprimer une</span>
                        </span>
                    </button>
                )}
                {onEscalate && (
                    <button type="button" className={itemClass} disabled={escalated} onClick={() => run(onEscalate)}>
                        <Send className="h-4 w-4 mt-0.5 shrink-0" />
                        <span>
                            Signaler à Stéphan
                            <span className="block text-sm text-muted-foreground">
                                {escalated ? 'Déjà signalé' : 'Le bon livre n’existe pas dans le catalogue'}
                            </span>
                        </span>
                    </button>
                )}
            </PopoverContent>
        </Popover>
    );
}

function BookHead({
    book,
    align,
    onListen,
}: {
    book: ReviewBook;
    align?: 'right';
    onListen: (book: ReviewBook) => void;
}) {
    return (
        <div className={align === 'right' ? 'sm:text-right' : ''}>
            <div className="font-semibold">
                {book.title} <CopyIdButton id={book.id} label="du livre" className="text-muted-foreground font-normal" />
            </div>
            <div className="text-sm text-muted-foreground">{book.author}</div>
            <div
                className={`mt-1 flex flex-wrap items-center gap-2 ${align === 'right' ? 'sm:justify-end' : ''}`}
            >
                <ListenButton book={book} onListen={onListen} />
            </div>
        </div>
    );
}

/**
 * Choisir le livre à mettre en face.
 *
 * Mène par la recherche, pas par la liste : mesuré sur la base de production,
 * 90 % des livres signalés n'ont aucun candidat proposable, et une liste vide
 * en tête de bloc ferait croire qu'il n'y a rien à trouver. Les suggestions ne
 * s'affichent donc que lorsqu'il y en a — pour 10 % de la file, où elles
 * évitent une recherche que le permanent aurait tapée à la main.
 */
function MatchPicker({
    flagged,
    candidates,
    busy,
    onChoose,
    onCancel,
}: {
    flagged: ReviewBook;
    candidates: ReviewBook[];
    busy: boolean;
    onChoose: (book: ReviewBook) => void;
    onCancel?: () => void;
}) {
    const [manual, setManual] = useState<ReviewBook | null>(null);

    return (
        <div className="space-y-3">
            {candidates.length > 0 && (
                <div className="space-y-2">
                    <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                        Livres au titre proche
                    </p>
                    {candidates.map((b) => (
                        <div
                            key={b.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
                        >
                            <div className="min-w-0">
                                <div className="text-sm">
                                    <CopyIdButton id={b.id} label="du livre" /> — {b.title}
                                    {b.subtitle?.trim() && (
                                        <span className="italic text-muted-foreground"> {b.subtitle}</span>
                                    )}
                                </div>
                                <div className="text-sm text-muted-foreground">
                                    {b.author}
                                    {b.source_access_id != null && ` · n° ${b.source_access_id}`}
                                    {' · '}
                                    {bookHoldsTracks(b)
                                        ? `audio (${b.audioTrackCount ?? '?'})`
                                        : 'pas d’audio'}
                                </div>
                            </div>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => onChoose(b)}>
                                Comparer
                            </Button>
                        </div>
                    ))}
                </div>
            )}

            <div className="space-y-2">
                <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                    {candidates.length > 0 ? 'Ou chercher un autre livre' : 'Chercher le bon livre'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[260px] flex-1">
                        <BookSearchCombobox<ReviewBook>
                            value={manual}
                            onSelect={(b) => setManual(b)}
                            renderValue={(b) => `#${b.id} — ${bookLabel(b)} · ${b.author}`}
                            placeholder="Titre, auteur, ISBN ou numéro…"
                            viewHref={(b) => `/admin/books?book=${b.id}`}
                        />
                    </div>
                    <Button
                        size="sm"
                        // Se comparer à soi-même ne veut rien dire, et la fusion
                        // serait refusée côté serveur de toute façon.
                        disabled={busy || !manual || manual.id === flagged.id}
                        onClick={() => manual && onChoose(manual)}
                    >
                        Comparer
                    </Button>
                    {onCancel && (
                        <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
                            Annuler
                        </Button>
                    )}
                </div>
                {manual && manual.id === flagged.id && (
                    <p className="text-sm text-destructive">
                        C’est la fiche de gauche : choisissez l’autre version du livre.
                    </p>
                )}
            </div>
        </div>
    );
}

/**
 * One side's audio, in one control. The saved path alone does not say what is
 * actually in the folder — and when two fiches both claim a recording, hearing
 * them is the only way to decide which one to keep.
 *
 * Real tracks (bookHoldsTracks), not merely a path: « Écouter (12) » is what
 * tells the permanent the pair holds two recordings. It used to be an « Audio »
 * badge beside an « Écouter » button that was offered — in red — on books with
 * nothing to hear. A book without tracks now just says so.
 */
function ListenButton({ book, onListen }: { book: ReviewBook; onListen: (book: ReviewBook) => void }) {
    const status = book.audioLinkStatus ?? AudioLinkStatus.UNVERIFIED;

    if (!bookHoldsTracks(book)) {
        return (
            <Badge
                variant="secondary"
                className="gap-1 font-normal text-muted-foreground"
                title={getAudioLinkStatusHint(status)}
            >
                <FileX2 className="h-3 w-3" aria-hidden="true" />
                {status === AudioLinkStatus.OK ? 'Pas d’audio' : getAudioLinkStatusLabel(status)}
            </Badge>
        );
    }

    return (
        <Button
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-sm"
            // The card behind this button opens the comparison on click.
            onClick={(e) => {
                e.stopPropagation();
                onListen(book);
            }}
            aria-label={`Écouter l’audio de « ${book.title} » (#${book.id})`}
            title="Écouter le contenu du dossier audio"
        >
            <FileAudio className="h-3.5 w-3.5" />
            Écouter{book.audioTrackCount ? ` (${book.audioTrackCount})` : ''}
        </Button>
    );
}

function ColHeader({ book }: { book: ReviewBook }) {
    return (
        <th className="py-2 px-3 font-normal text-muted-foreground">
            <CopyIdButton id={book.id} label="du livre" />
        </th>
    );
}
