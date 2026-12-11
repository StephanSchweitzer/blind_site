'use client';

import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { cancelNavigation } from '@/components/NavigationFeedback';
import {
    ArrowDownNarrowWide,
    ArrowDownWideNarrow,
    ArrowRight,
    BookOpen,
    CalendarCheck,
    CalendarClock,
    CalendarOff,
    CalendarRange,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    CirclePause,
    Languages,
    Loader2,
    MessageSquareText,
    Moon,
    RefreshCw,
    Search,
    UserCheck,
    X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { toast } from '@/hooks/use-toast';
import {
    getUserActivityStatusColor,
    getUserActivityStatusLabel,
} from '@/lib/user-activity-enums';
import { getLanguageLabel, getMemberTypeColor, getMemberTypeLabel, LANGUAGE_VALUES } from '@/lib/user-enums';
import {
    DORMANT_READER_DAYS,
    alertCount,
    buildAlerts,
    absences as buildAbsences,
    daysBetween,
    describeDelay,
    formatDayKey,
    formatDayKeyShort,
    freeReaders,
    isLecteur,
    isTakingAttributions,
    loadedReaders,
    overlapsPeriod,
    type Absence,
    type AvailabilityAlerts,
} from '@/lib/users/availability';
import { UserSearchCombobox, type UserSearchResult } from '@/admin/UserSearchCombobox';
import type { AvailabilityPerson, AvailabilityResponse } from '@/types';
import AvailabilityTimeline, {
    PERIOD_PRESETS,
    resolvePeriod,
    type PeriodPreset,
} from './availability-timeline';
import PersonAvailabilityPanel from './person-availability-panel';
import { AideLink } from '@/components/ui/admin/AideLink';
import { pageInfo, pageSkip, parsePageParam, parsePageSizeParam } from '@/lib/pagination';
import { AdminPaginatedList } from '@/admin/AdminPagination';

/**
 * /admin/disponibilites — one screen answering "qui est là, qui ne l'est pas,
 * et à qui puis-je confier la prochaine attribution ?".
 *
 * Everything is derived from the flat `people` list handed down by the server
 * through the pure helpers in lib/users/availability.ts, so the filters are
 * instant and no view can drift from another.
 */

const TYPE_FILTERS = [
    { value: 'all', label: 'Tous' },
    { value: 'lecteur', label: 'Lecteurs' },
    { value: 'autre', label: 'Autres' },
] as const;

type TypeFilter = typeof TYPE_FILTERS[number]['value'];

/**
 * UNE table de lecteurs, deux sens de lecture.
 *
 * Il y avait trois onglets — « Sans attribution en cours », « Charge des
 * lecteurs », « Tous les lecteurs » — qui découpaient l'effectif au lieu de le
 * trier. Un lecteur avec 1 livre sur 3 reste parfaitement preneur, et il était
 * pourtant invisible depuis l'onglet censé répondre à « à qui je confie
 * celui-ci ? » ; le troisième onglet n'existait que pour rattraper le fait que
 * les deux premiers cachaient chacun la moitié des gens.
 *
 * La charge est une quantité, pas une catégorie : elle se trie. Le filtre
 * « attribuables » et le filtre « dormants » restent des filtres, sur un axe
 * séparé — ce que les onglets confondaient.
 */
const READER_SORTS = [
    {
        value: 'freest',
        label: 'Les plus disponibles d’abord',
        hint: "Du moins chargé au plus chargé ; à charge égale, le plus anciennement sollicité d'abord.",
    },
    { value: 'busiest', label: 'Les plus chargés d’abord', hint: 'Du plus chargé au moins chargé.' },
] as const;

type ReaderSort = typeof READER_SORTS[number]['value'];

/** Une ligne de la table des lecteurs, tout ce qui s'y lit déjà calculé. */
interface ReaderRow {
    person: AvailabilityPerson;
    /** Plafond d'attributions simultanées de la fiche (3 par défaut). */
    max: number;
    /** À son plafond, ou au-delà. */
    saturated: boolean;
    /** Jours depuis la dernière attribution ; null s'il n'en a jamais eu. */
    idleDays: number | null;
    dormant: boolean;
    /** Actif, preneur, et encore de la place : on peut lui confier un livre. */
    assignable: boolean;
}

/**
 * « Points à surveiller » ouvert ou replié — un confort de lecture propre à ce
 * navigateur, d'où localStorage. Replié par défaut : ce sont des suggestions,
 * qu'on consulte quand on en a envie, pas une liste à traiter à chaque visite.
 *
 * Lu par useSyncExternalStore (le rendu serveur voit « replié », sans écart
 * d'hydratation ni setState dans un effet). La valeur est aussi gardée en
 * mémoire : un navigateur qui refuse le stockage (navigation privée…) peut
 * quand même ouvrir la section, il ne s'en souviendra simplement pas.
 */
const ALERTS_OPEN_KEY = 'disponibilites:points-a-surveiller';
let alertsOpenMemo: boolean | null = null;
const alertsOpenListeners = new Set<() => void>();

function subscribeAlertsOpen(listener: () => void) {
    const onStorage = (event: StorageEvent) => {
        if (event.key !== ALERTS_OPEN_KEY) return;
        alertsOpenMemo = null;
        listener();
    };
    alertsOpenListeners.add(listener);
    window.addEventListener('storage', onStorage);
    return () => {
        alertsOpenListeners.delete(listener);
        window.removeEventListener('storage', onStorage);
    };
}

function readAlertsOpen(): boolean {
    if (alertsOpenMemo === null) {
        try {
            alertsOpenMemo = window.localStorage.getItem(ALERTS_OPEN_KEY) === '1';
        } catch {
            alertsOpenMemo = false;
        }
    }
    return alertsOpenMemo;
}

function writeAlertsOpen(open: boolean) {
    alertsOpenMemo = open;
    try {
        window.localStorage.setItem(ALERTS_OPEN_KEY, open ? '1' : '0');
    } catch {
        // Stockage refusé : la mémoire suffit pour cette visite.
    }
    alertsOpenListeners.forEach((listener) => listener());
}

/**
 * Lignes par page de la table des lecteurs. Plus courtes que les 25 des autres
 * listes : ici la table vient après le calendrier, sur une page déjà longue,
 * et on y cherche quelqu'un à qui confier un livre — les premiers suffisent.
 */
const READER_PAGE_SIZES = [12, 25, 50] as const;

/**
 * Départage deux lecteurs à charge égale : le plus anciennement sollicité
 * d'abord, « jamais attribué » tout en haut. C'est la règle d'équité que
 * portait l'ancien onglet « sans attribution en cours » — les bénévoles qu'on
 * oublie sont précisément ceux qui n'ont rien eu depuis le plus longtemps.
 */
function compareIdle(a: ReaderRow, b: ReaderRow): number {
    if (a.idleDays === null && b.idleDays === null) return 0;
    if (a.idleDays === null) return -1;
    if (b.idleDays === null) return 1;
    return b.idleDays - a.idleDays;
}

/**
 * Découpe une liste en pages, en mémoire : la liste des lecteurs arrive entière
 * du serveur, et ses filtres vivent dans l'état de la page, pas dans l'URL.
 *
 * `resetKey` rassemble les filtres qui changent le contenu de la liste : quand
 * il bouge, on revient page 1 — ajusté pendant le rendu, sans effet (cf.
 * react-hooks/set-state-in-effect). La page et la taille se lisent dans l'URL
 * au chargement, pour qu'un lien de la barre de pages ouvert dans un autre
 * onglet tombe au même endroit ; un clic simple change l'état, puis la page
 * affichée est réécrite dans l'URL (`history.replaceState`, sans requête), pour
 * qu'un rechargement ne ramène pas à la page 1.
 *
 * Aucune page ne se charge au clic : `navigate` arrête donc la barre de
 * chargement (components/NavigationFeedback.tsx), partie au clic sur le lien.
 * Elle attend un changement d'URL que Next ne lui signale pas — il ignore un
 * `replaceState` qui garde son propre état d'historique — et restait affichée
 * jusqu'à son garde-fou de dix secondes, relancé à chaque clic.
 */
function usePagedRows<T>(rows: T[], resetKey: string, sizes: readonly number[]) {
    const searchParams = useSearchParams();
    const [page, setPage] = useState(() => parsePageParam(searchParams.get('page')));
    const [pageSize, setPageSize] = useState(() => parsePageSizeParam(searchParams.get('perPage'), sizes));
    const [syncedKey, setSyncedKey] = useState(resetKey);

    if (resetKey !== syncedKey) {
        setSyncedKey(resetKey);
        setPage(1);
    }

    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    const info = pageInfo(Math.min(page, totalPages), pageSize, rows.length);
    const offset = pageSkip(info.page, pageSize);

    // La page réellement affichée — ramenée à 1 par un filtre, bornée au
    // nombre de pages —, les autres paramètres (?person=…) gardés tels quels.
    const defaultSize = sizes[0];
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (info.page > 1) params.set('page', String(info.page));
        else params.delete('page');
        if (pageSize !== defaultSize) params.set('perPage', String(pageSize));
        else params.delete('perPage');
        const qs = params.toString();
        if (`?${qs}` === window.location.search || (!qs && !window.location.search)) return;
        window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname);
    }, [info.page, pageSize, defaultSize]);

    const navigate = (href: string) => {
        cancelNavigation();
        const params = new URL(href, window.location.origin).searchParams;
        setPageSize(parsePageSizeParam(params.get('perPage'), sizes));
        setPage(parsePageParam(params.get('page')));
    };

    return { visible: rows.slice(offset, offset + pageSize), info, navigate };
}

