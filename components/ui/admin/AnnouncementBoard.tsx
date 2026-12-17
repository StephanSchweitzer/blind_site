'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, EyeOff, Link2, Megaphone, MessageSquare, Pencil, Plus, RotateCcw, SmilePlus, Trash2, Undo2, X } from 'lucide-react';
import { IntentLink } from '@/components/admin/IntentLink';
import { sectionAccent } from '@/components/admin/section-icons';
import { TEXT_LINK } from '@/components/ui/admin/text-link';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { toast } from '@/hooks/use-toast';
import { apiErrorToast, ApiErrorMessage } from '@/admin/ApiErrorMessage';
import { DatePickerField, fromDayString, toDayString } from '@/admin/DatePickerField';
import { UserSearchCombobox, type UserSearchResult } from '@/admin/UserSearchCombobox';
import { MentionTextarea } from '@/admin/MentionTextarea';
import { readUserError, toUserFacingError, UserFacingError } from '@/lib/user-error';
import { parisDate, parisDateTimeDisplay } from '@/lib/paris-day';
import { cn } from '@/lib/utils';
import { useDirtyTracking, useDiscardGuard } from '@/hooks/useDiscardGuard';
import {
    ANNOUNCEMENT_COMMENT_MAX_LENGTH,
    ANNOUNCEMENT_LINK_LABELS,
    ANNOUNCEMENT_MAX_LENGTH,
    ANNOUNCEMENT_MAX_LINKS,
    ANNOUNCEMENT_REACTIONS,
    mentionPhrase,
    newMentionsOf,
    findMentions,
    type AnnouncementComment,
    type AnnouncementInput,
    type MentionPerson,
    type AnnouncementItem,
    type AnnouncementLinkKind,
    type AnnouncementReactionKind,
    type AnnouncementReactionSummary,
    type AnnouncementState,
} from '@/lib/annonces/types';

/**
 * Le tableau des annonces : sur le tableau de bord (celles que vous n'avez pas
 * encore vues) et sur /admin/annonces (« En cours », « Vues », « Passées »).
 *
 * Une liste de cartes, pas un mur où l'on fait glisser des notes : un mur se
 * parcourt mal au clavier et pas du tout au lecteur d'écran. L'ordre est celui
 * du serveur, de la plus récente à la plus ancienne (lib/annonces/annonces.ts).
 *
 * La couleur est celle de la section (SECTION_ACCENT['Annonces'] dans
 * section-icons.ts), prise par ACCENT, jamais écrite ici : le rose est devenu
 * celui de la note d'un dossier (FilePostIts), et une annonce ne doit pas se
 * lire comme elle.
 */

const ACCENT = sectionAccent('Annonces');

type Mode = 'dashboard' | AnnouncementState;

const PERSON_DAY: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };

