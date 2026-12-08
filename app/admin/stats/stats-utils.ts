import { AUDIT_RETENTION_DAYS, AUDIT_RETENTION_DAYS_UNDER_PRESSURE } from '@/lib/audit/config';
import type { MemberGroup, StaffMetric, StaffMetricFilter, StatsGranularity, TrendMetric } from '@/types';

// Client-side date helpers for the stats dashboard. Buckets are plain
// 'YYYY-MM-DD' keys manipulated through UTC arithmetic so no local-timezone
// parsing can shift a day; they must line up with the server's Paris-day
// buckets (see PARIS_TODAY in app/api/stats/members/route.ts), so "today" is
// always read off the Europe/Paris calendar, not the viewer's local one —
// otherwise a viewer behind Paris would have today's bucket missing entirely.

const DAY_MS = 86_400_000;

const keyFromMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const parisDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' });

export const todayKey = (): string => parisDayFormatter.format(new Date());

export const addDays = (key: string, days: number): string =>
    keyFromMs(Date.parse(key) + days * DAY_MS);

/** ISO Monday of the bucket's week (matches Postgres date_trunc('week')). */
export const mondayOf = (key: string): string => {
    const dow = (new Date(key).getUTCDay() + 6) % 7; // Mon=0 … Sun=6
    return addDays(key, -dow);
};

/** Ordered bucket keys covering [start, end) at the given granularity. */
export function buildBuckets(start: string, end: string, granularity: StatsGranularity): string[] {
    const step = granularity === 'week' ? 7 : 1;
    const buckets: string[] = [];
    for (let key = granularity === 'week' ? mondayOf(start) : start; key < end; key = addDays(key, step)) {
        buckets.push(key);
    }
    return buckets;
}

const asUtcDate = (key: string) => new Date(`${key}T00:00:00Z`);

export const formatDayShort = (key: string): string =>
    asUtcDate(key).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

