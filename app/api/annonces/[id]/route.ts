// app/api/annonces/[id]/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { invalidIdResponse, isRecordNotFound, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import {
    ANNOUNCEMENT_INCLUDE,
    canEditAnnouncement,
    serializeAnnouncement,
    syncAnnouncementLinks,
    validateAnnouncementInput,
} from '@/lib/annonces/annonces';

const GONE = 'Cette annonce est introuvable.';
const NOT_YOURS = 'Seuls son auteur et un super admin peuvent modifier, retirer ou remettre cette annonce.';

/**
 * PATCH /api/annonces/[id]
 *   { withdrawn: true | false } — retirer pour tous, ou remettre.
 *   { content, endsOn, links } — réécrire l'annonce.
 * Les deux : son auteur ou un super admin. « Vu » est ailleurs (…/vu), propre à
 * chacun. Les deux formes ne se mélangent pas : un corps qui porte `withdrawn`
 * ne change que cela.
 *
 * Pas de DELETE : une annonce ne se supprime pas. Retirée ou arrivée au bout de
 * son dernier jour, elle reste dans « Passées », où l'équipe la relit comme
 * mémoire de ce qui a été annoncé.
 */
export const PATCH = withAdmin(async (req, { me, params }) => {
    const id = parseRecordId((await params!).id);
    if (id === null) return invalidIdResponse();

    let body: Record<string, unknown>;
    try {
        body = (await req.json()) ?? {};
    } catch {
        return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }

    const existing = await prisma.announcement.findUnique({ where: { id }, select: { authorId: true, withdrawnAt: true } });
    if (!existing) return notFoundResponse(GONE);
    if (!canEditAnnouncement(me, existing.authorId)) return NextResponse.json({ error: NOT_YOURS }, { status: 403 });

    if (typeof body.withdrawn === 'boolean') {
        const withdrawn = body.withdrawn;
        // Déjà dans l'état demandé (deux onglets) : rien à écrire, donc rien au journal.
        if (withdrawn !== (existing.withdrawnAt !== null)) {
            await prisma.announcement.update({
                where: { id },
                data: withdrawn ? { withdrawnAt: new Date(), withdrawnById: me.id } : { withdrawnAt: null, withdrawnById: null },
            });
        }
        const row = await prisma.announcement.findUniqueOrThrow({ where: { id }, include: ANNOUNCEMENT_INCLUDE });
        return NextResponse.json(serializeAnnouncement(row, me));
    }

    const checked = await validateAnnouncementInput(body);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: checked.status });
    const { links, ...data } = checked.data;
    try {
        await prisma.announcement.update({ where: { id }, data });
        await syncAnnouncementLinks(id, links);
        const row = await prisma.announcement.findUniqueOrThrow({ where: { id }, include: ANNOUNCEMENT_INCLUDE });
        return NextResponse.json(serializeAnnouncement(row, me));
    } catch (error) {
        if (isRecordNotFound(error)) return notFoundResponse(GONE);
        throw error;
    }
});