/** Jour stocké à minuit UTC : relu en UTC, sinon il glisse à la veille à l'ouest. */
const formatDay = (day: string) =>
    new Date(`${day}T00:00:00.000Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Les premiers mots, pour nommer une annonce dans un bouton. */
const excerpt = (text: string) => {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > 40 ? `${flat.slice(0, 39).trimEnd()}…` : flat;
};

/** « vous, Marie Dupont et Paul Martin » */
const listNames = (names: string[]) =>
    names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;

async function send(url: string, init: RequestInit): Promise<AnnouncementItem> {
    const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
    if (!res.ok) throw await readUserError(res);
    return res.json();
}

const EMPTY: Record<Mode, string> = {
    dashboard: 'Aucune nouvelle annonce.',
    'en-cours': 'Aucune nouvelle annonce.',
    vues: 'Aucune annonce vue encore affichée.',
    passees: 'Aucune annonce passée.',
};

export function AnnouncementBoard({
    initialItems,
    initialTotal,
    mode,
    page = 1,
    limit = 24,
    headingLevel = 'h3',
    onItemsChange,
}: {
    initialItems: AnnouncementItem[];
    initialTotal: number;
    mode: Mode;
    /** Page des passées — la page change par l'URL, qui remonte le composant. */
    page?: number;
    limit?: number;
    /** Le niveau des titres (cachés) des cartes, sous celui de la section. */
    headingLevel?: 'h2' | 'h3';
    /** Les annonces et leur nombre après chaque rechargement — le titre replié du tableau de bord en tire son compte et ses mentions. */
    onItemsChange?: (items: AnnouncementItem[], total: number) => void;
}) {
    const [items, setItems] = useState(initialItems);
    const [total, setTotal] = useState(initialTotal);
    const [editing, setEditing] = useState<AnnouncementItem | 'new' | null>(null);
    const discard = useDiscardGuard({
        description: editing === 'new'
            ? 'Cette annonce n’a pas encore été publiée. En fermant, tout ce qui a été saisi sera perdu.'
            : 'Les modifications apportées à cette annonce n’ont pas été enregistrées. En fermant, elles seront perdues.',
    });
    const closeEditor = () => setEditing(null);
    const [busyId, setBusyId] = useState<number | null>(null);

    const reload = useCallback(async () => {
        const etat = mode === 'dashboard' ? 'en-cours' : mode;
        const params = new URLSearchParams({ etat });
        if (mode === 'passees') {
            params.set('page', String(page));
            params.set('limit', String(limit));
        }
        const res = await fetch(`/api/annonces?${params}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        setItems(data.items);
        setTotal(data.total);
        onItemsChange?.(data.items, data.total);
    }, [mode, page, limit, onItemsChange]);

    const run = useCallback(async (id: number, what: string, action: () => Promise<unknown>) => {
        setBusyId(id);
        try {
            await action();
            await reload();
        } catch (err) {
            toast(apiErrorToast(err, { title: `${what} impossible`, action: `${what} — annonce #${id}` }));
        } finally {
            setBusyId(null);
        }
    }, [reload]);

    const setSeen = (item: AnnouncementItem, on: boolean) =>
        void run(item.id, on ? 'Marquer comme vue' : 'Remettre en cours', async () => {
            await send(`/api/annonces/${item.id}/vu`, { method: 'PUT', body: JSON.stringify({ on }) });
            toast({ title: on ? 'Annonce rangée dans « Vues »' : 'Annonce remise en cours' });
        });

    const setWithdrawn = (item: AnnouncementItem, withdrawn: boolean) =>
        void run(item.id, withdrawn ? 'Retirer l’annonce' : 'Remettre l’annonce pour tous', async () => {
            await send(`/api/annonces/${item.id}`, { method: 'PATCH', body: JSON.stringify({ withdrawn }) });
            toast({ title: withdrawn ? 'Annonce retirée pour tous' : 'Annonce remise pour tous' });
        });

    /*
     * Une réaction remplace la carte par ce que rend le serveur, sans recharger
     * le tableau : rien d'autre n'a changé, et un rechargement déplacerait les
     * cartes sous le pointeur si un collègue venait d'en ajouter une.
     */
    const react = async (item: AnnouncementItem, kind: AnnouncementReactionKind, on: boolean) => {
        try {
            const updated = await send(`/api/annonces/${item.id}/reactions`, { method: 'PUT', body: JSON.stringify({ kind, on }) });
            setItems((current) => current.map((other) => (other.id === updated.id ? updated : other)));
        } catch (err) {
            const what = on ? 'Réagir' : 'Retirer la réaction';
            toast(apiErrorToast(err, { title: `${what} impossible`, action: `${what} — annonce #${item.id}` }));
        }
    };

    const saved = async () => {
        setEditing(null);
        await reload();
    };

    return (
        <div className="space-y-4">
            {mode !== 'passees' && (
                <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" onClick={() => setEditing('new')} className="gap-2">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Ajouter une annonce
                    </Button>
                    {mode === 'dashboard' && (
                        <IntentLink href="/admin/annonces?etat=vues" className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
                            Voir les annonces vues ou passées
                        </IntentLink>
                    )}
                    {total > items.length && (
                        <span className="text-sm text-muted-foreground">
                            {items.length} affichées sur {total}
                        </span>
                    )}
                </div>
            )}

            {items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-5 py-4 text-sm text-muted-foreground">{EMPTY[mode]}</p>
            ) : (
                // `items-start` : chaque carte garde sa hauteur. Étirées à la plus
                // haute de la rangée, des commentaires dépliés laissaient leurs
                // voisines en grands cadres vides.
                //
                // La largeur d'une colonne vient de la rangée de boutons, pas de la
                // fenêtre : « Remettre en cours · Réagir · Modifier · Retirer pour
                // tous » tient sur une ligne (~585 px avec le cadre de la carte), même
                // sous un texte court. 37rem = cette rangée au plus large ; `min(…,100%)`
                // laisse la colonne rétrécir (et les boutons passer à la ligne) quand
                // l'écran lui-même est plus étroit.
                <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[repeat(auto-fill,minmax(min(37rem,100%),1fr))]">
                    {items.map((item) => (
                        <li key={item.id}>
                            <AnnouncementCard
                                item={item}
                                busy={busyId === item.id}
                                headingLevel={headingLevel}
                                onSeen={(on) => setSeen(item, on)}
                                onWithdrawn={(withdrawn) => setWithdrawn(item, withdrawn)}
                                onEdit={() => setEditing(item)}
                                onReact={(kind, on) => react(item, kind, on)}
                                onChanged={(updated) => setItems((current) => current.map((other) => (other.id === updated.id ? updated : other)))}
                            />
                        </li>
                    ))}
                </ul>
            )}

            <Dialog open={editing !== null} onOpenChange={(open) => discard.onOpenChange(open, (open) => { if (!open) closeEditor(); })}>
                <DialogContent className="max-w-xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                    {editing !== null && (
                        <AnnouncementForm
                            key={editing === 'new' ? 'new' : editing.id}
                            item={editing === 'new' ? null : editing}
                            onSaved={saved}
                            onCancel={() => discard.requestClose(closeEditor)}
                            dirtyRef={discard.dirtyRef}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}

