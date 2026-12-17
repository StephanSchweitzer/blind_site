// app/api/annonces/[id]/reactions/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { invalidIdResponse, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import { ANNOUNCEMENT_INCLUDE, serializeAnnouncement } from '@/lib/annonces/annonces';
import { ANNOUNCEMENT_REACTIONS, type AnnouncementReactionKind } from '@/lib/annonces/types';

const GONE = 'Cette annonce est introuvable.';
const KINDS = new Set<string>(ANNOUNCEMENT_REACTIONS.map((reaction) => reaction.kind));

/**
 * PUT /api/annonces/[id]/reactions — { kind, on: true | false }
 *   Donner ou retirer SA réaction : tout permanent, sur toute annonce, en cours
 *   ou passée. Rend l'annonce à jour, que la carte remplace sans recharger le tableau.
 *
 * L'état voulu plutôt qu'une bascule : deux clics rapprochés, ou deux onglets,
 * aboutissent au même état au lieu de s'annuler. Donner une réaction déjà
 * donnée, ou retirer une absente, ne change rien et ne fait pas d'erreur.
 *
 * Réagir ne touche pas à l'annonce elle-même (ni `updatedAt`, ni « Vu ») et
 * n'écrit rien au journal : AnnouncementReaction n'est pas dans AUDITED_MODELS.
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
    const kind = body.kind;
    if (typeof kind !== 'string' || !KINDS.has(kind) || typeof body.on !== 'boolean') {
        return NextResponse.json({ error: 'Réaction invalide' }, { status: 400 });
    }

    if ((await prisma.announcement.count({ where: { id } })) === 0) return notFoundResponse(GONE);

    const key = { announcementId: id, userId: me.id, kind: kind as AnnouncementReactionKind };
    if (body.on) {
        await prisma.announcementReaction.upsert({ where: { announcementId_userId_kind: key }, create: key, update: {} });
    } else {
        await prisma.announcementReaction.deleteMany({ where: key });
    }

    const row = await prisma.announcement.findUnique({ where: { id }, include: ANNOUNCEMENT_INCLUDE });
    if (!row) return notFoundResponse(GONE);
    return NextResponse.json(serializeAnnouncement(row, me));
});
