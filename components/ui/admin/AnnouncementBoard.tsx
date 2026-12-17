'use client';

import React, { useCallback, useId, useState } from 'react';
import { Check, EyeOff, Link2, Megaphone, Pencil, Plus, RotateCcw, SmilePlus, Undo2, X } from 'lucide-react';
import { IntentLink } from '@/components/admin/IntentLink';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { apiErrorToast, ApiErrorMessage } from '@/admin/ApiErrorMessage';
import { DatePickerField, fromDayString, toDayString } from '@/admin/DatePickerField';
import { UserSearchCombobox, type UserSearchResult } from '@/admin/UserSearchCombobox';
import { readUserError, toUserFacingError, UserFacingError } from '@/lib/user-error';
import { parisDate } from '@/lib/paris-day';
import { cn } from '@/lib/utils';
import { useDirtyTracking, useDiscardGuard } from '@/hooks/useDiscardGuard';
import {
    ANNOUNCEMENT_LINK_LABELS,
    ANNOUNCEMENT_MAX_LENGTH,
    ANNOUNCEMENT_MAX_LINKS,
    ANNOUNCEMENT_REACTIONS,
    type AnnouncementInput,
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
 * Le rose reste la couleur de la section (section-icons.ts), mais sur un bord
 * seulement : la feuille rose pleine est désormais la note d'un dossier
 * (FilePostIts), et une annonce ne doit pas se lire comme elle.
 */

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
    onTotalChange,
}: {
    initialItems: AnnouncementItem[];
    initialTotal: number;
    mode: Mode;
    /** Page des passées — la page change par l'URL, qui remonte le composant. */
    page?: number;
    limit?: number;
    /** Le niveau des titres (cachés) des cartes, sous celui de la section. */
    headingLevel?: 'h2' | 'h3';
    /** Le nombre après chaque rechargement — le titre replié du tableau de bord l'affiche. */
    onTotalChange?: (total: number) => void;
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
        onTotalChange?.(data.total);
    }, [mode, page, limit, onTotalChange]);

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
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
}: {
    item: AnnouncementItem;
    busy: boolean;
    headingLevel: 'h2' | 'h3';
    onSeen: (on: boolean) => void;
    onWithdrawn: (withdrawn: boolean) => void;
    onEdit: () => void;
    onReact: (kind: AnnouncementReactionKind, on: boolean) => Promise<void>;
}) {
    const headingId = useId();
    const name = excerpt(item.content);
    const written = `${item.author?.name ?? 'Auteur inconnu'} · ${parisDate(new Date(item.createdAt), PERSON_DAY)}`;

    return (
        <article
            aria-labelledby={headingId}
            className={cn(
                'flex h-full flex-col gap-3 rounded-lg border bg-card p-4 text-foreground',
                item.past ? 'border-border' : 'border-pink-600 dark:border-pink-500',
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
                <div className="flex flex-wrap gap-2">
                    {!item.past && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onSeen(!item.seenByMe)}
                            disabled={busy}
                            aria-label={`${item.seenByMe ? 'Remettre en cours' : 'Vu'} : ${name}`}
                            className="gap-1.5 bg-card"
                        >
                            {item.seenByMe ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                            {item.seenByMe ? 'Remettre en cours' : 'Vu'}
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
            </div>
        </article>
    );
}

/**
 * Les réactions données, une pastille par émoji avec son nombre. La pastille
 * est un bouton : la vôtre (bordée de rose) se retire, les autres s'ajoutent.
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
                                    ? 'border-pink-600 bg-card font-semibold dark:border-pink-500'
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
                                    given ? 'border-pink-600 dark:border-pink-500' : 'border-transparent',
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
                    <Megaphone className="h-5 w-5 text-pink-700 dark:text-pink-400" aria-hidden="true" />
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
