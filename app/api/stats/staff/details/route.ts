import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { withSuperAdmin } from '@/lib/auth/guards';
import { getUserDisplayName } from '@/lib/users/displayName';
import { auditHref, auditIdentity, fieldLabel, formatAuditValue, isReservedField } from '@/lib/audit/labels';
import { parseAuditSnapshot, resolveFieldLabels, resolveRecordLabels } from '@/lib/audit/record-labels';
import {
    STAFF_TOTAL_METRICS,
    isoUtc,
    parisDayStartUtc,
    parisDayStartUtcPlusDays,
    parseDateParam,
    parseGranularityParam,
    parseMetricFilterParam,
    REVIEW_EVENTS_COUNTED,
} from '@/lib/stats';
import { newsTypeLabels, type NewsType } from '@/types/news';
import type {
    AuditChangeMap,
    AuditFieldLabelEntry,
    AuditOperation,
    StaffDetailItem,
    StaffDetailsResponse,
    StaffMetric,
} from '@/types';

// Lazy detail behind one heatmap cell: the records a person touched during a
// bucket. Only loaded on click, never as part of the aggregate.

const DETAILS_LIMIT = 200;

/** Actor 0 is the "Système" bucket — rows recorded without a performer. */
const actorCondition = (column: Prisma.Sql, actorId: number): Prisma.Sql =>
    actorId === 0 ? Prisma.sql`${column} IS NULL` : Prisma.sql`${column} = ${actorId}`;

interface NameParts {
    firstName: string | null;
    lastName: string | null;
    email: string | null;
}

/** Widest a modification summary in the drawer is allowed to name before it folds the rest into a count. */
const CHANGE_SUMMARY_FIELD_LIMIT = 2;

/**
 * « Statut : Attente → Terminé · +2 autre(s) » — an UPDATE's diff, condensed to
 * one line for the detail drawer. The journal at the bottom of the page shows
 * the same diff as a full before/after table; this is its one-line summary,
 * built from the exact same field labels and value formatting so the two never
 * word a change differently.
 */
function summarizeAuditChanges(
    changes: AuditChangeMap,
    model: string,
    fieldLabels?: Record<string, AuditFieldLabelEntry>
): string | null {
    const entries = Object.entries(changes).filter(([field]) => !isReservedField(field));
    if (entries.length === 0) return null;

    const shown = entries.slice(0, CHANGE_SUMMARY_FIELD_LIMIT).map(([field, [before, after]]) => {
        const resolved = fieldLabels?.[field];
        const beforeText = resolved?.before ?? formatAuditValue(before, model, field);
        const afterText = resolved?.after ?? formatAuditValue(after, model, field);
        return `${fieldLabel(field)} : ${beforeText} → ${afterText}`;
    });
    const rest = entries.length - shown.length;
    return rest > 0 ? `${shown.join(' · ')} · +${rest} autre(s)` : shown.join(' · ');
}

