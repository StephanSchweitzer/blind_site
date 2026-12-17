import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isSuperAdmin, type CurrentUser } from '@/lib/auth/guards';
import { toDayStart } from '@/lib/users/activityStatus';
import { parisDayKey } from '@/lib/paris-day';
import { getUserDisplayName, getUserNameOnly } from '@/lib/users/displayName';
import { recordHref } from '@/lib/audit/labels';
import type { AccessLevel } from '@/lib/user-enums';
import {
    ANNOUNCEMENT_COMMENT_MAX_LENGTH,
    ANNOUNCEMENT_LINK_LABELS,
    ANNOUNCEMENT_MAX_LENGTH,
    ANNOUNCEMENT_MAX_LINKS,
    ANNOUNCEMENT_REACTIONS,
    type AnnouncementComment,
    type AnnouncementInput,
    type AnnouncementItem,
    type AnnouncementLink,
    type AnnouncementLinkKind,
    type AnnouncementPerson,
    type AnnouncementReactionSummary,
    ANNOUNCEMENT_COMMENT_MAX_MENTIONS,
    findMentions,
    mentionLabels,
    type MentionCandidate,
    type MentionPerson,
} from './types';

/**
 * Les annonces : lecture, mise en forme et validation, partagées par le tableau
 * de bord, la page /admin/annonces et l'API (app/api/annonces).
 *
 * Les droits : tout permanent lit les annonces, clique « Vu » pour lui-même,
 * réagit et commente ; seuls l'auteur et un super admin modifient une annonce,
 * la retirent pour tous ou la remettent. Un commentaire, seul son auteur le
 * corrige ; son auteur ou un super admin le supprime. Aucune ne se supprime : passée, elle reste dans
 * « Passées », comme référence (app/api/annonces/[id]).
 *
 * « Passée » se calcule à la lecture — retirée, ou son dernier jour derrière —
 * comme le statut d'activité d'un membre : aucune tâche ne réécrit la ligne le
 * lendemain.
 */

const PERSON_SELECT = { id: true, firstName: true, lastName: true, email: true } as const;
const NAMED_SELECT = { ...PERSON_SELECT, civility: { select: { name: true } } } as const;
const MENTION_SELECT = { id: true, firstName: true, lastName: true } as const;