function AnnouncementCard({
    item,
    busy,
    headingLevel: Heading,
    onSeen,
    onWithdrawn,
    onEdit,
    onReact,
    onChanged,
}: {
    item: AnnouncementItem;
    busy: boolean;
    headingLevel: 'h2' | 'h3';
    onSeen: (on: boolean) => void;
    onWithdrawn: (withdrawn: boolean) => void;
    onEdit: () => void;
    onReact: (kind: AnnouncementReactionKind, on: boolean) => Promise<void>;
    /** L'annonce telle que le serveur la rend après un commentaire : la carte la remplace. */
    onChanged: (updated: AnnouncementItem) => void;
}) {
    const headingId = useId();
    const name = excerpt(item.content);
    const written = `${item.author?.name ?? 'Auteur inconnu'} · ${parisDate(new Date(item.createdAt), PERSON_DAY)}`;
    // Pas encore vue, ou commentée par un autre depuis votre « Vu » : « Vu » la range (de nouveau).
    const toSee = !item.seenByMe || item.newComments > 0;

    return (
        <article
            id={`annonce-${item.id}`}
            aria-labelledby={headingId}
            className={cn(
                // L'ancre de « Voir l'annonce », depuis un dossier (LinkedAnnouncements) ;
                // la marge garde la carte sous la barre du haut.
                'flex h-full scroll-mt-28 flex-col gap-3 rounded-lg border bg-card p-4 text-foreground',
                item.past ? 'border-border' : ACCENT.border,
            )}
        >
            <Heading id={headingId} className="sr-only">
                Annonce de {item.author?.name ?? 'auteur inconnu'} : {name}
            </Heading>

            {item.endsOn && !item.past && (
                <p className="text-sm text-muted-foreground">Jusqu’au {formatDay(item.endsOn)}</p>
            )}

            <p className="whitespace-pre-wrap break-words text-base">{item.content}</p>

            {item.links.length > 0 && (
                <ul className="space-y-1 text-sm" aria-label="Liée à">
                    {item.links.map((link) => (
                        <li key={`${link.kind}:${link.id}`}>
                            <IntentLink
                                href={link.href}
                                className={cn(
                                    'inline-flex items-center gap-1.5 font-medium underline underline-offset-2 hover:text-foreground',
                                    link.deleted && 'line-through text-muted-foreground',
                                )}
                            >
                                <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                {link.label}
                            </IntentLink>
                            {link.deleted && <span className="text-muted-foreground"> (supprimée)</span>}
                        </li>
                    ))}
                </ul>
            )}

            <div className="mt-auto space-y-3">
                {item.reactions.length > 0 && <ReactionRow reactions={item.reactions} onReact={onReact} />}
                <p className="text-sm text-muted-foreground">
                    {written}
                    {item.seenBy.length > 0 && (
                        <>
                            <br />
                            Vu par {listNames(item.seenBy)}
                        </>
                    )}
                    {item.withdrawnAt ? (
                        <>
                            <br />
                            Retirée{item.withdrawnBy ? ` par ${item.withdrawnBy.name}` : ''} le {parisDate(new Date(item.withdrawnAt), PERSON_DAY)}
                        </>
                    ) : item.past && item.endsOn ? (
                        <>
                            <br />
                            Affichée jusqu’au {formatDay(item.endsOn)}
                        </>
                    ) : null}
                </p>
                {/* Une seule ligne dès `lg` ; en dessous (mobile, tablette), les boutons passent à la ligne. */}
                <div className="flex flex-wrap gap-2 lg:flex-nowrap">
                    {!item.past && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onSeen(toSee)}
                            disabled={busy}
                            aria-label={`${toSee ? 'Vu' : 'Remettre en cours'} : ${name}`}
                            className="gap-1.5 bg-card"
                        >
                            {toSee ? <Check className="h-4 w-4" aria-hidden="true" /> : <RotateCcw className="h-4 w-4" aria-hidden="true" />}
                            {toSee ? 'Vu' : 'Remettre en cours'}
                        </Button>
                    )}
                    {item.canEdit && item.withdrawnAt && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onWithdrawn(false)}
                            disabled={busy}
                            aria-label={`Remettre pour tous : ${name}`}
                            className="gap-1.5 bg-card"
                        >
                            <Undo2 className="h-4 w-4" aria-hidden="true" />
                            Remettre pour tous
                        </Button>
                    )}
                    <ReactionPicker name={name} reactions={item.reactions} onReact={onReact} disabled={busy} />
                    {item.canEdit && !item.withdrawnAt && (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={onEdit}
                            disabled={busy}
                            aria-label={`Modifier : ${name}`}
                            className="gap-1.5"
                        >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            Modifier
                        </Button>
                    )}
                    {item.canEdit && !item.past && (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => onWithdrawn(true)}
                            disabled={busy}
                            aria-label={`Retirer pour tous : ${name}`}
                            className="gap-1.5"
                        >
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                            Retirer pour tous
                        </Button>
                    )}
                </div>
                <CommentThread item={item} name={name} onChanged={onChanged} />
            </div>
        </article>
    );
}

// ── dans un dossier ─────────────────────────────────────────────────────────

const LINK_PARAM: Record<AnnouncementLinkKind, string> = {
    user: 'userId',
    order: 'orderId',
    assignment: 'assignmentId',
    bill: 'billId',
};

/**
 * Les annonces en cours qui citent un dossier, affichées dans ce dossier : la
 * fiche d'une personne, la fenêtre d'une demande, d'une attribution ou d'une
 * facture (lib/annonces/annonces.ts, listLinkedAnnouncements, dit pourquoi).
 *
 * Une ligne par annonce, pas sa carte : ni réactions, ni commentaires, ni
 * « Vu », qui ne se font qu'à un endroit — sinon une annonce liée à vingt
 * demandes vivrait en vingt exemplaires. « Voir l'annonce » ouvre la carte
 * entière, dans un nouvel onglet comme la note liée de FilePostIts : la fenêtre
 * du dossier reste ouverte, avec ce qu'on y a saisi.
 *
 * Le bleu des annonces, sur un cadre plein et sans feuille : rien ici ne doit
 * se lire comme la note rose du dossier, qui reste la consigne propre à lui.
 * Rien n'est affiché quand aucune annonce ne le cite — pas de « Aucune
 * annonce » dans chaque fenêtre.
 *
 * `initialItems` quand le serveur les a déjà lues (la fiche d'une personne) ;
 * sinon elles sont demandées à l'ouverture (les fenêtres de modification).
 */
