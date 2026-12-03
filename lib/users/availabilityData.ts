import type { UserActivityStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { composeUserDisplayName } from '@/lib/users/activityGuard';
import { getActiveAssignmentCounts, isOpenAssignmentStatusName } from '@/lib/users/deletionGuard';
import {
    effectivelyActiveWhere,
    parisDayStart,
    resolveEffectiveActivityStatus,
    toDayString,
} from '@/lib/users/activityStatus';
import { closeElapsedUnavailabilitiesQuietly } from '@/lib/users/expireUnavailability';
import { AVAILABILITY_WARNING_DAYS } from '@/lib/users/availability';
import type {
    AvailabilityActivityEvent,
    AvailabilityAssignment,
    AvailabilityPerson,
    AvailabilityResponse,
    AvailabilityStatusContext,
    AvailabilityStatusNote,
    PersonAvailabilityDetail,
} from '@/types';

/**
 * The user columns an availability read needs — the overview and the per-person
 * detail select exactly the same thing, so a person opened from the screen can
 * never read differently from their own row in the tables behind it.
 */
const availabilitySelect = {
    id: true,
    email: true,
    firstName: true,
    lastName: true,
    civility: { select: { name: true } },
    memberType: true,
    accessLevel: true,
    activityStatus: true,
    unavailableFrom: true,
    unavailableUntil: true,
    isAvailable: true,
    availabilityNotes: true,
    maxConcurrentAssignments: true,
    specialization: true,
    languages: { select: { language: true } },
} as const;

/** Structural shape of a row read through `availabilitySelect`. */
interface AvailabilityRow {
    id: number;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    civility: { name: string } | null;
    memberType: string;
    accessLevel: string;
    activityStatus: string;
    unavailableFrom: Date | null;
    unavailableUntil: Date | null;
    isAvailable: boolean | null;
    availabilityNotes: string | null;
    maxConcurrentAssignments: number | null;
    specialization: string | null;
    languages: { language: string }[];
}

function toAvailabilityPerson(
    row: AvailabilityRow,
    context: { now: Date; activeAssignments: number; lastAssignedAt: Date | null }
): AvailabilityPerson {
    return {
        id: row.id,
        name: composeUserDisplayName(row),
        email: row.email,
        memberType: row.memberType,
        accessLevel: row.accessLevel,
        activityStatus: row.activityStatus,
        effectiveStatus: resolveEffectiveActivityStatus(row, context.now),
        unavailableFrom: toDayString(row.unavailableFrom),
        unavailableUntil: toDayString(row.unavailableUntil),
        // Null means "never set" — treat it as available, the same reading
        // the assignable filter in /api/user/search uses (`not: false`).
        isAvailable: row.isAvailable !== false,
        availabilityNotes: row.availabilityNotes,
        activeAssignments: context.activeAssignments,
        maxConcurrentAssignments: row.maxConcurrentAssignments,
        lastAssignedAt: toDayString(context.lastAssignedAt),
        specialization: row.specialization,
        languages: row.languages.map((l) => l.language),
    };
}

/**
 * The single query behind /admin/disponibilites.
 *
 * Scope: everyone who is relevant to an availability question — every lecteur
 * (they are the resource being planned) plus anyone at all carrying an
 * indisponibilité, whatever their member type, so an auditeur or a permanent
 * away for a month still shows on the calendar. Everybody else is left out;
 * the whole point is a page you can read in one screen.
 */
export async function getAvailabilityOverview(options?: {
    /** Runs the elapsed-indisponibilité sweep first. Default true. */
    sweep?: boolean;
    now?: Date;
}): Promise<AvailabilityResponse> {
    const now = options?.now ?? new Date();

    // Done BEFORE reading, so the page never shows an indisponibilité that has
    // already run its term as still open. The sweep is idempotent and does
    // nothing on the (overwhelmingly common) day where nothing has elapsed.
    const swept =
        options?.sweep === false
            ? { closed: 0, userIds: [] }
            : await closeElapsedUnavailabilitiesQuietly(now);

    const rows = await prisma.user.findMany({
        where: {
            OR: [{ memberType: 'lecteur' }, { activityStatus: 'UNAVAILABLE' }],
        },
        select: availabilitySelect,
    });

    const readerIds = rows.filter((r) => r.memberType === 'lecteur').map((r) => r.id);

    const [assignmentCounts, lastAssigned] = await Promise.all([
        getActiveAssignmentCounts(readerIds),
        readerIds.length === 0
            ? Promise.resolve([])
            : prisma.assignmentReader.groupBy({
                by: ['readerId'],
                // Voir getActiveAssignmentCounts : une ligne AssignmentReader
                // survit à la suppression de son attribution, donc « dernière
                // attribution le… » aurait daté d'une attribution effacée.
                where: { readerId: { in: readerIds }, assignment: { deletedAt: null } },
                _max: { assignedDate: true },
            }),
    ]);

    const lastAssignedByReader = new Map<number, Date | null>(
        lastAssigned.map((row) => [row.readerId, row._max.assignedDate])
    );

    const people: AvailabilityPerson[] = rows
        .map((row) =>
            toAvailabilityPerson(row, {
                now,
                activeAssignments: assignmentCounts.get(row.id) ?? 0,
                lastAssignedAt: lastAssignedByReader.get(row.id) ?? null,
            })
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

    // The reason is read for people away WITH books only — the one watch list
    // that shows it (« Absents avec un livre en cours »), where it decides
    // whether to chase the book or wait. Read through getStatusContext, so the
    // list quotes exactly what the person panel shows under the dates. A
    // handful of people, two indexed reads each.
    const awayWithBooks = people.filter(
        (p) => p.activityStatus === 'UNAVAILABLE' && p.activeAssignments > 0
    );
    const contexts = await Promise.all(
        awayWithBooks.map((p) => getStatusContext(p.id, 'UNAVAILABLE'))
    );
    const awayReasons: Record<number, string> = {};
    awayWithBooks.forEach((p, i) => {
        const latest = contexts[i]?.notes[0]?.text;
        if (latest) awayReasons[p.id] = latest;
    });

    return {
        today: parisDayStart(now).toISOString().slice(0, 10),
        warningDays: AVAILABILITY_WARNING_DAYS,
        people,
        awayReasons,
        justClosed: swept.closed,
    };
}

/** Status changes kept on the person panel — enough to read the last moves. */
const PERSON_EVENT_LIMIT = 8;

/** Attributions listed on the person panel, open ones first. */
const PERSON_ASSIGNMENT_LIMIT = 25;

/** Changes read back within the current status — far more than one absence ever gets. */
const STATUS_STREAK_LIMIT = 20;

/**
 * The comment the one-off import from the old base wrote on every status it
 * carried over (the old motif went into `reason`). Not in the repo any more,
 * so matched as data: it is dropped from the quote, which would otherwise read
 * the same boilerplate on dozens of people, and said as « Repris de l'ancienne
 * base » instead.
 */
const IMPORTED_STATUS_COMMENT = "Reprise automatique de l'état existant (migration)";

/**
 * Why the person holds their current status: every change since they last
 * ENTERED it — the change that put them there, plus the date moves and
 * extensions that kept them there — read on its own rather than out of the
 * last eight events, so a long history can never push the original comment
 * out of reach.
 *
 * Self-declared absences (« Mon compte ») carry a fixed sentence as their
 * `reason`; it is said by `selfDeclared` instead of being quoted as if a
 * permanent had written it. Any other `reason` is the old « motif » field,
 * still worth reading.
 */
async function getStatusContext(
    userId: number,
    status: UserActivityStatus
): Promise<AvailabilityStatusContext | null> {
    if (status === 'ACTIVE') return null;

    const lastOther = await prisma.userActivityEvent.findFirst({
        where: { userId, toStatus: { not: status } },
        orderBy: { changedAt: 'desc' },
        select: { changedAt: true },
    });
    const streak = await prisma.userActivityEvent.findMany({
        where: {
            userId,
            toStatus: status,
            ...(lastOther ? { changedAt: { gt: lastOther.changedAt } } : {}),
        },
        orderBy: { changedAt: 'desc' },
        take: STATUS_STREAK_LIMIT,
        select: {
            reason: true,
            comment: true,
            changedAt: true,
            changedById: true,
            changedBy: {
                select: { id: true, email: true, firstName: true, lastName: true, civility: { select: { name: true } } },
            },
        },
    });

    const describe = (event: (typeof streak)[number]) => ({
        changedAt: event.changedAt.toISOString(),
        changedBy: event.changedBy ? composeUserDisplayName(event.changedBy) : null,
        selfDeclared: event.changedById === userId,
        imported: !!event.comment?.includes(IMPORTED_STATUS_COMMENT),
    });

    const notes: AvailabilityStatusNote[] = [];
    for (const event of streak) {
        const motif = event.changedById === userId ? null : event.reason?.trim() || null;
        const comment = event.comment?.replace(IMPORTED_STATUS_COMMENT, '').trim() || null;
        const text = [motif, comment].filter(Boolean).join(' — ');
        if (text) notes.push({ text, ...describe(event) });
    }

    const entry = streak.at(-1);
    return { since: entry ? describe(entry) : null, notes };
}

/**
 * The attributions a person is the LATEST reader on — the same rule
 * getActiveAssignmentCounts counts by, so the list and the "3 / 4" badge above
 * it can never disagree. Closed ones are kept (after the open ones) because
 * "this lecteur finished four books last month" is precisely the context a
 * permanent wants before handing them a fifth.
 */
async function getPersonAssignments(userId: number): Promise<AvailabilityAssignment[]> {
    const readerRows = await prisma.assignmentReader.findMany({
        // Même filtre que le badge « 3 / 4 » au-dessus (getActiveAssignmentCounts),
        // pour que la liste et le compte ne puissent pas se contredire.
        where: { readerId: userId, assignment: { deletedAt: null } },
        select: { assignmentId: true },
    });
    const assignmentIds = [...new Set(readerRows.map((r) => r.assignmentId))];
    if (assignmentIds.length === 0) return [];

    // Latest reader per assignment: one a lecteur has since been relieved of is
    // no longer theirs and must not show up here.
    const latest = await prisma.assignmentReader.findMany({
        where: { assignmentId: { in: assignmentIds }, assignment: { deletedAt: null } },
        orderBy: { assignedDate: 'desc' },
        distinct: ['assignmentId'],
        select: {
            readerId: true,
            assignedDate: true,
            assignment: {
                select: {
                    id: true,
                    orderId: true,
                    sentToReaderDate: true,
                    returnedToECADate: true,
                    catalogue: { select: { title: true, author: true } },
                    status: { select: { id: true, name: true } },
                },
            },
        },
    });

    return latest
        .filter((row) => row.readerId === userId)
        .map((row) => ({
            id: row.assignment.id,
            orderId: row.assignment.orderId,
            bookTitle: row.assignment.catalogue?.title ?? 'Livre inconnu',
            bookAuthor: row.assignment.catalogue?.author ?? null,
            statusId: row.assignment.status?.id ?? 0,
            statusName: row.assignment.status?.name ?? 'Sans statut',
            open: isOpenAssignmentStatusName(row.assignment.status?.name),
            assignedDate: toDayString(row.assignedDate),
            sentToReaderDate: toDayString(row.assignment.sentToReaderDate),
            returnedToECADate: toDayString(row.assignment.returnedToECADate),
        }))
        .sort(
            (a, b) =>
                Number(b.open) - Number(a.open) ||
                (b.assignedDate ?? '').localeCompare(a.assignedDate ?? '')
        )
        .slice(0, PERSON_ASSIGNMENT_LIMIT);
}

/**
 * Everything the person panel of /admin/disponibilites shows: the same
 * AvailabilityPerson the tables are built from, their attributions, and their
 * recent status history.
 *
 * Deliberately NOT restricted to the overview's scope (lecteurs + anyone
 * indisponible): the panel is also how a permanent declares an absence for
 * somebody who has none yet, and that person is by definition absent from the
 * overview payload. Returns null when the id matches nobody.
 */
export async function getPersonAvailability(
    userId: number,
    now: Date = new Date()
): Promise<PersonAvailabilityDetail | null> {
    const row = await prisma.user.findUnique({
        where: { id: userId },
        select: availabilitySelect,
    });
    if (!row) return null;

    const [counts, lastAssigned, assignments, events, statusContext] = await Promise.all([
        getActiveAssignmentCounts([userId]),
        prisma.assignmentReader.aggregate({
            where: { readerId: userId },
            _max: { assignedDate: true },
        }),
        getPersonAssignments(userId),
        prisma.userActivityEvent.findMany({
            where: { userId },
            orderBy: { changedAt: 'desc' },
            take: PERSON_EVENT_LIMIT,
            select: {
                id: true,
                fromStatus: true,
                toStatus: true,
                reason: true,
                comment: true,
                unavailableFrom: true,
                unavailableUntil: true,
                changedAt: true,
                changedBy: {
                    select: { id: true, email: true, firstName: true, lastName: true, civility: { select: { name: true } } },
                },
            },
        }),
        getStatusContext(userId, row.activityStatus),
    ]);

    const person = toAvailabilityPerson(row, {
        now,
        activeAssignments: counts.get(userId) ?? 0,
        lastAssignedAt: lastAssigned._max.assignedDate ?? null,
    });

    const flatEvents: AvailabilityActivityEvent[] = events.map((event) => ({
        id: event.id,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        reason: event.reason,
        comment: event.comment,
        unavailableFrom: toDayString(event.unavailableFrom),
        unavailableUntil: toDayString(event.unavailableUntil),
        changedAt: event.changedAt.toISOString(),
        changedBy: event.changedBy ? composeUserDisplayName(event.changedBy) : null,
    }));

    return {
        today: parisDayStart(now).toISOString().slice(0, 10),
        person,
        statusContext,
        assignments,
        openAssignments:assignments.filter((a) => a.open).length,
        events: flatEvents,
    };
}

/**
 * Cheap version of freeReaders() from lib/users/availability.ts for the main
 * dashboard tile: active lecteurs, not flagged unavailable, with no
 * attribution in progress — the number a permanent actually wants to see
 * under "Disponibilités" (who can I hand the next demande to), not how many
 * are away.
 */
export async function getFreeReaderCount(now: Date = new Date()): Promise<number> {
    const candidates = await prisma.user.findMany({
        where: {
            memberType: 'lecteur',
            isAvailable: { not: false },
            ...effectivelyActiveWhere(now),
        },
        select: { id: true },
    });
    if (candidates.length === 0) return 0;

    const counts = await getActiveAssignmentCounts(candidates.map((c) => c.id));
    let free = 0;
    for (const count of counts.values()) if (count === 0) free += 1;
    return free;
}