function matchesType(person: AvailabilityPerson, filter: TypeFilter): boolean {
    // The calendar is a staffing tool: lecteurs whose capacity it tracks, and
    // everyone else (permanents, techniciens, donateurs…) whose own absence can
    // still stall something. Auditeurs place demandes themselves — nobody plans
    // around their indisponibilité here — so they never appear, regardless of
    // filter. 'ecouteur' is the retired spelling of auditeur — same people.
    if (person.memberType === 'auditeur' || person.memberType === 'ecouteur') return false;
    if (filter === 'all') return true;
    if (filter === 'lecteur') return person.memberType === 'lecteur';
    return person.memberType !== 'lecteur';
}

/**
 * A name on this page opens the availability panel, it does NOT navigate to the
 * dossier. Sending a permanent away to act on what the screen just told them
 * lost the whole planning context; the panel keeps them here (the dossier is
 * one click away from inside it).
 */
function PersonButton({
    person,
    onOpen,
}: {
    person: AvailabilityPerson;
    onOpen: (id: number) => void;
}) {
    return (
        <button
            type="button"
            onClick={() => onOpen(person.id)}
            className="text-left font-medium text-foreground hover:underline"
            title="Voir et modifier sa disponibilité"
        >
            {person.name}
        </button>
    );
}