export const ANNOUNCEMENT_INCLUDE = {
    author: { select: PERSON_SELECT },
    withdrawnBy: { select: PERSON_SELECT },
    links: {
        orderBy: { id: 'asc' },
        select: {
            id: true,
            user: { select: { ...NAMED_SELECT, deletedAt: true } },
            order: {
                select: { id: true, deletedAt: true, aveugle: { select: NAMED_SELECT }, catalogue: { select: { title: true } } },
            },
            assignment: { select: { id: true, deletedAt: true, catalogue: { select: { title: true } } } },
            bill: { select: { id: true, deletedAt: true, isActive: true, client: { select: NAMED_SELECT } } },
        },
    },
    seen: { select: { userId: true, seenAt: true, user: { select: PERSON_SELECT } }, orderBy: { seenAt: 'asc' } },
    comments: {
        where: { deletedAt: null },
        select: {
            id: true,
            content: true,
            createdAt: true,
            editedAt: true,
            authorId: true,
            author: { select: PERSON_SELECT },
            mentions: { select: { user: { select: MENTION_SELECT } }, orderBy: { userId: 'asc' } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    },
    reactions: { select: { kind: true, userId: true, user: { select: PERSON_SELECT } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.AnnouncementInclude;

type AnnouncementRow = Prisma.AnnouncementGetPayload<{ include: typeof ANNOUNCEMENT_INCLUDE }>;
type LinkRow = AnnouncementRow['links'][number];

/** Le prénom et le nom, sans civilité — c'est un collègue, pas un destinataire. */
function person(user: { id: number; firstName: string | null; lastName: string | null; email: string | null } | null): AnnouncementPerson | null {
    if (!user) return null;
    const name = [user.firstName?.trim(), user.lastName?.trim()].filter(Boolean).join(' ') || user.email || 'Sans nom';
    return { id: user.id, name };
}

function href(kind: AnnouncementLinkKind, id: number): string {
    const model = { user: 'User', order: 'Orders', assignment: 'Assignment', bill: 'Bill' }[kind];
    return recordHref(model, String(id)) ?? '/admin';
}

function linkOf(row: LinkRow): AnnouncementLink | null {
    const make = (kind: AnnouncementLinkKind, id: number, detail: string | null, deleted: boolean): AnnouncementLink => ({
        kind,
        id,
        label: kind === 'user'
            ? detail || `${ANNOUNCEMENT_LINK_LABELS.user} #${id}`
            : `${ANNOUNCEMENT_LINK_LABELS[kind]} #${id}${detail ? ` — ${detail}` : ''}`,
        href: href(kind, id),
        deleted,
    });
    if (row.user) return make('user', row.user.id, getUserDisplayName(row.user), row.user.deletedAt !== null);
    if (row.order) {
        return make('order', row.order.id, getUserNameOnly(row.order.aveugle) || row.order.catalogue?.title || null, row.order.deletedAt !== null);
    }
    if (row.assignment) return make('assignment', row.assignment.id, row.assignment.catalogue?.title ?? null, row.assignment.deletedAt !== null);
    if (row.bill) {
        return make('bill', row.bill.id, getUserNameOnly(row.bill.client) || null, row.bill.deletedAt !== null || !row.bill.isActive);
    }
    return null;
}

/** Jour stocké à minuit UTC → 'YYYY-MM-DD', relu en UTC pour ne pas glisser d'un jour. */
const dayString = (date: Date | null): string | null => (date ? date.toISOString().slice(0, 10) : null);

export function canEditAnnouncement(me: CurrentUser, authorId: number | null): boolean {
    return isSuperAdmin(me.accessLevel) || (authorId !== null && authorId === me.id);
}

/** Des noms, « vous » en tête quand vous en êtes : on cherche d'abord si l'on y est. */
function namesWithYou(rows: { userId: number; user: Parameters<typeof person>[0] }[], me: CurrentUser): string[] {
    const mine = rows.some((row) => row.userId === me.id);
    const others = rows.filter((row) => row.userId !== me.id).map((row) => person(row.user)?.name ?? 'Sans nom');
    return mine ? ['vous', ...others] : others;
}

/** Les réactions regroupées par émoji, dans l'ordre fixe d'ANNOUNCEMENT_REACTIONS, celles que personne n'a données omises. */
function reactionsOf(row: AnnouncementRow, me: CurrentUser): AnnouncementReactionSummary[] {
    return ANNOUNCEMENT_REACTIONS.flatMap(({ kind }) => {
        const given = row.reactions.filter((reaction) => reaction.kind === kind);
        if (given.length === 0) return [];
        return [{ kind, count: given.length, names: namesWithYou(given, me), mine: given.some((r) => r.userId === me.id) }];
    });
}

/**
 * « Nouveau » se mesure à votre dernier « Vu » : ce qu'un autre a écrit depuis.
 * Vos propres commentaires ne le sont jamais — ils ne vous rouvrent rien.
 * « Vous mentionne » : l'auteur vous a choisi dans la liste « @ » (les lignes
 * AnnouncementCommentMention, que syncCommentMentions tient d'accord avec le
 * texte) — plus aucune devinette sur un prénom.
 */
function commentsOf(row: AnnouncementRow, me: CurrentUser): AnnouncementComment[] {
    const seenAt = row.seen.find((seen) => seen.userId === me.id)?.seenAt ?? null;
    const superAdmin = isSuperAdmin(me.accessLevel);
    return row.comments.map((comment) => {
        const mine = comment.authorId !== null && comment.authorId === me.id;
        return {
            id: comment.id,
            content: comment.content,
            author: person(comment.author),
            createdAt: comment.createdAt.toISOString(),
            editedAt: comment.editedAt?.toISOString() ?? null,
            mine,
            canDelete: mine || superAdmin,
            isNew: seenAt !== null && !mine && comment.createdAt > seenAt,
            mentions: comment.mentions.map(({ user }) => user),
            mentionsMe: !mine && comment.mentions.some((mention) => mention.user.id === me.id),
        };
    });
}

export function serializeAnnouncement(row: AnnouncementRow, me: CurrentUser, today = parisDayKey(new Date())): AnnouncementItem {
    const endsOn = dayString(row.endsOn);
    const comments = commentsOf(row, me);
    return {
        id: row.id,
        content: row.content,
        endsOn,
        past: row.withdrawnAt !== null || (endsOn !== null && endsOn < today),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
        author: person(row.author),
        withdrawnBy: person(row.withdrawnBy),
        links: row.links.map(linkOf).filter((link): link is AnnouncementLink => link !== null),
        seenByMe: row.seen.some((seen) => seen.userId === me.id),
        seenBy: namesWithYou(row.seen, me),
        canEdit: canEditAnnouncement(me, row.authorId),
        reactions: reactionsOf(row, me),
        comments,
        newComments: comments.filter((comment) => comment.isNew).length,
    };
}

/**
 * Dans votre « En cours » : pas encore vue par vous, ou commentée par un autre
 * depuis votre « Vu ». Le « Vu » reste posé (« Vu par » ne ment pas) ; c'est
 * la discussion qui la ramène, et un nouveau « Vu » la range de nouveau.
 */
export const isInMyCurrent = (item: AnnouncementItem): boolean => !item.seenByMe || item.newComments > 0;

// ── lecture ─────────────────────────────────────────────────────────────────

/** Minuit UTC du jour de Paris : la borne que `endsOn` (un jour à minuit UTC) compare. */
function todayStart(): Date {
    return toDayStart(parisDayKey(new Date()))!;
}

/** Ni retirée, ni arrivée au lendemain de son dernier jour. */
function currentWhere(): Prisma.AnnouncementWhereInput {
    return { withdrawnAt: null, OR: [{ endsOn: null }, { endsOn: { gte: todayStart() } }] };
}

function pastWhere(): Prisma.AnnouncementWhereInput {
    return { OR: [{ withdrawnAt: { not: null } }, { endsOn: { lt: todayStart() } }] };
}

/**
 * Plafond des annonces en cours lues d'un coup. Ce n'est pas une pagination :
 * un tableau qui en compte autant a cessé d'être un tableau d'annonces, et ce
 * plafond garde au moins la page légère le jour où cela arrive.
 */
export const CURRENT_ANNOUNCEMENTS_CAP = 200;

/**
 * « En cours » (pas encore vues par vous, ou commentées depuis votre « Vu ») ou
 * « Vues » (vues par vous, encore affichées pour les autres) : de la plus
 * récente à la plus ancienne.
 *
 * Le partage se fait après lecture, pas en SQL : « commentée depuis votre Vu »
 * compare deux colonnes de deux tables, que Prisma ne sait pas écrire, et les
 * annonces en cours tiennent toutes sous CURRENT_ANNOUNCEMENTS_CAP.
 */
export async function listCurrentAnnouncements(
    me: CurrentUser,
    state: 'en-cours' | 'vues',
): Promise<{ items: AnnouncementItem[]; total: number }> {
    const rows = await prisma.announcement.findMany({
        where: currentWhere(),
        include: ANNOUNCEMENT_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: CURRENT_ANNOUNCEMENTS_CAP,
    });
    const today = parisDayKey(new Date());
    const items = rows
        .map((row) => serializeAnnouncement(row, me, today))
        .filter((item) => isInMyCurrent(item) === (state === 'en-cours'));
    return { items, total: items.length };
}

/**
 * Plafond des annonces lues pour un dossier. Au-delà, le dossier n'a plus une
 * consigne en cours mais un fil, qui se lit sur /admin/annonces.
 */
export const LINKED_ANNOUNCEMENTS_CAP = 10;

/**
 * Les annonces en cours qui citent ce dossier (une fiche, une demande, une
 * attribution, une facture), de la plus récente à la plus ancienne — affichées
 * dans le dossier même (LinkedAnnouncements).
 *
 * Retirées en 2026-12-16 (« une annonce reste sur le tableau de bord »), puis
 * remises le 2026-12-17 : celui qui corrige la demande #14 ou encaisse une
 * cotisation ouvre le dossier par sa liste, pas par le tableau de bord, et
 * l'annonce qui le cite parle justement de lui. Le lien ne doit pas ne servir
 * qu'à naviguer dans un seul sens.
 *
 * « En cours » au sens de tous — ni retirée, ni passée — et non au vôtre : votre
 * « Vu » vous range l'annonce sur le tableau de bord, il ne rend pas
 * l'information fausse. Une annonce passée, elle, ne s'y montre plus : elle
 * ferait croire ouvert ce qui ne l'est plus.
 */
export async function listLinkedAnnouncements(
    me: CurrentUser,
    kind: AnnouncementLinkKind,
    id: number,
): Promise<AnnouncementItem[]> {
    const rows = await prisma.announcement.findMany({
        where: { AND: [currentWhere(), { links: { some: { [TARGET_COLUMN[kind]]: id } } }] },
        include: ANNOUNCEMENT_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: LINKED_ANNOUNCEMENTS_CAP,
    });
    const today = parisDayKey(new Date());
    return rows.map((row) => serializeAnnouncement(row, me, today));
}

/** « Passées », page par page, de la plus récente à la plus ancienne. */
export async function listPastAnnouncements(
    me: CurrentUser,
    page: number,
    limit: number,
): Promise<{ items: AnnouncementItem[]; total: number }> {
    const where = pastWhere();
    const [rows, total] = await Promise.all([
        prisma.announcement.findMany({
            where,
            include: ANNOUNCEMENT_INCLUDE,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.announcement.count({ where }),
    ]);
    const today = parisDayKey(new Date());
    return { items: rows.map((row) => serializeAnnouncement(row, me, today)), total };
}

// ── validation ──────────────────────────────────────────────────────────────

type LinkTarget = { kind: AnnouncementLinkKind; id: number };

export type AnnouncementValidation =
    | { ok: true; data: { content: string; endsOn: Date | null; links: LinkTarget[] } }
    | { ok: false; status: number; error: string };

const LINK_KINDS = Object.keys(ANNOUNCEMENT_LINK_LABELS) as AnnouncementLinkKind[];

/**
 * Un lien doit viser une ligne qui existe et n'est pas supprimée : une annonce
 * qui citerait une demande supprimée ne mènerait nulle part. (Si elle l'est
 * après coup, le lien reste, barré — c'est `deleted` dans AnnouncementLink.)
 */
async function linkTargetExists(kind: AnnouncementLinkKind, id: number): Promise<boolean> {
    switch (kind) {
        case 'user':
            return (await prisma.user.count({ where: { id } })) > 0;
        case 'order':
            return (await prisma.orders.count({ where: { id } })) > 0;
        case 'assignment':
            return (await prisma.assignment.count({ where: { id } })) > 0;
        case 'bill':
            return (await prisma.bill.count({ where: { id, isActive: true, deletedAt: null } })) > 0;
    }
}

const NOT_FOUND_LINK: Record<AnnouncementLinkKind, (id: number) => string> = {
    user: () => 'Une des fiches citées est introuvable.',
    order: (id) => `Aucune demande ne porte le numéro ${id}.`,
    assignment: (id) => `Aucune attribution ne porte le numéro ${id}.`,
    bill: (id) => `Aucune facture ne porte le numéro ${id}.`,
};

/** Lit et vérifie le corps d'un POST ou d'un PATCH complet. */
export async function validateAnnouncementInput(body: unknown): Promise<AnnouncementValidation> {
    const input = (body ?? {}) as Partial<AnnouncementInput>;
    const content = typeof input.content === 'string' ? input.content.trim() : '';
    if (!content) return { ok: false, status: 400, error: 'L’annonce est vide.' };
    if (content.length > ANNOUNCEMENT_MAX_LENGTH) {
        return { ok: false, status: 400, error: `Une annonce tient en ${ANNOUNCEMENT_MAX_LENGTH} caractères au plus.` };
    }

    let endsOn: Date | null = null;
    if (input.endsOn !== null && input.endsOn !== undefined && input.endsOn !== '') {
        endsOn = typeof input.endsOn === 'string' ? toDayStart(input.endsOn) : null;
        if (!endsOn) return { ok: false, status: 400, error: 'La date de fin est invalide.' };
        // Un dernier jour déjà passé enverrait l'annonce droit dans « Passées » : personne ne la verrait.
        if (endsOn < todayStart()) return { ok: false, status: 400, error: 'Le dernier jour est déjà passé : choisissez aujourd’hui ou plus tard.' };
    }

    const raw = input.links ?? [];
    if (!Array.isArray(raw)) return { ok: false, status: 400, error: 'Les liens de l’annonce sont invalides.' };
    const links: LinkTarget[] = [];
    const seen = new Set<string>();
    for (const link of raw) {
        const kind = (link as Partial<LinkTarget>)?.kind;
        const id = Number((link as Partial<LinkTarget>)?.id);
        if (!LINK_KINDS.includes(kind as AnnouncementLinkKind) || !Number.isInteger(id) || id <= 0) {
            return { ok: false, status: 400, error: 'Un des liens de l’annonce est invalide.' };
        }
        const key = `${kind}:${id}`;
        if (seen.has(key)) continue; // la même cible donnée deux fois : une seule ligne
        seen.add(key);
        links.push({ kind: kind as AnnouncementLinkKind, id });
    }
    if (links.length > ANNOUNCEMENT_MAX_LINKS) {
        return { ok: false, status: 400, error: `Une annonce est liée à ${ANNOUNCEMENT_MAX_LINKS} fiches, demandes, attributions ou factures au plus.` };
    }
    for (const link of links) {
        if (!(await linkTargetExists(link.kind, link.id))) return { ok: false, status: 400, error: NOT_FOUND_LINK[link.kind](link.id) };
    }

    return { ok: true, data: { content, endsOn, links } };
}

// ── écriture des liens ──────────────────────────────────────────────────────

const TARGET_COLUMN: Record<AnnouncementLinkKind, 'userId' | 'orderId' | 'assignmentId' | 'billId'> = {
    user: 'userId',
    order: 'orderId',
    assignment: 'assignmentId',
    bill: 'billId',
};

/**
 * Les liens d'une annonce sont un champ de l'annonce (OWNED_COLLECTIONS) : seuls
 * ceux qu'on a ajoutés ou retirés s'écrivent, jamais tout le jeu effacé puis
 * recréé — le journal ne rapporte que ce qu'on lui donne
 * (.claude/rules/audit-trail.md). Par les délégués, pas en écriture imbriquée,
 * que l'extension d'audit ne voit pas.
 */
export async function syncAnnouncementLinks(announcementId: number, wanted: LinkTarget[]): Promise<void> {
    const stored = await prisma.announcementLink.findMany({
        where: { announcementId },
        select: { id: true, userId: true, orderId: true, assignmentId: true, billId: true },
    });
    const keyOf = (row: (typeof stored)[number]) => {
        for (const kind of LINK_KINDS) {
            const id = row[TARGET_COLUMN[kind]];
            if (id !== null) return `${kind}:${id}`;
        }
        return '';
    };
    const wantedKeys = new Set(wanted.map((link) => `${link.kind}:${link.id}`));
    const storedKeys = new Set(stored.map(keyOf));

    const removed = stored.filter((row) => !wantedKeys.has(keyOf(row))).map((row) => row.id);
    if (removed.length > 0) await prisma.announcementLink.deleteMany({ where: { id: { in: removed } } });

    const added = wanted.filter((link) => !storedKeys.has(`${link.kind}:${link.id}`));
    if (added.length > 0) {
        await prisma.announcementLink.createMany({
            data: added.map((link) => ({ announcementId, [TARGET_COLUMN[link.kind]]: link.id })),
        });
    }
}

// ── commentaires ────────────────────────────────────────────────────────────

/**
 * `mentions` : les permanents choisis dans la liste « @ », par id. Absent
 * (null), une correction garde ceux que le commentaire avait déjà.
 */
export type CommentValidation =
    | { ok: true; content: string; mentions: number[] | null }
    | { ok: false; status: number; error: string };

export function validateCommentInput(body: unknown): CommentValidation {
    const raw = (body as { content?: unknown } | null)?.content;
    if (typeof raw !== 'string') return { ok: false, status: 400, error: 'Le commentaire est vide.' };
    const content = raw.trim();
    if (!content) return { ok: false, status: 400, error: 'Le commentaire est vide.' };
    if (content.length > ANNOUNCEMENT_COMMENT_MAX_LENGTH) {
        return { ok: false, status: 400, error: `Un commentaire tient en ${ANNOUNCEMENT_COMMENT_MAX_LENGTH} caractères au plus.` };
    }
    const rawMentions = (body as { mentions?: unknown }).mentions;
    if (rawMentions === undefined || rawMentions === null) return { ok: true, content, mentions: null };
    if (!Array.isArray(rawMentions) || !rawMentions.every((id) => Number.isSafeInteger(id) && id > 0)) {
        return { ok: false, status: 400, error: 'Requête invalide' };
    }
    const mentions = [...new Set(rawMentions as number[])];
    if (mentions.length > ANNOUNCEMENT_COMMENT_MAX_MENTIONS) {
        return { ok: false, status: 400, error: `Un commentaire cite ${ANNOUNCEMENT_COMMENT_MAX_MENTIONS} personnes au plus.` };
    }
    return { ok: true, content, mentions };
}

const PERMANENT_LEVELS: AccessLevel[] = ['admin', 'super_admin'];

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Met les mentions d'un commentaire d'accord avec son texte : un id demandé
 * n'est gardé que s'il désigne un permanent (pas l'auteur lui-même) et que son
 * « @Prénom » est bien dans le texte (findMentions, le même test que la carte).
 * Synchronisées, jamais remplacées en bloc — ce que la correction ne touche pas
 * reste tel quel. `wanted` null : celles du commentaire, revérifiées contre le
 * nouveau texte. À appeler dans la transaction qui écrit le commentaire.
 */
export async function syncCommentMentions(
    tx: TransactionClient,
    comment: { id: number; authorId: number | null; content: string },
    wanted: number[] | null,
): Promise<void> {
    const existing = (await tx.announcementCommentMention.findMany({ where: { commentId: comment.id }, select: { userId: true } }))
        .map((row) => row.userId);
    const ids = (wanted ?? existing).filter((id) => id !== comment.authorId);
    const people = ids.length === 0
        ? []
        : await tx.user.findMany({ where: { id: { in: ids }, accessLevel: { in: PERMANENT_LEVELS } }, select: MENTION_SELECT });
    const keep = new Set(findMentions(comment.content, people).map((mention) => mention.id));
    const gone = existing.filter((id) => !keep.has(id));
    const added = [...keep].filter((id) => !existing.includes(id));
    if (gone.length > 0) await tx.announcementCommentMention.deleteMany({ where: { commentId: comment.id, userId: { in: gone } } });
    if (added.length > 0) await tx.announcementCommentMention.createMany({ data: added.map((userId) => ({ commentId: comment.id, userId })) });
}

/**
 * La liste « @ » : les permanents (accès Permanent ou Super Admin), vous
 * excepté, par prénom puis nom. Le libellé inséré est le prénom, ou « Prénom
 * Nom » quand un autre permanent porte le même prénom.
 */
export async function listMentionCandidates(me: CurrentUser): Promise<MentionCandidate[]> {
    const rows = await prisma.user.findMany({
        where: { accessLevel: { in: PERMANENT_LEVELS } },
        select: MENTION_SELECT,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
    });
    const firstKey = (row: MentionPerson) => row.firstName?.trim().toLowerCase() ?? '';
    const sharedFirst = new Map<string, number>();
    for (const row of rows) sharedFirst.set(firstKey(row), (sharedFirst.get(firstKey(row)) ?? 0) + 1);
    return rows
        .filter((row) => row.id !== me.id)
        .flatMap((row) => {
            const labels = mentionLabels(row);
            if (labels.length === 0) return [];
            const shared = (sharedFirst.get(firstKey(row)) ?? 0) > 1;
            return [{ ...row, name: person({ ...row, email: null })!.name, label: shared ? labels[0] : labels[labels.length - 1] }];
        });
}

/** Passée, une annonce se relit mais ne se discute plus : ni nouveau commentaire, ni correction. */
export const PAST_ANNOUNCEMENT_COMMENT_ERROR = 'Cette annonce est passée : elle ne reçoit plus de commentaires.';

export function isAnnouncementPast(row: { withdrawnAt: Date | null; endsOn: Date | null }, today = parisDayKey(new Date())): boolean {
    const endsOn = dayString(row.endsOn);
    return row.withdrawnAt !== null || (endsOn !== null && endsOn < today);
}
