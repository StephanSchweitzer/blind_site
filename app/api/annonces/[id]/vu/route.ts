// app/api/annonces/[id]/vu/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { invalidIdResponse, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import { ANNOUNCEMENT_INCLUDE, serializeAnnouncement } from '@/lib/annonces/annonces';

const GONE = 'Cette annonce est introuvable.';

/**
 * PUT /api/annonces/[id]/vu — { on: true | false }
 *   « Vu » ou « Remettre en cours », pour soi seul : tout permanent. Rend
 *   l'annonce à jour.
 *
 * Seul ce clic compte : afficher le tableau de bord ne marque rien, la section
 * pouvant être repliée, et « Vu par » ne vaut que si chacun l'a dit.
 *
 * L'état voulu plutôt qu'une bascule : deux clics, ou deux onglets, aboutissent
 * au même état — à l'heure du « Vu » près, que chaque clic avance. Ni journal (AnnouncementSeen n'est pas dans AUDITED_MODELS) ni
 * `updatedAt` de l'annonce touché.
 */
export const PUT = withAdmin(async (req, { me, params }) => {
    const id = parseRecordId((await params!).id);
    if (id === null) return invalidIdResponse();

    let body: Record<string, unknown>;
    try {
        body = (await req.json()) ?? {};
    } catch {
        return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }
    if (typeof body.on !== 'boolean') return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });

    if ((await prisma.announcement.count({ where: { id } })) === 0) return notFoundResponse(GONE);

    const key = { announcementId: id, userId: me.id };
    if (body.on) {
        // Un nouveau « Vu » avance l'heure : les commentaires lus jusque-là cessent
        // d'être nouveaux, et l'annonce quitte de nouveau « En cours ».
        await prisma.announcementSeen.upsert({ where: { announcementId_userId: key }, create: key, update: { seenAt: new Date() } });
    } else {
        await prisma.announcementSeen.deleteMany({ where: key });
    }

    const row = await prisma.announcement.findUniqueOrThrow({ where: { id }, include: ANNOUNCEMENT_INCLUDE });
    return NextResponse.json(serializeAnnouncement(row, me));
});