function TypeBadge({ person }: { person: AvailabilityPerson }) {
    return (
        <span
            className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${getMemberTypeColor(person.memberType)}`}
        >
            {getMemberTypeLabel(person.memberType)}
        </span>
    );
}

/**
 * A counter that is also a shortcut: it scrolls to the section that lists
 * the people it counts. Drawn as a button with an arrow and a hover state —
 * a tile that only looks like a card is a tile nobody thinks of clicking.
 */
function StatTile({
    icon,
    value,
    label,
    hint,
    action,
    onClick,
    tone = 'neutral',
}: {
    icon: React.ReactNode;
    value: number;
    label: string;
    hint?: string;
    /** Où mène le clic, dit en clair : « Voir le calendrier ». */
    action: string;
    onClick: () => void;
    tone?: 'neutral' | 'good' | 'warn' | 'bad';
}) {
    const toneClass = {
        neutral: 'text-foreground',
        good: 'text-green-600 dark:text-green-400',
        warn: 'text-amber-600 dark:text-amber-400',
        bad: 'text-red-600 dark:text-red-400',
    }[tone];

    return (
        <button
            type="button"
            onClick={onClick}
            className="group flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-4 text-left text-card-foreground shadow-sm transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
            <span className={`mt-0.5 ${toneClass}`}>{icon}</span>
            <span className="min-w-0 flex-1">
                <span className={`block text-2xl font-semibold leading-none ${toneClass}`}>{value}</span>
                <span className="block text-sm text-foreground mt-1">{label}</span>
                {hint && <span className="block text-sm text-muted-foreground mt-0.5">{hint}</span>}
                <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground group-hover:text-foreground">
                    {action}
                    <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                </span>
            </span>
        </button>
    );
}

/**
 * Rappel du filtre de page. Le champ de recherche vit dans l'en-tête de la page :
 * une fois descendu jusqu'aux tableaux il n'est plus à l'écran, et sans ce rappel
 * les compteurs réduits n'auraient aucune explication visible.
 */
function SearchChip({ search, onClear }: { search: string; onClear: () => void }) {
    if (!search.trim()) return null;

    return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            Filtré : «&nbsp;{search}&nbsp;»
            <button
                type="button"
                onClick={onClear}
                aria-label="Effacer le filtre par nom"
                className="hover:text-foreground"
            >
                <X size={11} />
            </button>
        </span>
    );
}

/** Same reminder as SearchChip, for the language filter. */
function LanguageFilterChip({ languages, onClear }: { languages: string[]; onClear: () => void }) {
    if (languages.length === 0) return null;

    return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            Langue : {languages.map((lang) => getLanguageLabel(lang)).join(', ')}
            <button
                type="button"
                onClick={onClear}
                aria-label="Effacer le filtre par langue"
                className="hover:text-foreground"
            >
                <X size={11} />
            </button>
        </span>
    );
}

/**
 * Noms affichés d'office dans un groupe, le bloc « + N autres » faisant le
 * sixième : environ deux rangées sur un écran de bureau.
 *
 * Ces groupes sont des repères, pas une liste de tâches. Une ligne par
 * personne, puis même douze blocs par groupe, transformaient la section en
 * mur de noms — et les bénévoles qui ouvrent cette page y lisaient « tout va
 * mal » là où il n'y a, le plus souvent, que des absences ordinaires. Le
 * reste se déplie à la demande, et le calendrier juste dessous donne le détail.
 */
const ALERT_GROUP_PREVIEW = 5;

interface AlertRow {
    key: number;
    person: AvailabilityPerson;
    /** Le repère lu d'un coup d'œil dans le bloc : « 18 oct. », « 2 en cours »… */
    meta?: string;
    /**
     * Une note libre sur la fiche : signalée par une icône, lue en infobulle.
     * Tronquée dans le bloc, elle en faisait des largeurs toutes différentes.
     */
    hasNote?: boolean;
    /**
     * Le commentaire laissé avec l'indisponibilité, pour un groupe en
     * `withReason` ; absent = « Sans commentaire ».
     */
    reason?: string;
    /** La phrase complète, en infobulle et pour les lecteurs d'écran. */
    detail: string;
}

/**
 * One group of « Points à surveiller »: a neutral card, an icon in the same
 * colour as the matching calendar tab, a block per person. No warning
 * triangle and no tinted background — an indisponibilité is ordinary, and six
 * amber boxes read as six incidents. Renders nothing when empty.
 */
function AlertGroup({
    title,
    description,
    icon,
    rows,
    onOpen,
    withReason = false,
}: {
    title: string;
    /** Seulement quand le titre ne suffit pas à dire qui est listé. */
    description?: string;
    /** Icône déjà colorée, cf. les couleurs du calendrier. */
    icon: React.ReactNode;
    rows: AlertRow[];
    onOpen: (id: number) => void;
    /**
     * Une ligne par personne, le motif lisible dessous. Pour « Absents avec un
     * livre en cours » seulement : c'est le groupe où il décide (relancer pour
     * le livre, ou attendre). Pleine largeur plutôt qu'en pastilles, parce
     * qu'un texte dans une pastille les rendait toutes de largeurs différentes
     * — la raison pour laquelle « En pause » garde son icône et son infobulle.
     */
    withReason?: boolean;
}) {
    const [expanded, setExpanded] = useState(false);

    if (rows.length === 0) return null;

    const hidden = rows.length - ALERT_GROUP_PREVIEW;
    const visible = expanded || hidden <= 0 ? rows : rows.slice(0, ALERT_GROUP_PREVIEW);
    const blockClass =
        'flex max-w-full items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-left text-sm transition-colors hover:bg-muted';
    // Same block, stacked: the name line above, the reason below.
    const reasonBlockClass =
        'flex w-full flex-col gap-0.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-left text-sm transition-colors hover:bg-muted';

    return (
        <section className="rounded-lg border border-border bg-card p-4" aria-label={title}>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <span className="shrink-0" aria-hidden>
                    {icon}
                </span>
                <span className="min-w-0">{title}</span>
                <span className="text-sm font-normal text-muted-foreground tabular-nums">
                    {rows.length}
                </span>
            </h3>
            {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
            <ul className={withReason ? 'mt-3 flex flex-col gap-1.5' : 'mt-3 flex flex-wrap gap-1.5'}>
                {visible.map((row) => {
                    const firstLine = (
                        <>
                            <span className="truncate font-medium text-foreground">{row.person.name}</span>
                            {/* Le type ne se lit que quand il fait exception :
                                presque tout le monde ici est lecteur. */}
                            {!isLecteur(row.person) && <TypeBadge person={row.person} />}
                            {row.meta && (
                                <span className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">
                                    {row.meta}
                                </span>
                            )}
                            {row.hasNote && (
                                <MessageSquareText size={13} className="shrink-0 text-muted-foreground" aria-hidden />
                            )}
                        </>
                    );
                    return (
                        <li key={row.key} className="min-w-0 max-w-full">
                            {/* Ouvre le panneau de disponibilité, comme PersonButton. */}
                            <button
                                type="button"
                                onClick={() => onOpen(row.person.id)}
                                title={`${row.person.name} — ${row.detail}`}
                                aria-label={`${row.person.name}, ${getMemberTypeLabel(row.person.memberType)} : ${row.detail}`}
                                className={withReason ? reasonBlockClass : blockClass}
                            >
                                {withReason ? (
                                    <>
                                        <span className="flex min-w-0 items-center gap-1.5">{firstLine}</span>
                                        {/* Une ligne, coupée : le texte entier
                                            est dans le panneau, sous les dates. */}
                                        <span className="truncate text-sm text-muted-foreground">
                                            {row.reason ? `« ${row.reason} »` : 'Sans commentaire'}
                                        </span>
                                    </>
                                ) : (
                                    firstLine
                                )}
                            </button>
                        </li>
                    );
                })}
                {hidden > 0 && (
                    <li>
                        <button
                            type="button"
                            onClick={() => setExpanded(!expanded)}
                            aria-expanded={expanded}
                            className="flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                            {expanded ? (
                                <>
                                    <ChevronUp size={13} /> Réduire
                                </>
                            ) : (
                                <>+ {hidden} autre{hidden > 1 ? 's' : ''}</>
                            )}
                        </button>
                    </li>
                )}
            </ul>
        </section>
    );
}

export default function AvailabilityDashboard({ data }: { data: AvailabilityResponse }) {
    const router = useRouter();
    const [isRefreshing, startRefresh] = useTransition();
    const [period, setPeriod] = useState<PeriodPreset>('3m');
    const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
    const [search, setSearch] = useState('');
    const [languageFilter, setLanguageFilter] = useState<string[]>([]);
    const [languagePopoverOpen, setLanguagePopoverOpen] = useState(false);
    const [onlyDormant, setOnlyDormant] = useState(false);
    const [onlyAssignable, setOnlyAssignable] = useState(true);
    const [readerSort, setReaderSort] = useState<ReaderSort>('freest');
    const searchParams = useSearchParams();
    // Who the availability panel is open on. Null = closed. A lecteur's fiche
    // links here as ?person=<id> — the only place their availability and
    // attribution cap are edited — so that panel opens straight away. Read once,
    // in the initialiser: an effect would render the page closed first.
    const [openPersonId, setOpenPersonId] = useState<number | null>(() => {
        const id = Number(searchParams.get('person'));
        return Number.isInteger(id) && id > 0 ? id : null;
    });

    /** Closing drops ?person=, so a reload doesn't reopen the panel. */
    const closePerson = () => {
        setOpenPersonId(null);
        if (searchParams.has('person')) {
            const params = new URLSearchParams(searchParams.toString());
            params.delete('person');
            const qs = params.toString();
            window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname);
        }
    };
    // The last person saved from the panel, highlighted in the calendar.
    const [highlightPersonId, setHighlightPersonId] = useState<number | null>(null);

    /** Opening somebody drops the previous highlight — one at a time. */
    const openPerson = (id: number) => {
        setHighlightPersonId(null);
        setOpenPersonId(id);
    };

    const { people, today, warningDays, justClosed } = data;

    const alertsOpen = useSyncExternalStore(subscribeAlertsOpen, readAlertsOpen, () => false);
    const alertsRegionId = useId();

    // Where the counter tiles lead. Focus follows the scroll so a keyboard
    // user lands in the section too, not back at the top of the page.
    const calendarRef = useRef<HTMLDivElement>(null);
    const readersRef = useRef<HTMLDivElement>(null);
    const goTo = (ref: React.RefObject<HTMLDivElement | null>) => {
        ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        ref.current?.focus({ preventScroll: true });
    };

    const alerts = useMemo(
        () => buildAlerts(people, today, warningDays),
        [people, today, warningDays]
    );

    const { start, end } = useMemo(() => resolvePeriod(today, period), [today, period]);

    const nameMatches = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return (person: AvailabilityPerson) =>
            !needle || person.name.toLowerCase().includes(needle);
    }, [search]);

    // Empty selection = no restriction; otherwise the person must carry at
    // least one of the checked languages.
    const languageMatches = useMemo(() => {
        return (person: AvailabilityPerson) =>
            languageFilter.length === 0 ||
            person.languages.some((lang) => languageFilter.includes(lang));
    }, [languageFilter]);

    // Same name + language filters as the calendar and the lecteur table,
    // applied to the alert groups: typing a name or checking a language up
    // top should narrow "Points à surveiller" too, not just the rows further
    // down the page.
    const filteredAlerts: AvailabilityAlerts = useMemo(() => {
        const matches = (p: AvailabilityPerson) => nameMatches(p) && languageMatches(p);
        return {
            endingSoon: alerts.endingSoon.filter((a) => matches(a.person)),
            startingSoon: alerts.startingSoon.filter((a) => matches(a.person)),
            awayWithAttributions: alerts.awayWithAttributions.filter((a) => matches(a.person)),
            openEnded: alerts.openEnded.filter((a) => matches(a.person)),
            elapsed: alerts.elapsed.filter((a) => matches(a.person)),
            flaggedUnavailable: alerts.flaggedUnavailable.filter(matches),
        };
    }, [alerts, nameMatches, languageMatches]);

    const visibleAbsences: Absence[] = useMemo(
        () =>
            buildAbsences(people, today)
                .filter((a) => overlapsPeriod(a, start, end))
                .filter(
                    (a) =>
                        matchesType(a.person, typeFilter) &&
                        nameMatches(a.person) &&
                        languageMatches(a.person)
                ),
        [people, today, start, end, typeFilter, nameMatches, languageMatches]
    );

    /**
     * The person just saved when they DO carry an indisponibilité but the
     * calendar is not showing it. Undefined when there is nothing to explain —
     * a row that disappeared because the person went back to Actif is the
     * change, not a hidden one.
     */
    const hiddenHighlight = useMemo(() => {
        if (highlightPersonId === null) return undefined;
        if (visibleAbsences.some((a) => a.person.id === highlightPersonId)) return undefined;
        return buildAbsences(people, today).find((a) => a.person.id === highlightPersonId);
    }, [highlightPersonId, visibleAbsences, people, today]);

    /** Every lecteur matching the page filters, everything the table shows. */
    const readerRows: ReaderRow[] = useMemo(
        () =>
            people
                .filter(isLecteur)
                .filter((p) => nameMatches(p) && languageMatches(p))
                .map((person) => {
                    const max = person.maxConcurrentAssignments ?? 3;
                    const idleDays = person.lastAssignedAt
                        ? daysBetween(person.lastAssignedAt, today)
                        : null;
                    return {
                        person,
                        max,
                        saturated: person.activeAssignments >= max,
                        idleDays,
                        dormant: idleDays === null || idleDays >= DORMANT_READER_DAYS,
                        assignable:
                            isTakingAttributions(person) && person.activeAssignments < max,
                    };
                }),
        [people, today, nameMatches, languageMatches]
    );

    const readerRoster = people.filter(isLecteur);
    const readersTaking = readerRoster.filter(isTakingAttributions);
    const awayToday = people.filter((p) => p.effectiveStatus === 'UNAVAILABLE');
    const awayReaderCount = awayToday.filter(isLecteur).length;
    const saturated = loadedReaders(people).filter((r) => r.saturated);
    // Tiles read the whole roster, never the name filter: a counter that moves
    // while you type a name is a counter nobody can trust.
    const assignableRoster = readerRoster.filter(
        (p) => isTakingAttributions(p) && p.activeAssignments < (p.maxConcurrentAssignments ?? 3)
    );
    const freeRoster = freeReaders(people, today);

    const displayedReaders = useMemo(() => {
        const rows = readerRows.filter(
            (r) => (!onlyAssignable || r.assignable) && (!onlyDormant || r.dormant)
        );
        rows.sort((a, b) =>
            readerSort === 'freest'
                ? a.person.activeAssignments - b.person.activeAssignments ||
                  compareIdle(a, b) ||
                  a.person.name.localeCompare(b.person.name, 'fr')
                : b.person.activeAssignments - a.person.activeAssignments ||
                  a.person.name.localeCompare(b.person.name, 'fr')
        );
        return rows;
    }, [readerRows, onlyAssignable, onlyDormant, readerSort]);

    const totalAlerts = alertCount(filteredAlerts);
    const totalAlertsUnfiltered = alertCount(alerts);

    const readerPage = usePagedRows(
        displayedReaders,
        `${search}|${onlyAssignable}|${onlyDormant}|${readerSort}|${languageFilter.join(',')}`,
        READER_PAGE_SIZES
    );

    return (
        <div className="space-y-8">
            {/* ── header ─────────────────────────────────────────────────── */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl font-semibold leading-none tracking-tight text-foreground">Disponibilités</h1>
                        <AideLink section="disponibilites" />
                    </div>
                    <p className="text-sm text-muted-foreground">
                        Situation au {formatDayKey(today)}.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {/* Ouvrir n'importe qui, pas seulement les personnes listées.
                        Le tableau ne porte que les lecteurs et les personnes déjà
                        indisponibles : déclarer l'absence d'un permanent ou d'un
                        auditeur actif demande de pouvoir aller le chercher.
                        C'est une action, pas une recherche : elle vivait dans la
                        barre de recherche, à côté du filtre par nom, et l'on ne
                        savait plus lequel des deux champs taper. */}
                    {/* Un bouton, plus un champ : large de 16 rem et loupe à droite,
                        il passait pour un second champ de nom à côté du filtre de la
                        page. Il ouvre le même sélecteur, pour quelqu'un qui n'est pas
                        listé (un permanent, un auditeur encore actif). */}
                    <UserSearchCombobox<UserSearchResult>
                        value={null}
                        onSelect={(user) => openPerson(user.id)}
                        placeholder="Gérer un autre membre…"
                        searchPlaceholder="Nom, email, ou numéro de personne…"
                        triggerClassName="h-9 w-auto shrink-0 bg-card [&>span]:text-foreground"
                    />
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-9"
                        onClick={() => startRefresh(() => router.refresh())}
                        disabled={isRefreshing}
                    >
                        {isRefreshing ? (
                            <Loader2 size={15} className="mr-2 animate-spin" />
                        ) : (
                            <RefreshCw size={15} className="mr-2" />
                        )}
                        Actualiser
                    </Button>
                </div>
            </div>

            {/* ── search bar ─────────────────────────────────────────────────
                Sticky and visually distinct so it reads as "the search" the
                moment the page opens, and stays reachable while scrolled down
                into the calendar or the lecteur tables. One field only: the
                « Gérer la disponibilité de… » picker sat here too, and two name
                fields side by side left people guessing which one filtered the
                page — it is an action, so it moved up next to « Actualiser ». */}
            <div className="sticky top-[65px] z-30 rounded-lg border border-border bg-card p-3 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-foreground pl-1 shrink-0">
                        <Search size={16} />
                        Rechercher
                    </div>
                    {/* Filtre de page : il s'applique au calendrier ET aux deux
                        listes de lecteurs, d'où sa place ici plutôt que dans une carte. */}
                    <div className="relative flex-1 min-w-[220px]">
                        <Search
                            size={14}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                        />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Filtrer toute la page par nom…"
                            aria-label="Filtrer toute la page par nom"
                            className="h-9 w-full pl-8 pr-8 bg-field border-border text-foreground"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch('')}
                                aria-label="Effacer le filtre"
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                    {/* Même portée que le filtre par nom : calendrier + les deux
                        listes de lecteurs. Seuls les lecteurs ont des langues
                        enregistrées, donc le combiner avec Auditeurs/Autres ne
                        renverra rien — attendu, pas un bug. */}
                    <Popover open={languagePopoverOpen} onOpenChange={setLanguagePopoverOpen}>
                        <PopoverTrigger asChild>
                            <Button variant="outline" size="sm" className="h-9 gap-2 shrink-0">
                                <Languages size={14} />
                                {languageFilter.length > 0
                                    ? `${languageFilter.length} langue${languageFilter.length > 1 ? 's' : ''}`
                                    : 'Langue'}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-56 p-2 bg-card border-border">
                            <div className="space-y-0.5 max-h-72 overflow-y-auto">
                                {LANGUAGE_VALUES.map((lang) => (
                                    <label
                                        key={lang}
                                        className="flex items-center gap-2 rounded px-1.5 py-1 text-sm text-foreground hover:bg-muted cursor-pointer"
                                    >
                                        <Checkbox
                                            checked={languageFilter.includes(lang)}
                                            onCheckedChange={(checked) =>
                                                setLanguageFilter(
                                                    checked
                                                        ? [...languageFilter, lang]
                                                        : languageFilter.filter((l) => l !== lang)
                                                )
                                            }
                                            className="border-border data-[state=checked]:bg-primary"
                                        />
                                        {getLanguageLabel(lang)}
                                    </label>
                                ))}
                            </div>
                            {languageFilter.length > 0 && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="mt-1 h-7 w-full text-sm text-muted-foreground"
                                    onClick={() => setLanguageFilter([])}
                                >
                                    Effacer
                                </Button>
                            )}
                        </PopoverContent>
                    </Popover>
                </div>
            </div>

            {justClosed > 0 && (
                <div className="rounded-lg border border-green-300 dark:border-green-900/60 bg-green-50 dark:bg-green-950/20 p-3 text-sm text-foreground flex items-start gap-2">
                    <CheckCircle2 size={16} className="mt-0.5 text-green-600 dark:text-green-400" />
                    <span>
                        {justClosed === 1
                            ? "1 indisponibilité arrivée à terme vient d'être clôturée : la personne est de nouveau active."
                            : `${justClosed} indisponibilités arrivées à terme viennent d'être clôturées : ces personnes sont de nouveau actives.`}{' '}
                        Le retour au statut « Actif » est enregistré dans leur historique.
                    </span>
                </div>
            )}

            {/* ── summary ────────────────────────────────────────────────── */}
            {/* Pas de tuile « Points à surveiller » : la section juste dessous
                compte déjà chacun de ses groupes, et un gros total y ajoutait
                surtout de l'inquiétude. Chaque tuile mène à la section qui
                liste les personnes qu'elle compte, réglée pour les montrer. */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* « Attribuables », pas « libres » : un lecteur qui a 1 livre
                    sur 3 peut en prendre un autre, et c'est bien à cette
                    question-là qu'on répond en ouvrant cette page. */}
                <StatTile
                    icon={<UserCheck size={20} />}
                    value={assignableRoster.length}
                    label="Lecteurs attribuables"
                    hint={`dont ${freeRoster.length} sans aucun livre en cours`}
                    tone="good"
                    action="Voir les lecteurs"
                    onClick={() => {
                        setOnlyAssignable(true);
                        setOnlyDormant(false);
                        setReaderSort('freest');
                        goTo(readersRef);
                    }}
                />
                <StatTile
                    icon={<CalendarOff size={20} />}
                    value={awayToday.length}
                    label="Indisponibles aujourd'hui"
                    // Seulement quand d'autres que des lecteurs sont absents : sinon
                    // la ligne répétait le chiffre juste au-dessus (« 34 / 34 lecteur(s) »).
                    hint={awayReaderCount < awayToday.length
                        ? `dont ${awayReaderCount} lecteur${awayReaderCount > 1 ? 's' : ''}`
                        : undefined}
                    tone={awayToday.length > 0 ? 'warn' : 'neutral'}
                    action="Voir le calendrier"
                    onClick={() => {
                        setTypeFilter('all');
                        goTo(calendarRef);
                    }}
                />
                <StatTile
                    icon={<BookOpen size={20} />}
                    value={saturated.length}
                    label="Lecteurs au maximum"
                    hint="ont atteint leur nombre d'attributions simultanées"
                    tone={saturated.length > 0 ? 'warn' : 'neutral'}
                    action="Voir les plus chargés"
                    onClick={() => {
                        // Ils ne sont pas attribuables : le filtre par défaut
                        // les cacherait précisément.
                        setOnlyAssignable(false);
                        setOnlyDormant(false);
                        setReaderSort('busiest');
                        goTo(readersRef);
                    }}
                />
            </div>

            {/* ── alerts ─────────────────────────────────────────────────── */}
            {/* Une section repliable, fermée par défaut : ce sont des
                suggestions. L'en-tête est un bouton de divulgation (aria-
                expanded) dans le h2, le motif que les lecteurs d'écran
                annoncent comme tel. */}
            <section className="rounded-lg border border-border bg-card">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
                    <h2 className="min-w-0 flex-1 text-base font-semibold text-foreground">
                        <button
                            type="button"
                            onClick={() => writeAlertsOpen(!alertsOpen)}
                            aria-expanded={alertsOpen}
                            aria-controls={alertsRegionId}
                            className="group flex w-full cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <CalendarClock size={18} className="shrink-0 text-muted-foreground" />
                            <span>Points à surveiller</span>
                            <span className="hidden text-sm font-normal text-muted-foreground sm:inline">
                                les {warningDays} prochains jours
                            </span>
                            <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-sm font-medium text-muted-foreground transition-colors group-hover:bg-muted group-hover:text-foreground">
                                {alertsOpen ? 'Masquer' : 'Afficher'}
                                {alertsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </span>
                        </button>
                    </h2>
                    <SearchChip search={search} onClear={() => setSearch('')} />
                    <LanguageFilterChip languages={languageFilter} onClear={() => setLanguageFilter([])} />
                </div>
                <div
                    id={alertsRegionId}
                    hidden={!alertsOpen}
                    className="space-y-3 border-t border-border p-4"
                >
                    {totalAlerts === 0 ? (
                        <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground flex items-center gap-2">
                            <CheckCircle2 size={16} className="text-green-600 dark:text-green-400" />
                            {(search.trim() || languageFilter.length > 0) && totalAlertsUnfiltered > 0
                                ? `Aucun point à surveiller pour ce filtre : ${totalAlertsUnfiltered} au total hors filtre par nom/langue.`
                                : <>Rien à signaler : aucune indisponibilité n&apos;arrive à échéance dans les{' '}
                                    {warningDays} prochains jours.</>}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4">
                            <AlertGroup
                                title="Retours prochains"
                                icon={<CalendarCheck size={15} className="text-green-600 dark:text-green-400" />}
                                onOpen={openPerson}
                                rows={filteredAlerts.endingSoon.map((a) => ({
                                    key: a.person.id,
                                    person: a.person,
                                    meta: formatDayKeyShort(a.until!),
                                    detail: `de retour le ${formatDayKey(a.until!)} (${describeDelay(a.daysAway ?? 0)})`,
                                }))}
                            />
                            <AlertGroup
                                title="Absences à venir"
                                icon={<CalendarClock size={15} className="text-amber-500" />}
                                onOpen={openPerson}
                                rows={filteredAlerts.startingSoon.map((a) => ({
                                    key: a.person.id,
                                    person: a.person,
                                    meta: formatDayKeyShort(a.from!),
                                    detail: `indisponible à partir du ${formatDayKey(a.from!)} (${describeDelay(a.daysAway ?? 0)})${
                                        a.until ? `, jusqu'au ${formatDayKey(a.until)}` : ''
                                    }`,
                                }))}
                            />
                            <AlertGroup
                                title="Absents avec un livre en cours"
                                icon={<BookOpen size={15} className="text-violet-500" />}
                                onOpen={openPerson}
                                withReason
                                rows={filteredAlerts.awayWithAttributions.map((a) => {
                                    const reason = data.awayReasons[a.person.id];
                                    return {
                                        key: a.person.id,
                                        person: a.person,
                                        meta: `${a.person.activeAssignments} en cours`,
                                        reason,
                                        detail: `${a.person.activeAssignments} attribution(s) en cours${
                                            a.until ? `, indisponible jusqu'au ${formatDayKey(a.until)}` : ', sans date de fin'
                                        }${reason ? ` — « ${reason} »` : ', sans commentaire'}`,
                                    };
                                })}
                            />
                            <AlertGroup
                                title="Absences sans date de retour"
                                icon={<CalendarRange size={15} className="text-fuchsia-500" />}
                                onOpen={openPerson}
                                rows={filteredAlerts.openEnded.map((a) => ({
                                    key: a.person.id,
                                    person: a.person,
                                    meta: a.from ? `depuis le ${formatDayKeyShort(a.from)}` : 'sans date',
                                    detail: a.from
                                        ? `indisponible depuis le ${formatDayKey(a.from)}`
                                        : 'indisponible, aucune date renseignée',
                                }))}
                            />
                            <AlertGroup
                                title="En pause pour les attributions"
                                description="Actifs, mais pas proposés comme lecteur pour l’instant."
                                icon={<CirclePause size={15} className="text-sky-500" />}
                                onOpen={openPerson}
                                rows={filteredAlerts.flaggedUnavailable.map((p) => ({
                                    key: p.id,
                                    person: p,
                                    hasNote: Boolean(p.availabilityNotes),
                                    detail: p.availabilityNotes
                                        ? `« ${p.availabilityNotes} »`
                                        : 'aucune précision sur la fiche',
                                }))}
                            />
                        </div>
                    )}

                </div>
            </section>

            {/* ── filters ────────────────────────────────────────────────── */}
            <Card
                ref={calendarRef}
                tabIndex={-1}
                className="border-border bg-card scroll-mt-36 focus:outline-none"
            >
                <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <CardTitle as="h2" className="text-lg text-foreground flex items-center gap-2">
                            Calendrier des indisponibilités
                            {/* The panel writes, then the page re-reads from the
                                server: without this the calendar simply looks
                                unchanged for as long as the round-trip takes. */}
                            {isRefreshing && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground animate-in fade-in duration-200">
                                    <Loader2 size={11} className="animate-spin" />
                                    Mise à jour…
                                </span>
                            )}
                        </CardTitle>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-1">
                                {PERIOD_PRESETS.map((preset) => (
                                    <Button
                                        key={preset.value}
                                        size="sm"
                                        variant={preset.value === period ? 'default' : 'outline'}
                                        onClick={() => setPeriod(preset.value)}
                                    >
                                        {preset.label}
                                    </Button>
                                ))}
                            </div>
                            <div className="flex items-center gap-1">
                                {TYPE_FILTERS.map((filter) => (
                                    <Button
                                        key={filter.value}
                                        size="sm"
                                        variant={filter.value === typeFilter ? 'default' : 'outline'}
                                        onClick={() => setTypeFilter(filter.value)}
                                    >
                                        {filter.label}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    </div>
                    <p className="text-sm text-muted-foreground">
                        Du {formatDayKey(start)} au {formatDayKey(end)}.
                    </p>
                    {/* Saving somebody the current filters exclude used to read
                        as "my change did nothing" — the row is simply not in
                        this view. Say so rather than let the calendar look
                        broken. */}
                    {hiddenHighlight && (
                        <p className="text-sm text-amber-600 dark:text-amber-400 animate-in fade-in duration-200">
                            {hiddenHighlight.person.name} vient d&apos;être modifié(e) mais
                            n&apos;apparaît pas ici : son indisponibilité est hors de la période
                            affichée ou exclue par les filtres.
                        </p>
                    )}
                </CardHeader>
                <CardContent
                    className={`transition-opacity duration-200 ${isRefreshing ? 'opacity-60' : ''}`}
                >
                    <AvailabilityTimeline
                        absences={visibleAbsences}
                        people={people}
                        today={today}
                        start={start}
                        end={end}
                        onSelectPerson={openPerson}
                        highlightPersonId={highlightPersonId}
                    />
                </CardContent>
            </Card>

            {/* ── lecteurs : une table, deux sens de lecture ─────────────── */}
            <Card
                ref={readersRef}
                tabIndex={-1}
                className="border-border bg-card scroll-mt-36 focus:outline-none"
            >
                <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <CardTitle as="h2" className="text-lg text-foreground">Lecteurs</CardTitle>
                        <span className="text-sm text-muted-foreground">
                            {displayedReaders.length} sur {readerRows.length}
                        </span>
                        <SearchChip search={search} onClear={() => setSearch('')} />
                        <LanguageFilterChip languages={languageFilter} onClear={() => setLanguageFilter([])} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        {/* flex-wrap : sur téléphone, les deux tris côte à côte
                            dépassaient de 130 px, et le cadre (overflow-x-clip)
                            coupait le second sans qu'on puisse le faire défiler. */}
                        <div className="flex flex-wrap items-center gap-1">
                            {READER_SORTS.map((sort) => (
                                <Button
                                    key={sort.value}
                                    size="sm"
                                    variant={sort.value === readerSort ? 'default' : 'outline'}
                                    title={sort.hint}
                                    onClick={() => setReaderSort(sort.value)}
                                >
                                    {sort.value === 'freest' ? (
                                        <ArrowDownNarrowWide size={14} className="mr-1.5" />
                                    ) : (
                                        <ArrowDownWideNarrow size={14} className="mr-1.5" />
                                    )}
                                    {sort.label}
                                </Button>
                            ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                            <label
                                className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer"
                                title="Actifs, preneurs et sous leur plafond"
                            >
                                <input
                                    type="checkbox"
                                    checked={onlyAssignable}
                                    onChange={(e) => setOnlyAssignable(e.target.checked)}
                                    className="accent-current"
                                />
                                Attribuables seulement
                            </label>
                            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={onlyDormant}
                                    onChange={(e) => setOnlyDormant(e.target.checked)}
                                    className="accent-current"
                                />
                                Dormants seulement ({DORMANT_READER_DAYS}+ jours)
                            </label>
                        </div>
                    </div>
                </CardHeader>

                <CardContent>
                    <AdminPaginatedList
                        info={readerPage.info}
                        noun={{ one: 'lecteur', many: 'lecteurs' }}
                        label="Pages des lecteurs"
                        pageSizes={READER_PAGE_SIZES}
                        onNavigate={readerPage.navigate}
                        // Les filtres de cette page ne sont pas dans l'URL : les liens
                        // ne portent que la page et la taille.
                        query=""
                    >
                    {displayedReaders.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                            Aucun lecteur ne correspond à ces critères.
                        </p>
                    ) : (
                        <div>
                            <Table stickyHeader mobileCards>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Lecteur</TableHead>
                                        <TableHead>Statut</TableHead>
                                        <TableHead>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setReaderSort(
                                                        readerSort === 'freest' ? 'busiest' : 'freest'
                                                    )
                                                }
                                                className="inline-flex items-center gap-1 hover:text-foreground"
                                                aria-label="Inverser le tri par charge"
                                            >
                                                Charge
                                                {readerSort === 'freest' ? (
                                                    <ArrowDownNarrowWide size={13} />
                                                ) : (
                                                    <ArrowDownWideNarrow size={13} />
                                                )}
                                            </button>
                                        </TableHead>
                                        <TableHead>Dernière attribution</TableHead>
                                        <TableHead>Langues</TableHead>
                                        <TableHead className="text-right">Disponibilité</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {readerPage.visible.map((row) => (
                                        <TableRow key={row.person.id}>
                                            <TableCell>
                                                <PersonButton person={row.person} onOpen={openPerson} />
                                                {!row.person.isAvailable && (
                                                    <span className="block text-sm text-amber-600 dark:text-amber-400 mt-0.5">
                                                        ne prend pas d&apos;attribution
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <span
                                                    className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${getUserActivityStatusColor(row.person.effectiveStatus)}`}
                                                >
                                                    {getUserActivityStatusLabel(row.person.effectiveStatus)}
                                                </span>
                                                {row.person.effectiveStatus === 'UNAVAILABLE' &&
                                                    row.person.unavailableUntil && (
                                                        <span className="block text-sm text-muted-foreground mt-0.5">
                                                            jusqu&apos;au{' '}
                                                            {formatDayKey(row.person.unavailableUntil)}
                                                        </span>
                                                    )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <div className="h-2 w-20 rounded-full bg-muted overflow-hidden">
                                                        <div
                                                            className={`h-full rounded-full ${row.saturated ? 'bg-amber-500' : 'bg-primary'}`}
                                                            style={{
                                                                width: `${Math.min(100, (row.person.activeAssignments / Math.max(1, row.max)) * 100)}%`,
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="text-sm text-muted-foreground tabular-nums">
                                                        {row.person.activeAssignments} / {row.max}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            {/* « Dormant » se lit ici, sur la date qui le prouve.
                                                Le badge vivait à côté du nom, sur la même ligne
                                                qu'« Actif » dans la colonne Statut : deux mots qui
                                                se contredisaient en apparence, et qui répétaient
                                                ce que cette colonne dit déjà (« Jamais »). */}
                                            <TableCell
                                                className={`text-sm ${row.dormant ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}
                                                title={row.dormant ? `Dormant : aucune attribution depuis au moins ${DORMANT_READER_DAYS} jours` : undefined}
                                            >
                                                <span className="inline-flex items-center gap-1">
                                                    {row.dormant && <Moon size={12} aria-hidden />}
                                                    {row.person.lastAssignedAt ? (
                                                        <>
                                                            {formatDayKey(row.person.lastAssignedAt)}
                                                            <span className="text-sm">
                                                                ({row.idleDays} j)
                                                            </span>
                                                        </>
                                                    ) : (
                                                        'Jamais'
                                                    )}
                                                    {row.dormant && <span className="sr-only"> — dormant</span>}
                                                </span>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground text-sm">
                                                {row.person.languages.length > 0
                                                    ? row.person.languages
                                                          .map((lang) => getLanguageLabel(lang))
                                                          .join(', ')
                                                    : '—'}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openPerson(row.person.id)}
                                                >
                                                    Gérer
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                    </AdminPaginatedList>
                </CardContent>
            </Card>

            <PersonAvailabilityPanel
                personId={openPersonId}
                onClose={closePerson}
                onSaved={(savedId) => {
                    // Ringed in the calendar until somebody else is opened, so
                    // closing the panel lands on the change instead of on a page
                    // that looks exactly like it did before.
                    setHighlightPersonId(savedId);
                    startRefresh(() => router.refresh());
                }}
            />
        </div>
    );
}
