// app/api/annonces/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { parseLimitParam, parsePageParam } from '@/lib/pagination';
import {
    ANNOUNCEMENT_INCLUDE,
    listCurrentAnnouncements,
    listLinkedAnnouncements,
    listPastAnnouncements,
    serializeAnnouncement,
    syncAnnouncementLinks,
    validateAnnouncementInput,
} from '@/lib/annonces/annonces';
import type { AnnouncementLinkKind } from '@/lib/annonces/types';

/** Le paramètre qui demande les annonces d'un dossier, par type de dossier. */
const LINK_PARAM: Record<AnnouncementLinkKind, string> = {
    user: 'userId',
    order: 'orderId',
    assignment: 'assignmentId',
    bill: 'billId',
};

/**
 * GET /api/annonces?etat=en-cours|vues|passees&page=&limit=
 *   « En cours » et « Vues » arrivent d'un coup, propres à qui les demande ;
 *   « Passées », page par page, les mêmes pour tous (lib/annonces/annonces.ts).
 * GET /api/annonces?orderId=|assignmentId=|billId=|userId=
 *   Les annonces en cours (pour tous) qui citent ce dossier — affichées dans le dossier.
 * POST /api/annonces — { content, endsOn, links }
 */
export const GET = withAdmin(async (req, { me }) => {
    const sp = req.nextUrl.searchParams;
    for (const [kind, param] of Object.entries(LINK_PARAM) as [AnnouncementLinkKind, string][]) {
        const raw = sp.get(param);
        if (raw === null) continue;
        const id = Number(raw);
        if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
        const items = await listLinkedAnnouncements(me, kind, id);
        return NextResponse.json({ items, total: items.length });
    }
    const etat = sp.get('etat');
    if (etat === 'passees') {
        const page = parsePageParam(sp.get('page'));
        const limit = parseLimitParam(sp.get('limit'), 24);
        const { items, total } = await listPastAnnouncements(me, page, limit);
        return NextResponse.json({ items, total, page, limit });
    }
    const { items, total } = await listCurrentAnnouncements(me, etat === 'vues' ? 'vues' : 'en-cours');
    return NextResponse.json({ items, total });
});

export const POST = withAdmin(async (req, { me }) => {
    let body: unknown;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }
    const checked = await validateAnnouncementInput(body);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: checked.status });

    const { links, ...data } = checked.data;
    const created = await prisma.announcement.create({ data: { ...data, authorId: me.id }, select: { id: true } });
    await syncAnnouncementLinks(created.id, links);
    const row = await prisma.announcement.findUniqueOrThrow({ where: { id: created.id }, include: ANNOUNCEMENT_INCLUDE });
    return NextResponse.json(serializeAnnouncement(row, me), { status: 201 });
});
