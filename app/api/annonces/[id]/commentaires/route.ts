// app/api/annonces/[id]/commentaires/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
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

const GONE = 'Cette annonce est introuvable.';

/**
 * POST /api/annonces/[id]/commentaires — { content, mentions? }
 *   Commenter : tout permanent, sur une annonce en cours (passée, elle se relit
 *   mais ne se discute plus). Rend l'annonce à jour, que la carte remplace.
 *
 * Une liste plate : on répond à quelqu'un en le choisissant dans la liste
 * « @ » (`mentions`, des ids de permanents, vérifiés par syncCommentMentions).
 * Pas de notification ni de courriel ; c'est la carte qui revient dans « En
 * cours » chez ceux qui l'avaient vue (lib/annonces/annonces.ts, isInMyCurrent),
 * et qui dit « vous mentionne » à ceux qu'on a choisis.
 * Le commentaire passe au journal (AnnouncementComment est dans AUDITED_MODELS).
 */
export const POST = withAdmin(async (req, { me, params }) => {
    const id = parseRecordId((await params!).id);
    if (id === null) return invalidIdResponse();

    let body: unknown;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }
    const checked = validateCommentInput(body);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: checked.status });

    const announcement = await prisma.announcement.findUnique({ where: { id }, select: { withdrawnAt: true, endsOn: true } });
    if (!announcement) return notFoundResponse(GONE);
    if (isAnnouncementPast(announcement)) return NextResponse.json({ error: PAST_ANNOUNCEMENT_COMMENT_ERROR }, { status: 409 });

    await prisma.$transaction(async (tx) => {
        const comment = await tx.announcementComment.create({
            data: { announcementId: id, authorId: me.id, content: checked.content },
            select: { id: true, authorId: true, content: true },
        });
        await syncCommentMentions(tx, comment, checked.mentions ?? []);
    });

    const row = await prisma.announcement.findUniqueOrThrow({ where: { id }, include: ANNOUNCEMENT_INCLUDE });
    return NextResponse.json(serializeAnnouncement(row, me), { status: 201 });
});