async function loadItems(
    metric: StaffMetric,
    actorId: number,
    from: Prisma.Sql,
    to: Prisma.Sql
): Promise<StaffDetailItem[]> {
    switch (metric) {
        case 'books': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; title: string; author: string; needsReview: boolean; at: string;
            }>>`
                SELECT b.id, b.title, b.author, b."needsReview", ${isoUtc(Prisma.sql`b."createdAt"`)} AS at
                FROM "Book" b
                WHERE b."addedById" = ${actorId}
                  AND b."deletedAt" IS NULL -- même règle que METRIC_SOURCES.books (lib/stats.ts)
                  AND b."createdAt" >= ${from} AND b."createdAt" < ${to}
                ORDER BY b."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: r.title,
                subtitle: r.author,
                needsReview: r.needsReview,
                href: `/admin/books?book=${r.id}`,
            }));
        }

        case 'billEvents': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; billId: number; type: string; payload: Record<string, unknown> | null; at: string;
            } & NameParts>>`
                SELECT e.id, e."billId", e.type::text AS type, e.payload, ${isoUtc(Prisma.sql`e."createdAt"`)} AS at,
                       u."firstName", u."lastName", u.email
                FROM "BillEvent" e
                JOIN "Bill" bl ON bl.id = e."billId"
                JOIN "User" u ON u.id = bl."clientId"
                WHERE ${actorCondition(Prisma.sql`e."performedById"`, actorId)}
                  AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
                ORDER BY e."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: `Facture n°${r.billId}`,
                subtitle: getUserDisplayName(r),
                type: r.type,
                payload: r.payload,
                href: `/admin/bills?bill=${r.billId}`,
            }));
        }

        case 'orders': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; orderId: number; bookTitle: string; type: string;
                statusName: string | null; at: string;
            } & NameParts>>`
                SELECT e.id, e."orderId", bk.title AS "bookTitle", e.type::text AS type,
                       st.name AS "statusName", ${isoUtc(Prisma.sql`e."createdAt"`)} AS at,
                       u."firstName", u."lastName", u.email
                FROM "OrderEvent" e
                JOIN "Orders" o ON o.id = e."orderId"
                JOIN "Book" bk ON bk.id = o."catalogueId"
                JOIN "User" u ON u.id = o."aveugleId"
                LEFT JOIN "Status" st ON st.id = e."toStatusId"
                WHERE ${actorCondition(Prisma.sql`e."performedById"`, actorId)}
                  AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
                ORDER BY e."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: `Demande n°${r.orderId} — ${r.bookTitle}`,
                subtitle: r.statusName ? `${getUserDisplayName(r)} — ${r.statusName}` : getUserDisplayName(r),
                type: r.type,
                href: `/admin/orders?order=${r.orderId}`,
            }));
        }

        case 'assignments': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; assignmentId: number; bookTitle: string; type: string;
                statusName: string | null; readerName: string | null; at: string;
            }>>`
                SELECT e.id, e."assignmentId", bk.title AS "bookTitle", e.type::text AS type,
                       st.name AS "statusName", NULLIF(concat_ws(' ', u."firstName", u."lastName"), '') AS "readerName",
                       ${isoUtc(Prisma.sql`e."createdAt"`)} AS at
                FROM "AssignmentEvent" e
                JOIN "Assignment" a ON a.id = e."assignmentId"
                JOIN "Book" bk ON bk.id = a."catalogueId"
                LEFT JOIN "Status" st ON st.id = e."toStatusId"
                LEFT JOIN LATERAL (
                    SELECT ar."readerId" FROM "AssignmentReader" ar
                    WHERE ar."assignmentId" = a.id
                    ORDER BY ar."assignedDate" DESC LIMIT 1
                ) cur ON true
                LEFT JOIN "User" u ON u.id = cur."readerId"
                WHERE ${actorCondition(Prisma.sql`e."performedById"`, actorId)}
                  AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
                ORDER BY e."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: `Attribution n°${r.assignmentId} — ${r.bookTitle}`,
                subtitle: [r.readerName, r.statusName].filter(Boolean).join(' — ') || null,
                type: r.type,
                href: `/admin/assignments?assignment=${r.assignmentId}`,
            }));
        }

        case 'coupsDeCoeur': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; title: string; at: string; bookCount: number;
            }>>`
                SELECT c.id, c.title, ${isoUtc(Prisma.sql`c."createdAt"`)} AS at,
                       (SELECT COUNT(*)::int FROM "CoupsDeCoeurBooks" cb WHERE cb."coupsDeCoeurId" = c.id) AS "bookCount"
                FROM "CoupsDeCoeur" c
                WHERE c."addedById" = ${actorId}
                  AND c."createdAt" >= ${from} AND c."createdAt" < ${to}
                ORDER BY c."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: r.title,
                subtitle: `${r.bookCount} livre(s)`,
                href: '/admin/listes-de-livres',
            }));
        }

        case 'news': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; title: string; type: string; at: string;
            }>>`
                SELECT n.id, n.title, n.type, ${isoUtc(Prisma.sql`n."publishedAt"`)} AS at
                FROM "News" n
                WHERE n."authorId" = ${actorId}
                  AND n."publishedAt" >= ${from} AND n."publishedAt" < ${to}
                ORDER BY n."publishedAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: r.title,
                subtitle: newsTypeLabels[r.type as NewsType] ?? r.type,
                href: `/admin/news?news=${r.id}`,
            }));
        }

        case 'audioEvents': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; bookId: number | null; bookTitle: string | null; action: string;
                filename: string; newFilename: string | null; at: string;
            }>>`
                SELECT e.id, e."bookId", b.title AS "bookTitle", e.action::text AS action,
                       e.filename, e."newFilename", ${isoUtc(Prisma.sql`e."createdAt"`)} AS at
                FROM "AudioTrackEvent" e
                LEFT JOIN "Book" b ON b.id = e."bookId"
                WHERE ${actorCondition(Prisma.sql`e."performedById"`, actorId)}
                  AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
                ORDER BY e."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => ({
                id: r.id,
                at: r.at,
                title: r.bookTitle ?? 'Livre supprimé',
                subtitle: r.action === 'RENAME' && r.newFilename
                    ? `${r.filename} → ${r.newFilename}`
                    : r.filename,
                type: r.action,
                href: r.bookId ? `/admin/books?book=${r.bookId}` : null,
            }));
        }

        case 'reviewEvents': {
            // Raw SQL on purpose: a fusion's removed book and a deleted one are
            // gone or soft-deleted, and the soft-delete extension would hide the
            // very books these decisions were about.
            // The rows are those the count reads (REVIEW_EVENTS_COUNTED, which
            // names the bare table — hence the subquery): an undone fusion is in
            // neither.
            const rows = await prisma.$queryRaw<Array<{
                id: number; action: string; bookId: number; bookTitle: string | null;
                bookAuthor: string | null; bookDeleted: boolean | null;
                otherBookId: number | null; otherTitle: string | null; at: string;
            }>>`
                SELECT e.id, e.action::text AS action, e."bookId",
                       b.title AS "bookTitle", b.author AS "bookAuthor",
                       b."deletedAt" IS NOT NULL AS "bookDeleted",
                       e."otherBookId", o.title AS "otherTitle",
                       ${isoUtc(Prisma.sql`e."createdAt"`)} AS at
                FROM (SELECT * FROM "BookReviewEvent" WHERE TRUE ${REVIEW_EVENTS_COUNTED}) e
                LEFT JOIN "Book" b ON b.id = e."bookId"
                LEFT JOIN "Book" o ON o.id = e."otherBookId"
                WHERE ${actorCondition(Prisma.sql`e."performedById"`, actorId)}
                  AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
                ORDER BY e."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;
            return rows.map((r) => {
                // A fusion's absorbed book is physically deleted, so its title is
                // usually gone too — the id is all that is left to name it.
                const absorbed = r.otherBookId === null
                    ? null
                    : `absorbe ${r.otherTitle ? `« ${r.otherTitle} »` : `le livre n°${r.otherBookId}`}`;
                return {
                    id: r.id,
                    at: r.at,
                    title: r.bookTitle ?? `Livre n°${r.bookId}`,
                    subtitle: [r.bookAuthor, absorbed].filter(Boolean).join(' — ') || null,
                    type: r.action,
                    // A deleted fiche has no screen to open.
                    href: r.bookTitle !== null && !r.bookDeleted ? `/admin/books?book=${r.bookId}` : null,
                };
            });
        }

        case 'auditEvents': {
            const rows = await prisma.$queryRaw<Array<{
                id: number; model: string; recordId: string; operation: AuditOperation;
                changes: AuditChangeMap; snapshotText: string | null; at: string;
            }>>`
                SELECT e.id, e.model, e."recordId", e.operation::text AS operation, e.changes,
                       CASE WHEN e.operation = 'DELETE' THEN e.snapshot::text END AS "snapshotText",
                       ${isoUtc(Prisma.sql`e."createdAt"`)} AS at
                FROM "AuditEvent" e
                WHERE ${actorCondition(Prisma.sql`e."actorId"`, actorId)}
                  AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
                ORDER BY e."createdAt" ASC
                LIMIT ${DETAILS_LIMIT}`;

            // Same resolution the journal des modifications runs on its own page —
            // it names the book/person/etc. a bare "Livre n°4549" would otherwise
            // leave the reader to look up themselves.
            const labelRequests = rows.map((r) => ({
                id: r.id,
                model: r.model,
                recordId: r.recordId,
                snapshot: parseAuditSnapshot(r.snapshotText),
                changes: r.changes ?? null,
                at: r.at,
            }));
            const [labels, fieldLabels] = await Promise.all([
                resolveRecordLabels(labelRequests),
                resolveFieldLabels(labelRequests),
            ]);

            return rows.map((r) => {
                const recordLabel = labels.get(r.id) ?? null;
                const identity = auditIdentity(r.model, r.recordId, recordLabel);
                // AudioTrackEvent rows are stored as CREATE at the storage level —
                // the action a reader actually cares about (upload/rename/delete/
                // restore) travels in changes.action instead. See operationBadge
                // in audit-timeline.tsx for the client-side twin of this rule.
                const action = r.model === 'AudioTrackEvent' ? r.changes?.action?.[1] : null;
                const type = typeof action === 'string' ? action : r.operation;
                const changeSummary = r.operation === 'UPDATE'
                    ? summarizeAuditChanges(r.changes, r.model, fieldLabels.get(r.id))
                    : null;
                return {
                    id: r.id,
                    at: r.at,
                    title: recordLabel ? `${identity} — ${recordLabel.title}` : identity,
                    subtitle: [recordLabel?.subtitle, changeSummary].filter(Boolean).join(' — ') || null,
                    type,
                    href: auditHref(r.model, r.recordId, recordLabel),
                };
            });
        }
    }
}

