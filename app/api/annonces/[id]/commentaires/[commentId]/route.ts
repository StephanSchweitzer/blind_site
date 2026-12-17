// app/api/annonces/[id]/commentaires/[commentId]/route.ts
import { NextResponse } from 'next/server';
import { isSuperAdmin, withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { invalidIdResponse, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import {
    ANNOUNCEMENT_INCLUDE,
    isAnnouncementPast,
    PAST_ANNOUNCEMENT_COMMENT_ERROR,
    serializeAnnouncement,
    syncCommentMentions,
    validateCommentInput,
} from '@/lib/annonces/annonces';

const GONE = 'Ce commentaire est introuvable.';

/** Le commentaire, s'il est bien sous cette annonce et pas déjà supprimé. */
async function findComment(announcementId: number, commentId: number) {
    return prisma.announcementComment.findFirst({
        where: { id: commentId, announcementId, deletedAt: null },
        select: { id: true, authorId: true, announcement: { select: { withdrawnAt: true, endsOn: true } } },
    });
}

async function ids(params: Promise<Record<string, string>> | undefined) {
    const raw = await params!;
    return { id: parseRecordId(raw.id), commentId: parseRecordId(raw.commentId) };
}

async function respond(announcementId: number, me: Parameters<typeof serializeAnnouncement>[1]) {
    const row = await prisma.announcement.findUniqueOrThrow({ where: { id: announcementId }, include: ANNOUNCEMENT_INCLUDE });
    return NextResponse.json(serializeAnnouncement(row, me));
}

/**
 * PATCH /api/annonces/[id]/commentaires/[commentId] — { content, mentions? }
 *   Corriger SON commentaire, sur une annonce en cours. Les mots d'un collègue
 *   restent les siens : un super admin peut supprimer un commentaire, pas le
 *   réécrire. Les mentions suivent le texte : celle dont le « @Prénom » a été
 *   effacé s'en va (syncCommentMentions) ; sans `mentions`, celles d'avant sont
 *   revérifiées contre le nouveau texte.
 */
export const PATCH = withAdmin(async (req, { me, params }) => {
    const { id, commentId } = await ids(params);
    if (id === null || commentId === null) return invalidIdResponse();

    let body: unknown;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }
    const checked = validateCommentInput(body);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: checked.status });

    const comment = await findComment(id, commentId);
    if (!comment) return notFoundResponse(GONE);
    if (comment.authorId !== me.id) {
        return NextResponse.json({ error: 'Seul son auteur peut modifier ce commentaire.' }, { status: 403 });
    }
    if (isAnnouncementPast(comment.announcement)) return NextResponse.json({ error: PAST_ANNOUNCEMENT_COMMENT_ERROR }, { status: 409 });

    await prisma.$transaction(async (tx) => {
        const updated = await tx.announcementComment.update({
            where: { id: commentId },
            data: { content: checked.content, editedAt: new Date() },
            select: { id: true, authorId: true, content: true },
        });
        await syncCommentMentions(tx, updated, checked.mentions);
    });
    return respond(id, me);
});

/**
 * DELETE /api/annonces/[id]/commentaires/[commentId]
 *   Supprimer : son auteur, ou un super admin — aussi sous une annonce passée.
 *   Le commentaire est seulement masqué (`deletedAt`) : le journal des
 *   modifications garde ce qui avait été écrit.
 */
export const DELETE = withAdmin(async (_req, { me, params }) => {
    const { id, commentId } = await ids(params);
    if (id === null || commentId === null) return invalidIdResponse();

    const comment = await findComment(id, commentId);
    if (!comment) return notFoundResponse(GONE);
    if (comment.authorId !== me.id && !isSuperAdmin(me.accessLevel)) {
        return NextResponse.json({ error: 'Seuls son auteur et les Super Admins peuvent supprimer ce commentaire.' }, { status: 403 });
    }

    await prisma.announcementComment.update({ where: { id: commentId }, data: { deletedAt: new Date(), deletedById: me.id } });
    return respond(id, me);
});