export const formatDayLong = (key: string): string =>
    asUtcDate(key).toLocaleDateString('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    });

export const formatBucketLabel = (key: string, granularity: StatsGranularity): string =>
    granularity === 'week' ? `Semaine du ${formatDayShort(key)}` : formatDayLong(key);

export const formatDateTime = (iso: string): string =>
    new Date(iso).toLocaleString('fr-FR', {
        dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris',
    });

// Range presets shared by both modules.
export type RangePreset = '14d' | '28d' | '12w' | '26w';

export interface ResolvedRange {
    start: string;
    end: string; // exclusive
    granularity: StatsGranularity;
}

export const RANGE_PRESETS: Array<{ value: RangePreset; label: string }> = [
    { value: '14d', label: '2 semaines' },
    { value: '28d', label: '4 semaines' },
    { value: '12w', label: '3 mois' },
    { value: '26w', label: '6 mois' },
];

export function resolveRange(preset: RangePreset): ResolvedRange {
    const end = addDays(todayKey(), 1); // include today
    switch (preset) {
        case '14d': return { start: addDays(end, -14), end, granularity: 'day' };
        case '28d': return { start: addDays(end, -28), end, granularity: 'day' };
        case '12w': return { start: addDays(mondayOf(todayKey()), -11 * 7), end, granularity: 'week' };
        case '26w': return { start: addDays(mondayOf(todayKey()), -25 * 7), end, granularity: 'week' };
    }
}

export const METRIC_LABELS: Record<TrendMetric, string> = {
    books: 'Livres ajoutés',
    billEvents: 'Événements de facturation',
    orders: 'Demandes traitées',
    assignments: 'Attributions traitées',
    coupsDeCoeur: 'Listes de livres',
    news: 'Actualités publiées',
    audioEvents: 'Pistes audio modifiées',
    reviewEvents: 'Doublons traités',
    auditEvents: 'Modifications tracées',
    payments: 'Paiements enregistrés',
    bills: 'Factures créées',
    newMembers: 'Nouveaux membres',
    activityEvents: 'Changements de statut',
};

/** Metrics that can be broken down per permanent — mirrors STAFF_METRICS. */
export const STAFF_METRIC_ORDER: StaffMetric[] = [
    'books',
    'billEvents',
    'orders',
    'assignments',
    'coupsDeCoeur',
    'news',
    'audioEvents',
    'reviewEvents',
];

/** The heatmap's own button row: the combined total first, then each metric on its own. */
export const STAFF_METRIC_FILTER_ORDER: StaffMetricFilter[] = ['all', ...STAFF_METRIC_ORDER];

export const ALL_METRICS_LABEL = 'Tous';

/** METRIC_LABELS doesn't carry 'all' (it also serves the trend cards, which have no such tab). */
export function staffMetricFilterLabel(metric: StaffMetricFilter): string {
    return metric === 'all' ? ALL_METRICS_LABEL : METRIC_LABELS[metric];
}

/**
 * The trend strip, clustered.
 *
 * Eleven cards side by side read as one undifferentiated wall — nothing groups
 * « Livres ajoutés » with « Événements de facturation » except that both are
 * counts. Three tabs of two or three cards each give every number a heading that
 * says what question it answers.
 *
 * Two series are deliberately NOT here:
 *   - newMembers / activityEvents moved into the Membres card, where the
 *     Lecteurs / Auditeurs / Autres filter makes them say more than a bare total;
 *   - coupsDeCoeur / news: their cards were always 0, so they left too;
 *   - auditEvents left the strip altogether. The journal is purged after
 *     AUDIT_RETENTION_DAYS, so on the 3-month and 6-month presets that card
 *     drew two weeks of real data followed by a long tail of zeros — a decline
 *     that never happened. « Journal des modifications » states the same thing
 *     truthfully in its own header (rows kept, window, size on disk).
 */
export interface TrendTab {
    value: string;
    label: string;
    metrics: TrendMetric[];
}

export const TREND_TABS: TrendTab[] = [
    {
        value: 'production',
        label: 'Production',
        metrics: ['books', 'audioEvents', 'reviewEvents'],
    },
    {
        value: 'demandes',
        label: 'Demandes',
        metrics: ['orders', 'assignments'],
    },
    {
        value: 'facturation',
        label: 'Facturation',
        metrics: ['bills', 'billEvents', 'payments'],
    },
];

/** Every series the strip still shows, in reading order. */
export const TREND_METRIC_ORDER: TrendMetric[] = TREND_TABS.flatMap((tab) => tab.metrics);

/**
 * A one-line caveat under a card, where the number alone would mislead. Only
 * the metrics that genuinely need one have an entry.
 */
export const METRIC_HINTS: Partial<Record<TrendMetric, string>> = {
    orders: 'Création, clôture, réouverture et changements de statut — quel que soit le chemin emprunté.',
    assignments: 'Création, clôture, réouverture et changements de statut — quel que soit le chemin emprunté.',
    audioEvents: 'Envoi, renommage, suppression et restauration de pistes.',
    reviewEvents: 'Fusions, « pas un doublon » et suppressions faites depuis la file Doublons. Une fusion annulée ne compte plus.',
    // Both windows, because the shorter one applies on its own once the table
    // passes its soft limit (lib/audit/retention.ts) — a hard-coded « 14 jours »
    // is simply wrong on the days that matter most.
    auditEvents:
        `Le journal ne conserve que les ${AUDIT_RETENTION_DAYS} derniers jours ` +
        `(${AUDIT_RETENTION_DAYS_UNDER_PRESSURE} lorsque la table approche de sa limite).`,
};

/**
 * OrderEventType / AssignmentEventType → French label, for the badge on an
 * orders or assignments detail row. Both enums share the same four members
 * (see lib/statusSync.ts's classifyStatusTransition), so one map serves both.
 */
export const LIFECYCLE_EVENT_LABEL: Record<string, string> = {
    CREATED: 'Créée',
    CLOSED: 'Clôturée',
    REOPENED: 'Réouverte',
    STATUS_CHANGED: 'Statut modifié',
};

export const LIFECYCLE_EVENT_TINT: Record<string, string> = {
    CREATED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
    CLOSED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200',
    REOPENED: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200',
    STATUS_CHANGED: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200',
};

/**
 * AudioTrackAction → French label, for the badge on an audioEvents detail row.
 * Re-exported from lib/audio-enums.ts, which the journal des modifications also
 * reads — this alias keeps the existing call sites unchanged.
 */
export { AUDIO_TRACK_ACTION_LABELS as AUDIO_ACTION_LABEL } from '@/lib/audio-enums';

/** BookReviewAction → French label, for the badge on a reviewEvents detail row. */
export const REVIEW_ACTION_LABEL: Record<string, string> = {
    FUSION: 'Fusion',
    DISMISS: 'Pas un doublon',
    DELETE: 'Suppression',
};

export const REVIEW_ACTION_TINT: Record<string, string> = {
    FUSION: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200',
    DISMISS: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
    DELETE: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
};

export const AUDIO_ACTION_TINT: Record<string, string> = {
    UPLOAD: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
    RENAME: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200',
    DELETE: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
    RESTORE: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200',
};

/**
 * AuditOperation → tint, for the badge on a journal row and on an auditEvents
 * detail row. Shared so the timeline and the per-person drawer color the same
 * operation the same way.
 */
export const OPERATION_TINT: Record<string, string> = {
    CREATE: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    UPDATE: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    DELETE: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    RESTORE: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
};

export const MEMBER_GROUP_FILTERS: Array<{ value: MemberGroup | 'all'; label: string }> = [
    { value: 'all', label: 'Tous' },
    { value: 'lecteur', label: 'Lecteurs' },
    { value: 'auditeur', label: 'Auditeurs' },
    { value: 'autre', label: 'Autres' },
];

export const MEMBER_GROUP_LABELS: Record<MemberGroup, string> = {
    lecteur: 'Lecteurs',
    auditeur: 'Auditeurs',
    autre: 'Autres',
};

/** Euros, no cents — the amounts on this page are read, not reconciled. */
export const formatEuros = (amount: number): string =>
    amount.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