/**
 * The 'all' cell's detail: every metric's own items for that (actor, bucket),
 * tagged with the metric they came from — the client needs it to pick the
 * right badge map, since the metrics' `type` domains aren't disjoint (see
 * detail-drawer.tsx). auditEvents is left out for the same reason it's left
 * out of the aggregate itself: it doubles what the other metrics already say.
 */
async function loadAllItems(
    actorId: number,
    from: Prisma.Sql,
    to: Prisma.Sql
): Promise<StaffDetailItem[]> {
    const perMetric = await Promise.all(
        STAFF_TOTAL_METRICS.map(async (metric) =>
            (await loadItems(metric, actorId, from, to)).map((item) => ({ ...item, metric }))
        )
    );
    return perMetric
        .flat()
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(0, DETAILS_LIMIT);
}

export const GET = withSuperAdmin(async (request) => {
    const params = request.nextUrl.searchParams;
    const metric = parseMetricFilterParam(params.get('metric'));
    const bucket = parseDateParam(params.get('bucket'));
    const granularity = parseGranularityParam(params.get('granularity'));
    const actorIdRaw = params.get('actorId');
    const actorId = actorIdRaw && /^\d+$/.test(actorIdRaw) ? Number(actorIdRaw) : null;

    if (!metric || !bucket || !granularity || actorId === null) {
        return NextResponse.json({ message: 'Paramètres invalides' }, { status: 400 });
    }

    const from = parisDayStartUtc(bucket);
    const to = parisDayStartUtcPlusDays(bucket, granularity === 'week' ? 7 : 1);

    try {
        const items = metric === 'all'
            ? await loadAllItems(actorId, from, to)
            : await loadItems(metric, actorId, from, to);
        const response: StaffDetailsResponse = { items };
        return NextResponse.json(response);
    } catch (error) {
        console.error('Error fetching staff stat details:', error);
        return NextResponse.json({ message: 'Erreur lors du chargement du détail' }, { status: 500 });
    }
});
