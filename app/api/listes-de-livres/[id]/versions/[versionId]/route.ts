import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth/guards';
import { invalidIdResponse, notFoundResponse, parseRecordId } from '@/lib/api-errors';

const NOT_FOUND = 'Cette version est introuvable.';

async function ids(params: Promise<Record<string, string>> | undefined) {
    const resolved = await params;
    return { listId: parseRecordId(resolved?.id), versionId: parseRecordId(resolved?.versionId) };
}

/** Le contenu d'une version finalisée, pour la réimprimer (lib/books/listVersions.ts). */
export const GET = withAdmin(async (_req, { params }) => {
    const { listId, versionId } = await ids(params);
    if (listId === null || versionId === null) return invalidIdResponse();

    const version = await prisma.bookListVersion.findFirst({
        where: { id: versionId, coupsDeCoeurId: listId, deletedAt: null },
        select: { snapshot: true },
    });
    if (!version) return notFoundResponse(NOT_FOUND);
    return NextResponse.json(version.snapshot);
});

/**
 * « Supprimer cette version » : la masque, sans l'effacer. Les versions sont la
 * trace de ce qui a été présenté à l'administration ; une version finalisée par
 * erreur disparaît de l'historique, mais sa ligne reste, avec qui l'a supprimée
 * et quand, et son numéro n'est pas réutilisé. Seule écriture après la création.
 */
export const DELETE = withAdmin(async (_req, { params, me }) => {
    const { listId, versionId } = await ids(params);
    if (listId === null || versionId === null) return invalidIdResponse();

    const { count } = await prisma.bookListVersion.updateMany({
        where: { id: versionId, coupsDeCoeurId: listId, deletedAt: null },
        data: { deletedAt: new Date(), deletedById: me.id },
    });
    if (count === 0) return notFoundResponse(NOT_FOUND);
    return NextResponse.json({ ok: true });
});
