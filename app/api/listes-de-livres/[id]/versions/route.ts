import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth/guards';
import { invalidIdResponse, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import { getUserNameOnly } from '@/lib/users/displayName';
import { buildListSnapshot, sameSnapshot } from '@/lib/books/listVersionSnapshot';
import {
    LIST_VERSION_NOTE_MAX_LENGTH,
    type ListVersionSnapshot,
    type ListVersionSummary,
    type ListVersionsResponse,
} from '@/lib/books/listVersions';

const summarySelect = {
    id: true,
    number: true,
    createdAt: true,
    note: true,
    finalizedBy: { select: { firstName: true, lastName: true, email: true } },
} satisfies Prisma.BookListVersionSelect;

type SummaryRow = Prisma.BookListVersionGetPayload<{ select: typeof summarySelect }>;

const toSummary = (row: SummaryRow): ListVersionSummary => ({
    id: row.id,
    number: row.number,
    createdAt: row.createdAt.toISOString(),
    note: row.note,
    finalizedBy: row.finalizedBy ? getUserNameOnly(row.finalizedBy) || row.finalizedBy.email || null : null,
});

/**
 * Les versions finalisées d'une liste, la plus récente en premier, et si la
 * liste imprimée aujourd'hui diffère de la dernière — sa liste, une fiche ou la
 * mise en page commune ont pu changer depuis (lib/books/listVersions.ts).
 */
export const GET = withAdmin(async (_req, { params }) => {
    const listId = parseRecordId((await params)?.id);
    if (listId === null) return invalidIdResponse();

    const rows = await prisma.bookListVersion.findMany({
        // Une version supprimée est masquée, pas effacée (« Supprimer cette version »).
        where: { coupsDeCoeurId: listId, deletedAt: null },
        orderBy: { number: 'desc' },
        select: summarySelect,
    });

    // Ce qui a changé, séparément : « Imprimer » le dit (« la mise en page
    // commune a changé »), et c'est ce qui fait choisir la bonne version.
    let changes: ListVersionsResponse['changes'] = { list: false, layout: false };
    if (rows.length > 0) {
        const [latest, current] = await Promise.all([
            prisma.bookListVersion.findUnique({ where: { id: rows[0].id }, select: { snapshot: true } }),
            buildListSnapshot(listId),
        ]);
        const kept = latest?.snapshot as Partial<ListVersionSnapshot> | null | undefined;
        if (current) {
            changes = { list: !sameSnapshot(kept?.list, current.list), layout: !sameSnapshot(kept?.layout, current.layout) };
        }
    }

    const body: ListVersionsResponse = {
        versions: rows.map(toSummary),
        changes,
        changedSinceLast: changes.list || changes.layout,
    };
    return NextResponse.json(body);
});

/**
 * « Finaliser la liste… » : garde la liste enregistrée, telle qu'elle
 * s'imprime maintenant. Append-only : une version n'est jamais modifiée ni
 * supprimée. Le site public n'en lit rien, d'où aucune invalidation.
 */
export const POST = withAdmin(async (req, { params, me }) => {
    const listId = parseRecordId((await params)?.id);
    if (listId === null) return invalidIdResponse();

    const body = await req.json().catch(() => null);
    const rawNote = body?.note;
    if (rawNote !== undefined && rawNote !== null && typeof rawNote !== 'string') {
        return NextResponse.json({ error: 'Note invalide' }, { status: 400 });
    }
    const note = typeof rawNote === 'string' ? rawNote.trim() || null : null;
    if (note && note.length > LIST_VERSION_NOTE_MAX_LENGTH) {
        return NextResponse.json(
            { error: `La note ne peut pas dépasser ${LIST_VERSION_NOTE_MAX_LENGTH} caractères.` },
            { status: 400 },
        );
    }

    const snapshot = await buildListSnapshot(listId);
    if (!snapshot) return notFoundResponse('Cette liste de livres n’existe plus.');

    // Une version identique à la dernière ne garde rien de plus : l'éditeur
    // grise « Finaliser la liste… », et la route refuse quand même — deux
    // onglets, ou un menu ouvert avant le dernier enregistrement.
    const latest = await prisma.bookListVersion.findFirst({
        where: { coupsDeCoeurId: listId, deletedAt: null },
        orderBy: { number: 'desc' },
        select: { number: true, snapshot: true },
    });
    if (latest && sameSnapshot(latest.snapshot, snapshot)) {
        return NextResponse.json(
            { error: `Rien n’a changé depuis la version ${latest.number} : il n’y a pas de nouvelle version à garder.` },
            { status: 409 },
        );
    }

    // Le numéro suit le plus haut déjà donné, versions supprimées comprises :
    // un numéro n'est jamais réutilisé. Deux finalisations au même instant
    // visent le même numéro ; l'index unique (coupsDeCoeurId, number) refuse la
    // seconde, qui reprend avec le suivant.
    for (let attempt = 0; ; attempt++) {
        const last = await prisma.bookListVersion.aggregate({
            where: { coupsDeCoeurId: listId },
            _max: { number: true },
        });
        try {
            const row = await prisma.bookListVersion.create({
                data: {
                    coupsDeCoeurId: listId,
                    number: (last._max.number ?? 0) + 1,
                    title: snapshot.list.title,
                    note,
                    snapshot: snapshot as unknown as Prisma.InputJsonValue,
                    finalizedById: me.id,
                },
                select: summarySelect,
            });
            return NextResponse.json(toSummary(row), { status: 201 });
        } catch (error) {
            const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
            if (!duplicate || attempt >= 2) throw error;
        }
    }
});