export function LinkedAnnouncements({
    kind,
    id,
    initialItems,
    headingLevel: Heading = 'h3',
    className,
}: {
    kind: AnnouncementLinkKind;
    id: number;
    initialItems?: AnnouncementItem[];
    /** h3 dans une fenêtre, dont le titre est le h2 ; h2 sur la fiche. */
    headingLevel?: 'h2' | 'h3';
    className?: string;
}) {
    const [items, setItems] = useState<AnnouncementItem[]>(initialItems ?? []);
    const headingId = useId();

    useEffect(() => {
        if (initialItems) return;
        const controller = new AbortController();
        fetch(`/api/annonces?${LINK_PARAM[kind]}=${id}`, { signal: controller.signal, cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .then((data: { items: AnnouncementItem[] } | null) => { if (data) setItems(data.items); })
            .catch(() => { /* une annonce manquante ne doit pas gêner l'ouverture du dossier */ });
        return () => controller.abort();
    }, [kind, id, initialItems]);

    if (items.length === 0) return null;

    return (
        <section
            aria-labelledby={headingId}
            className={cn('rounded-lg border bg-card px-4 py-3 text-foreground', ACCENT.border, className)}
        >
            <Heading id={headingId} className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Megaphone className={cn('h-4 w-4', ACCENT.text)} aria-hidden="true" />
                {items.length > 1 ? `${items.length} annonces en cours` : 'Annonce en cours'}
            </Heading>
            <ul className="divide-y divide-border">
                {items.map((item) => <LinkedAnnouncementRow key={item.id} item={item} />)}
            </ul>
        </section>
    );
}

function LinkedAnnouncementRow({ item }: { item: AnnouncementItem }) {
    const textRef = useRef<HTMLParagraphElement>(null);
    const [open, setOpen] = useState(false);
    // Repliée sur trois lignes, « Voir plus » seulement si elle est vraiment
    // coupée — mesuré, comme la note liée de FilePostIts : la largeur de la
    // fenêtre en décide, pas le nombre de caractères.
    const [cut, setCut] = useState(false);
    useEffect(() => {
        const el = textRef.current;
        if (!el || open) return;
        const observer = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 1));
        observer.observe(el);
        return () => observer.disconnect();
    }, [open, item.content]);

    // L'onglet où elle se trouve pour vous : « Vues » si vous l'avez rangée
    // (et que personne ne l'a commentée depuis), « En cours » sinon.
    const inMyCurrent = !item.seenByMe || item.newComments > 0;
    const href = `/admin/annonces${inMyCurrent ? '' : '?etat=vues'}#annonce-${item.id}`;

    return (
        <li className="py-2">
            <p ref={textRef} className={cn('whitespace-pre-wrap break-words text-sm text-foreground', !open && 'line-clamp-3')}>
                {item.content}
            </p>
            {(cut || open) && (
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    className="mt-1 text-sm font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                    {open ? 'Voir moins' : 'Voir plus'}
                </button>
            )}
            <p className="mt-1 text-sm text-muted-foreground">
                {item.author?.name ?? 'Auteur inconnu'} · {parisDate(new Date(item.createdAt), PERSON_DAY)}
                {item.endsOn && <> · jusqu’au {formatDay(item.endsOn)}</>}
                {' · '}
                <IntentLink
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Voir l’annonce : ${excerpt(item.content)}`}
                    className={cn('font-medium whitespace-nowrap', TEXT_LINK)}
                >
                    Voir l’annonce
                </IntentLink>
            </p>
        </li>
    );
}

const MENTION_HINT = 'Pour citer quelqu’un, écrivez « @ » puis choisissez-le dans la liste.';

/**
 * Le texte d'un commentaire, ses mentions en bleu : les « @Prénom » choisis
 * dans la liste « @ » — ceux qui, chez la personne citée, font « vous
 * mentionne ». Un « @ » tapé sans choisir reste du texte ordinaire, ce qui dit
 * à l'auteur, d'un coup d'œil, qui a vraiment été cité.
 */
function CommentText({ comment }: { comment: AnnouncementComment }) {
    const spans = findMentions(comment.content, comment.mentions);
    if (spans.length === 0) return <>{comment.content}</>;
    const parts: React.ReactNode[] = [];
    let at = 0;
    for (const span of spans) {
        if (span.start > at) parts.push(comment.content.slice(at, span.start));
        parts.push(
            <span key={span.start} className={cn('font-semibold', ACCENT.text)}>
                {comment.content.slice(span.start, span.end)}
            </span>,
        );
        at = span.end;
    }
    if (at < comment.content.length) parts.push(comment.content.slice(at));
    return <>{parts}</>;
}

/**
 * Les commentaires d'une annonce : une liste plate sous la carte, repliée sauf
 * quand un collègue a écrit depuis votre « Vu » — c'est pour eux que l'annonce
 * est revenue dans « En cours ». On répond à quelqu'un en le citant (« @Marie ») :
 * pas de fil, pas de notification ; le commentaire qui vous cite porte
 * « vous mentionne ». La liste « @ » est dans MentionTextarea, et c'est elle
 * qui décide qui est cité : un nom tapé à la main ne cite personne.
 *
 * Passée, l'annonce se relit sans se discuter : plus de champ, et la partie
 * disparaît tout à fait si personne n'avait rien écrit.
 *
 * Pas de toast après publication, correction ou suppression : le commentaire
 * paraît, change ou disparaît sous les yeux, comme une réaction.
 */
function CommentThread({
    item,
    name,
    onChanged,
}: {
    item: AnnouncementItem;
    name: string;
    onChanged: (updated: AnnouncementItem) => void;
}) {
    const ids = { panel: useId(), field: useId() };
    const confirm = useConfirm();
    const toggleRef = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(item.newComments > 0);
    const [draft, setDraft] = useState('');
    const [draftMentions, setDraftMentions] = useState<MentionPerson[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<UserFacingError | null>(null);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    // Le bouton qui a disparu sous le clavier (l'éditeur fermé, le commentaire
    // supprimé) : le focus revient à son voisin au lieu de retomber sur la page.
    const [focusAfter, setFocusAfter] = useState<string | null>(null);

    useEffect(() => {
        if (focusAfter === null) return;
        const target = focusAfter === 'toggle' ? toggleRef.current : document.getElementById(focusAfter);
        target?.focus();
    }, [focusAfter, item]);

    const count = item.comments.length;
    if (item.past && count === 0) return null;

    const base = `/api/annonces/${item.id}/commentaires`;
    const remaining = ANNOUNCEMENT_COMMENT_MAX_LENGTH - draft.length;
    const editButtonId = (commentId: number) => `${ids.panel}-modifier-${commentId}`;

    const publish = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!draft.trim() || saving) return;
        setSaving(true);
        setError(null);
        try {
            onChanged(await send(base, { method: 'POST', body: JSON.stringify({ content: draft, mentions: draftMentions.map((m) => m.id) }) }));
            setDraft('');
            setDraftMentions([]);
        } catch (err) {
            setError(toUserFacingError(err));
        } finally {
            setSaving(false);
        }
    };

    const remove = async (comment: AnnouncementComment) => {
        const ok = await confirm({
            title: 'Supprimer ce commentaire ?',
            description: comment.mine
                ? 'Il disparaît de l’annonce pour tout le monde.'
                : `Le commentaire de ${comment.author?.name ?? 'son auteur'} disparaît de l’annonce pour tout le monde.`,
            confirmLabel: 'Supprimer',
            destructive: true,
        });
        if (!ok) return;
        setDeletingId(comment.id);
        try {
            onChanged(await send(`${base}/${comment.id}`, { method: 'DELETE' }));
            setFocusAfter('toggle');
        } catch (err) {
            toast(apiErrorToast(err, { title: 'Supprimer le commentaire impossible', action: `Supprimer le commentaire #${comment.id} — annonce #${item.id}` }));
        } finally {
            setDeletingId(null);
        }
    };

    const closeEditor = (commentId: number) => {
        setEditingId(null);
        setFocusAfter(editButtonId(commentId));
    };

    const toggleLabel = count === 0 ? 'Commenter' : `Commentaires (${count})`;
    const newLabel = item.newComments > 0 ? `· ${item.newComments} nouveau${item.newComments > 1 ? 'x' : ''}${mentionPhrase(newMentionsOf(item), item.newComments)}` : null;

    return (
        <div className="space-y-3 border-t border-border pt-3">
            <Button
                ref={toggleRef}
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => { setFocusAfter(null); setOpen((value) => !value); }}
                aria-expanded={open}
                aria-controls={ids.panel}
                aria-label={`${toggleLabel}${newLabel ? ` ${newLabel}` : ''} : ${name}`}
                className="gap-1.5"
            >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                {toggleLabel}
                {newLabel && <span className={cn('font-semibold', ACCENT.text)}>{newLabel}</span>}
                <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
            </Button>

            <div id={ids.panel} hidden={!open} className="space-y-3">
                {count > 0 && (
                    <ul className="space-y-3" aria-label={`Commentaires : ${name}`}>
                        {item.comments.map((comment) => (
                            <li key={comment.id} className="space-y-1">
                                <p className="text-sm text-muted-foreground">
                                    {comment.author?.name ?? 'Auteur inconnu'} · {parisDateTimeDisplay(comment.createdAt)}
                                    {comment.editedAt && ' · modifié'}
                                    {comment.isNew && <span className={cn('font-semibold', ACCENT.text)}> · nouveau</span>}
                                    {comment.mentionsMe && <span className={cn('font-semibold', ACCENT.text)}> · vous mentionne</span>}
                                </p>
                                {editingId === comment.id ? (
                                    <CommentEditor
                                        comment={comment}
                                        url={`${base}/${comment.id}`}
                                        onSaved={(updated) => { onChanged(updated); closeEditor(comment.id); }}
                                        onCancel={() => closeEditor(comment.id)}
                                    />
                                ) : (
                                    <>
                                        <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                                            <CommentText comment={comment} />
                                        </p>
                                        {((comment.mine && !item.past) || comment.canDelete) && (
                                            <div className="flex flex-wrap gap-1">
                                                {comment.mine && !item.past && (
                                                    <Button
                                                        id={editButtonId(comment.id)}
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => { setFocusAfter(null); setEditingId(comment.id); }}
                                                        disabled={deletingId === comment.id}
                                                        aria-label={`Modifier le commentaire : ${excerpt(comment.content)}`}
                                                        className="h-8 gap-1 px-2"
                                                    >
                                                        <Pencil className="h-4 w-4" aria-hidden="true" />
                                                        Modifier
                                                    </Button>
                                                )}
                                                {comment.canDelete && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => void remove(comment)}
                                                        disabled={deletingId === comment.id}
                                                        aria-label={`Supprimer le commentaire : ${excerpt(comment.content)}`}
                                                        className="h-8 gap-1 px-2"
                                                    >
                                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                        Supprimer
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                {!item.past && (
                    <form onSubmit={publish} className="space-y-2">
                        <label htmlFor={ids.field} className="text-sm font-medium text-foreground">
                            Votre commentaire
                        </label>
                        <MentionTextarea
                            id={ids.field}
                            value={draft}
                            onValueChange={(value) => { setDraft(value); setError(null); }}
                            mentions={draftMentions}
                            onMentionsChange={setDraftMentions}
                            maxLength={ANNOUNCEMENT_COMMENT_MAX_LENGTH}
                            rows={2}
                            required
                            aria-describedby={`${ids.field}-hint ${ids.field}-count`}
                        />
                        <p id={`${ids.field}-hint`} className="text-sm text-muted-foreground">
                            {MENTION_HINT}
                        </p>
                        <p id={`${ids.field}-count`} className="text-sm text-muted-foreground">
                            {remaining} caractère{remaining > 1 ? 's' : ''} restant{remaining > 1 ? 's' : ''}
                        </p>
                        {error && (
                            <div role="alert" className="rounded-md border border-red-500 bg-red-100 px-4 py-3 text-sm text-red-900 dark:bg-red-900/30 dark:text-red-200">
                                <ApiErrorMessage error={error} action={`Commenter l’annonce #${item.id}`} />
                            </div>
                        )}
                        <div className="flex justify-end">
                            <Button type="submit" size="sm" disabled={saving || !draft.trim()}>
                                {saving ? 'Enregistrement…' : 'Publier'}
                            </Button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}

/** Corriger son commentaire en place : le texte devient un champ, « Enregistrer » ou « Annuler ». */
function CommentEditor({
    comment,
    url,
    onSaved,
    onCancel,
}: {
    comment: AnnouncementComment;
    url: string;
    onSaved: (updated: AnnouncementItem) => void;
    onCancel: () => void;
}) {
    const fieldId = useId();
    const [text, setText] = useState(comment.content);
    const [mentions, setMentions] = useState<MentionPerson[]>(comment.mentions);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<UserFacingError | null>(null);
    const remaining = ANNOUNCEMENT_COMMENT_MAX_LENGTH - text.length;

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!text.trim() || saving) return;
        setSaving(true);
        setError(null);
        try {
            onSaved(await send(url, { method: 'PATCH', body: JSON.stringify({ content: text, mentions: mentions.map((m) => m.id) }) }));
        } catch (err) {
            setError(toUserFacingError(err));
            setSaving(false);
        }
    };

    return (
        <form onSubmit={save} className="space-y-2">
            <label htmlFor={fieldId} className="text-sm font-medium text-foreground">
                Votre commentaire
            </label>
            <MentionTextarea
                id={fieldId}
                value={text}
                onValueChange={(value) => { setText(value); setError(null); }}
                mentions={mentions}
                onMentionsChange={setMentions}
                maxLength={ANNOUNCEMENT_COMMENT_MAX_LENGTH}
                rows={2}
                required
                autoFocus
                aria-describedby={`${fieldId}-hint ${fieldId}-count`}
            />
            <p id={`${fieldId}-hint`} className="text-sm text-muted-foreground">
                {MENTION_HINT}
            </p>
            <p id={`${fieldId}-count`} className="text-sm text-muted-foreground">
                {remaining} caractère{remaining > 1 ? 's' : ''} restant{remaining > 1 ? 's' : ''}
            </p>
            {error && (
                <div role="alert" className="rounded-md border border-red-500 bg-red-100 px-4 py-3 text-sm text-red-900 dark:bg-red-900/30 dark:text-red-200">
                    <ApiErrorMessage error={error} action={`Modifier le commentaire #${comment.id}`} />
                </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={saving}>
                    Annuler
                </Button>
                <Button type="submit" size="sm" disabled={saving || !text.trim()}>
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
            </div>
        </form>
    );
}

/**
 * Les réactions données, une pastille par émoji avec son nombre. La pastille
 * est un bouton : la vôtre (bordée de la couleur des annonces) se retire, les autres s'ajoutent.
 * Qui a réagi se lit au survol et au focus — l'infobulle CSS est cachée aux
 * lecteurs d'écran, qui ont déjà les noms dans l'aria-label.
 */
function ReactionRow({
    reactions,
    onReact,
}: {
    reactions: AnnouncementReactionSummary[];
    onReact: (kind: AnnouncementReactionKind, on: boolean) => Promise<void>;
}) {
    const [pending, setPending] = useState<AnnouncementReactionKind | null>(null);
    return (
        <ul className="flex flex-wrap gap-1.5" aria-label="Réactions">
            {reactions.map((reaction) => {
                const meta = ANNOUNCEMENT_REACTIONS.find((r) => r.kind === reaction.kind)!;
                const who = listNames(reaction.names);
                return (
                    <li key={reaction.kind} className="group relative">
                        <button
                            type="button"
                            aria-pressed={reaction.mine}
                            aria-label={`${meta.label}, ${reaction.count} : ${who}`}
                            disabled={pending !== null}
                            onClick={async () => {
                                setPending(reaction.kind);
                                await onReact(reaction.kind, !reaction.mine);
                                setPending(null);
                            }}
                            className={cn(
                                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm tabular-nums hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                                reaction.mine
                                    ? cn('bg-card font-semibold', ACCENT.border)
                                    : 'border-border bg-card',
                            )}
                        >
                            <span aria-hidden="true">{meta.emoji}</span>
                            {reaction.count}
                        </button>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden w-max max-w-60 rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md group-hover:block group-focus-within:block"
                        >
                            {meta.label} : {who}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}

/**
 * « Réagir » ouvre les quatre émojis. Ceux que vous avez déjà donnés y sont
 * marqués et s'y retirent : le menu dit votre état, pas seulement un ajout.
 * Il se referme après un choix — on réagit une fois, on ne coche pas une liste.
 */
function ReactionPicker({
    name,
    reactions,
    onReact,
    disabled,
}: {
    name: string;
    reactions: AnnouncementReactionSummary[];
    onReact: (kind: AnnouncementReactionKind, on: boolean) => Promise<void>;
    disabled: boolean;
}) {
    const [open, setOpen] = useState(false);
    const mine = new Set(reactions.filter((r) => r.mine).map((r) => r.kind));
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button type="button" size="sm" variant="ghost" disabled={disabled} aria-label={`Réagir : ${name}`} className="gap-1.5">
                    <SmilePlus className="h-4 w-4" aria-hidden="true" />
                    Réagir
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto bg-card border-border p-1.5">
                <div role="group" aria-label="Choisir une réaction" className="flex gap-1">
                    {ANNOUNCEMENT_REACTIONS.map((reaction) => {
                        const given = mine.has(reaction.kind);
                        return (
                            <button
                                key={reaction.kind}
                                type="button"
                                aria-pressed={given}
                                aria-label={reaction.label}
                                title={reaction.label}
                                onClick={() => {
                                    setOpen(false);
                                    void onReact(reaction.kind, !given);
                                }}
                                className={cn(
                                    'flex h-10 w-10 items-center justify-center rounded-md border text-xl hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    given ? ACCENT.border : 'border-transparent',
                                )}
                            >
                                <span aria-hidden="true">{reaction.emoji}</span>
                            </button>
                        );
                    })}
                </div>
            </PopoverContent>
        </Popover>
    );
}

/** Le numéro attendu pour chaque type de lien, dans le champ « N° ». */
const NUMBER_LABEL: Record<Exclude<AnnouncementLinkKind, 'user'>, string> = {
    order: 'N° de la demande',
    assignment: 'N° de l’attribution',
    bill: 'N° de la facture',
};

type DraftLink = { kind: AnnouncementLinkKind; id: number; label: string };

function AnnouncementForm({
    item,
    onSaved,
    onCancel,
    dirtyRef,
}: {
    item: AnnouncementItem | null;
    onSaved: () => void;
    onCancel: () => void;
    dirtyRef?: React.RefObject<boolean>;
}) {
    const ids = { text: useId(), date: useId(), link: useId(), number: useId() };
    const [content, setContent] = useState(item?.content ?? '');
    const [endsOn, setEndsOn] = useState<Date | null>(fromDayString(item?.endsOn));
    const [links, setLinks] = useState<DraftLink[]>(item?.links.map(({ kind, id, label }) => ({ kind, id, label })) ?? []);
    const [linkKind, setLinkKind] = useState<AnnouncementLinkKind>('order');
    const [number, setNumber] = useState('');
    const [error, setError] = useState<UserFacingError | null>(null);
    const [saving, setSaving] = useState(false);
    const { markSaved } = useDirtyTracking([content, endsOn, links.map((l) => `${l.kind}:${l.id}`).join(',')], dirtyRef);

    const full = links.length >= ANNOUNCEMENT_MAX_LINKS;

    const addLink = (link: DraftLink) => {
        setError(null);
        if (links.some((l) => l.kind === link.kind && l.id === link.id)) return;
        setLinks((current) => [...current, link]);
    };

    const addNumber = () => {
        if (linkKind === 'user') return;
        const id = Number(number.trim().replace(/^#/, ''));
        if (!Number.isInteger(id) || id <= 0) {
            setError(new UserFacingError(`Indiquez le ${NUMBER_LABEL[linkKind].toLowerCase()}.`, 'known'));
            return;
        }
        addLink({ kind: linkKind, id, label: `${ANNOUNCEMENT_LINK_LABELS[linkKind]} #${id}` });
        setNumber('');
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        const body: AnnouncementInput = {
            content,
            endsOn: endsOn ? toDayString(endsOn) : null,
            links: links.map(({ kind, id }) => ({ kind, id })),
        };
        setSaving(true);
        try {
            await send(item ? `/api/annonces/${item.id}` : '/api/annonces', {
                method: item ? 'PATCH' : 'POST',
                body: JSON.stringify(body),
            });
            toast({ title: item ? 'Annonce modifiée' : 'Annonce publiée' });
            markSaved();
            onSaved();
        } catch (err) {
            setError(toUserFacingError(err));
        } finally {
            setSaving(false);
        }
    };

    const remaining = ANNOUNCEMENT_MAX_LENGTH - content.length;

    return (
        <form onSubmit={submit} className="space-y-5">
            <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-foreground">
                    <Megaphone className={cn('h-5 w-5', ACCENT.text)} aria-hidden="true" />
                    {item ? 'Modifier l’annonce' : 'Ajouter une annonce'}
                </DialogTitle>
                <DialogDescription>Tous les permanents la verront sur le tableau de bord, jusqu’à ce qu’ils cliquent « Vu ».</DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
                <label htmlFor={ids.text} className="text-sm font-medium text-foreground">
                    Texte <span className="text-red-400">*</span>
                </label>
                <Textarea
                    id={ids.text}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    maxLength={ANNOUNCEMENT_MAX_LENGTH}
                    rows={5}
                    required
                    autoFocus
                    aria-describedby={`${ids.text}-count`}
                />
                <p id={`${ids.text}-count`} className="text-sm text-muted-foreground">
                    {remaining} caractère{remaining > 1 ? 's' : ''} restant{remaining > 1 ? 's' : ''}
                </p>
            </div>

            <div className="space-y-2">
                <label htmlFor={ids.date} className="text-sm font-medium text-foreground">
                    Jusqu’au <span className="font-normal text-muted-foreground">(facultatif)</span>
                </label>
                <DatePickerField id={ids.date} value={endsOn} onChange={setEndsOn} clearable placeholder="Sans date de fin" />
                <p className="text-sm text-muted-foreground">Le lendemain, l’annonce passe dans « Passées » pour tout le monde.</p>
            </div>

            <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-foreground">
                    Liée à <span className="font-normal text-muted-foreground">(facultatif)</span>
                </legend>
                {links.length > 0 && (
                    <ul className="space-y-1">
                        {links.map((link) => (
                            <li key={`${link.kind}:${link.id}`} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-1.5 text-sm">
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                    <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{link.label}</span>
                                </span>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setLinks((current) => current.filter((l) => l !== link))}
                                    aria-label={`Retirer le lien : ${link.label}`}
                                    className="h-8 gap-1 px-2"
                                >
                                    <X className="h-4 w-4" aria-hidden="true" />
                                    Retirer
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
                {full ? (
                    <p className="text-sm text-muted-foreground">Une annonce est liée à {ANNOUNCEMENT_MAX_LINKS} fiches, demandes, attributions ou factures au plus.</p>
                ) : (
                    <div className="space-y-2">
                        <label htmlFor={ids.link} className="block text-sm text-muted-foreground">Type</label>
                        <Select value={linkKind} onValueChange={(v) => { setLinkKind(v as AnnouncementLinkKind); setError(null); }}>
                            <SelectTrigger id={ids.link} className="bg-card">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(ANNOUNCEMENT_LINK_LABELS) as AnnouncementLinkKind[]).map((kind) => (
                                    <SelectItem key={kind} value={kind}>{ANNOUNCEMENT_LINK_LABELS[kind]}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {linkKind === 'user' ? (
                            <UserSearchCombobox
                                key={links.length}
                                value={null}
                                onSelect={(user: UserSearchResult) => {
                                    const label = [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || `Fiche #${user.id}`;
                                    addLink({ kind: 'user', id: user.id, label });
                                }}
                                placeholder="Rechercher une personne…"
                            />
                        ) : (
                            <div className="flex items-end gap-2">
                                <div className="flex-1 space-y-1">
                                    <label htmlFor={ids.number} className="text-sm text-muted-foreground">{NUMBER_LABEL[linkKind]}</label>
                                    <Input
                                        id={ids.number}
                                        inputMode="numeric"
                                        value={number}
                                        onChange={(e) => { setNumber(e.target.value); setError(null); }}
                                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNumber(); } }}
                                        placeholder="Par exemple 812"
                                        className="bg-card"
                                    />
                                </div>
                                <Button type="button" variant="outline" onClick={addNumber} disabled={!number.trim()} className="gap-1.5">
                                    <Plus className="h-4 w-4" aria-hidden="true" />
                                    Ajouter
                                </Button>
                            </div>
                        )}
                    </div>
                )}
                <p className="text-sm text-muted-foreground">Chaque élément ajouté devient un lien sur l’annonce.</p>
            </fieldset>

            {error && (
                <div role="alert" className="rounded-md border border-red-500 bg-red-100 px-4 py-3 text-sm text-red-900 dark:bg-red-900/30 dark:text-red-200">
                    <ApiErrorMessage error={error} action={item ? `Modifier l’annonce #${item.id}` : 'Ajouter une annonce'} />
                </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
                    Annuler
                </Button>
                <Button type="submit" disabled={saving || !content.trim()}>
                    {saving ? 'Enregistrement…' : item ? 'Enregistrer' : 'Publier'}
                </Button>
            </div>
        </form>
    );
}
