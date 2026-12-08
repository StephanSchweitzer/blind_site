import 'server-only';

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getUserDisplayName } from '@/lib/users/displayName';

/**
 * Annuler une fusion manuelle.
 *
 * ## Pourquoi seulement les fusions manuelles
 *
 * Une fusion « manuelle » est un couple que le permanent a formé lui-même :
 * « Fusionner deux livres », ou « Pas le bon livre ? » sur une carte de la file.
 * Rien ne l'a vérifié avant lui, et une erreur de recherche (deux tomes, deux
 * traductions) se fusionne aussi facilement qu'un vrai doublon. Les couples
 * proposés par l'import restent comme avant — fiche absorbée effacée — sur
 * décision de Stephan (2026-12-07).
 *
 * ## Ce qui rend l'annulation possible
 *
 *  1. La fiche absorbée n'est plus effacée mais supprimée en douceur
 *     (`deletedAt`) : ses propres valeurs — titre, ISBN, dossier audio — restent
 *     dans sa ligne, et ce sont elles qu'on lui rend.
 *  2. La fusion note, dans `BookMergeEvent.snapshot.undo`, ce qu'elle a
 *     déplacé : quelles demandes et attributions, quels genres et listes, quelles
 *     pistes de corbeille, et les valeurs de la fiche conservée AVANT qu'on y
 *     reporte des champs. Après coup, plus rien ne dirait quelle demande venait
 *     de quelle fiche.
 *
 * L'annulation, elle, est un BookReviewEvent `UNDO_FUSION` : BookMergeEvent est
 * en ajout seul, on ne le marque pas « annulé ».
 *
 * ## Ce que l'annulation ne défait pas
 *
 * Ce qui s'est passé APRÈS la fusion reste à sa place : une demande créée
 * depuis sur la fiche conservée y reste, un champ modifié depuis à la main
 * n'est pas écrasé (il est seulement nommé dans le message).
 */

/** Champs qu'une fusion peut reprendre de la fiche absorbée — voir OVERRIDABLE_FIELDS. */
export const UNDOABLE_FIELDS = [
    'title',
    'author',
    'subtitle',
    'publishedDate',
    'isbn',
    'publisher',
    'pageCount',
    'description',
] as const;

export type UndoableField = (typeof UNDOABLE_FIELDS)[number];

/** Libellés de la carte de comparaison, pour nommer un champ laissé tel quel. */
export const UNDOABLE_FIELD_LABELS: Record<UndoableField, string> = {
    title: 'Titre',
    author: 'Auteur',
    subtitle: 'Sous-titre',
    publishedDate: 'Date de publication',
    isbn: 'ISBN',
    publisher: 'Éditeur',
    pageCount: 'Pages',
    description: 'Description',
};

/** Ce qu'une fusion manuelle écrit pour pouvoir être défaite. Version 1. */
export interface FusionUndoRecord {
    version: 1;
    /** La fiche conservée avant la fusion — seulement ce que la fusion peut changer. */
    survivorBefore: {
        [K in UndoableField]: unknown;
    } & {
        audio_filepath: string | null;
        needsReview: boolean;
        id_arbre: number | null;
    };
    /** Le dossier que la fiche fusionnée a gardé : le sien, ou celui de l'absorbée. */
    audioFrom: 'survivor' | 'removed';
    /** `audio_filepath` de l'absorbée, que la suppression douce vide (voir fuseBooks). */
    removedAudioPath: string | null;
    assignmentIds: number[];
    orderIds: number[];
    /** Genres de l'absorbée que la conservée n'avait pas — déplacés. */
    genresMoved: number[];
    /** Genres que les deux avaient — la ligne de l'absorbée a été effacée. */
    genresShared: number[];
    /** Listes où seule l'absorbée figurait — sa ligne a été déplacée, rang compris. */
    listsMoved: number[];
    /** Listes où figuraient les deux — la ligne de l'absorbée a été effacée. */
    listsShared: { coupsDeCoeurId: number; note: string | null; position: number | null; featured: boolean }[];
    /** Notes de l'absorbée reportées sur la ligne de la conservée, qui n'en avait pas. */
    notesCopied: { coupsDeCoeurId: number; note: string }[];
    /** Pistes en corbeille de l'absorbée, rattachées à la conservée. */
    trashIds: number[];
}

/** Le `snapshot.undo` d'un BookMergeEvent, ou null : fusion de l'import, ou d'avant. */
export function readUndoRecord(snapshot: Prisma.JsonValue | null | undefined): FusionUndoRecord | null {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
    const undo = (snapshot as Record<string, unknown>).undo;
    if (!undo || typeof undo !== 'object' || (undo as { version?: unknown }).version !== 1) return null;
    return undo as unknown as FusionUndoRecord;
}

/** Les champs que la fusion a repris de l'absorbée (`snapshot.overrides`). */
export function readOverrides(snapshot: Prisma.JsonValue | null | undefined): UndoableField[] {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return [];
    const raw = (snapshot as Record<string, unknown>).overrides;
    if (!Array.isArray(raw)) return [];
    return raw.filter((f): f is UndoableField => (UNDOABLE_FIELDS as readonly unknown[]).includes(f));
}

export interface UndoableFusion {
    eventId: number;
    at: string;
    by: string | null;
    survivor: { id: number; title: string; author: string };
    removed: { id: number; title: string; author: string };
}

type Blocker = { reason: 'undone' | 'not-absorbed' | 'survivor-deleted' | 'not-undoable'; message: string };

/**
 * Pourquoi cette fusion ne peut pas (ou plus) être annulée, ou null.
 *
 * Lu hors transaction pour l'écran ; undoFusion le refait sous verrou.
 */
export function undoBlocker(opts: {
    hasRecord: boolean;
    undone: boolean;
    removedDeleted: boolean;
    survivorDeleted: boolean;
    survivorTitle?: string;
}): Blocker | null {
    if (!opts.hasRecord) {
        return {
            reason: 'not-undoable',
            message: 'Cette fusion ne peut pas être annulée : seules les fusions manuelles le peuvent.',
        };
    }
    if (opts.undone) return { reason: 'undone', message: 'Cette fusion a déjà été annulée.' };
    if (!opts.removedDeleted) {
        return { reason: 'not-absorbed', message: 'La fiche absorbée est déjà de retour au catalogue.' };
    }
    if (opts.survivorDeleted) {
        return {
            reason: 'survivor-deleted',
            message:
                `La fiche conservée${opts.survivorTitle ? ` « ${opts.survivorTitle} »` : ''} a été supprimée ` +
                'depuis la fusion. Restaurez-la (ou annulez la fusion qui l’a absorbée) avant d’annuler celle-ci.',
        };
    }
    return null;
}

/**
 * La fusion qui a absorbé ce livre, si elle peut encore être annulée — pour la
 * fenêtre « Restaurer » de la fiche supprimée, qui doit proposer l'annulation à
 * la place : restaurer la fiche seule la ramènerait vide, ses demandes restant
 * sur l'autre.
 */
export async function readAbsorbingFusion(bookId: number): Promise<
    | (UndoableFusion & { blocker: Blocker | null })
    | null
> {
    const event = await prisma.bookMergeEvent.findFirst({
        where: { duplicateId: bookId },
        orderBy: { createdAt: 'desc' },
        include: { performedBy: { select: { firstName: true, lastName: true, email: true } } },
    });
    if (!event) return null;
    const record = readUndoRecord(event.snapshot);
    if (!record) return null;

    // findUnique : voit les fiches supprimées.
    const [survivor, removed, undo] = await Promise.all([
        prisma.book.findUnique({
            where: { id: event.canonicalId },
            select: { id: true, title: true, author: true, deletedAt: true },
        }),
        prisma.book.findUnique({
            where: { id: event.duplicateId },
            select: { id: true, title: true, author: true, deletedAt: true },
        }),
        prisma.bookReviewEvent.findFirst({
            where: {
                action: 'UNDO_FUSION',
                bookId: event.canonicalId,
                otherBookId: event.duplicateId,
                createdAt: { gt: event.createdAt },
            },
            select: { id: true },
        }),
    ]);
    if (!survivor || !removed) return null;
    // Annulée, ou fiche déjà revenue : ce n'est plus « la fusion qui l'a absorbé ».
    if (undo || !removed.deletedAt) return null;

    return {
        eventId: event.id,
        at: event.createdAt.toISOString(),
        by: performerName(event.performedBy),
        survivor: { id: survivor.id, title: survivor.title, author: survivor.author },
        removed: { id: removed.id, title: removed.title, author: removed.author },
        blocker: undoBlocker({
            hasRecord: true,
            undone: false,
            removedDeleted: true,
            survivorDeleted: !!survivor.deletedAt,
            survivorTitle: survivor.title,
        }),
    };
}

/**
 * Les dernières fusions manuelles encore annulables, pour Doublons.
 *
 * Une fusion plus ancienne reste annulable depuis la fiche absorbée (fenêtre
 * « Restaurer ») : la liste ne sert qu'à retrouver vite une erreur récente.
 */
export async function listUndoableFusions(limit = 10): Promise<UndoableFusion[]> {
    // Un peu plus que `limit` : certaines seront déjà annulées ou bloquées.
    const events = await prisma.bookMergeEvent.findMany({
        where: { snapshot: { path: ['pairing'], equals: 'manual' } },
        orderBy: { createdAt: 'desc' },
        take: limit * 3,
        include: { performedBy: { select: { firstName: true, lastName: true, email: true } } },
    });
    const withRecord = events.filter((e) => readUndoRecord(e.snapshot));
    if (!withRecord.length) return [];

    const survivorIds = [...new Set(withRecord.map((e) => e.canonicalId))];
    const removedIds = [...new Set(withRecord.map((e) => e.duplicateId))];

    const [survivors, removed, undos] = await Promise.all([
        // Filtrée par l'extension : seules les conservées encore vivantes.
        prisma.book.findMany({
            where: { id: { in: survivorIds } },
            select: { id: true, title: true, author: true },
        }),
        // `deletedAt` explicite : l'extension laisse alors passer les supprimées.
        prisma.book.findMany({
            where: { id: { in: removedIds }, deletedAt: { not: null } },
            select: { id: true, title: true, author: true },
        }),
        prisma.bookReviewEvent.findMany({
            where: { action: 'UNDO_FUSION', bookId: { in: survivorIds } },
            select: { bookId: true, otherBookId: true, createdAt: true },
        }),
    ]);
    const survivorById = new Map(survivors.map((b) => [b.id, b]));
    const removedById = new Map(removed.map((b) => [b.id, b]));

    const out: UndoableFusion[] = [];
    for (const e of withRecord) {
        const s = survivorById.get(e.canonicalId);
        const r = removedById.get(e.duplicateId);
        if (!s || !r) continue;
        const undone = undos.some(
            (u) => u.bookId === e.canonicalId && u.otherBookId === e.duplicateId && u.createdAt > e.createdAt,
        );
        if (undone) continue;
        out.push({
            eventId: e.id,
            at: e.createdAt.toISOString(),
            by: performerName(e.performedBy),
            survivor: s,
            removed: r,
        });
        if (out.length >= limit) break;
    }
    return out;
}

function performerName(u: Parameters<typeof getUserDisplayName>[0]): string | null {
    return getUserDisplayName(u) || null;
}

/** Même valeur pour une comparaison de champ : les dates par leur instant, null pour vide. */
export function sameFieldValue(a: unknown, b: unknown): boolean {
    const norm = (v: unknown) => {
        if (v === undefined || v === null || v === '') return null;
        if (v instanceof Date) return v.toISOString();
        return v;
    };
    return norm(a) === norm(b);
}

/** Une valeur de `survivorBefore` remise dans la forme de la colonne. */
export function reviveFieldValue(field: UndoableField, value: unknown): unknown {
    if (value === undefined) return null;
    if (field === 'publishedDate' && typeof value === 'string') return new Date(value);
    return value;
}

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

type BookRow = NonNullable<Awaited<ReturnType<typeof prisma.book.findUnique>>>;

/**
 * Ce qu'une fusion manuelle va déplacer, relevé dans sa transaction AVANT le
 * moindre déplacement. Voir fuseBooks.
 *
 * Les demandes et attributions par SQL brut : l'extension de suppression douce
 * cacherait les supprimées à un findMany, alors que l'updateMany de la fusion
 * (non filtré) les déplace bel et bien — l'annulation doit les rendre aussi.
 */
export async function recordFusionMoves(
    tx: TransactionClient,
    survivor: BookRow,
    removed: BookRow,
    audioFrom: 'survivor' | 'removed',
): Promise<FusionUndoRecord> {
    const assignments = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "Assignment" WHERE "catalogueId" = ${removed.id}`;
    const orders = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "Orders" WHERE "catalogueId" = ${removed.id}`;

    const survivorGenres = new Set(
        (await tx.bookGenre.findMany({ where: { bookId: survivor.id }, select: { genreId: true } })).map((g) => g.genreId),
    );
    const removedGenres = (
        await tx.bookGenre.findMany({ where: { bookId: removed.id }, select: { genreId: true } })
    ).map((g) => g.genreId);

    const survivorLists = await tx.coupsDeCoeurBooks.findMany({
        where: { bookId: survivor.id },
        select: { coupsDeCoeurId: true, note: true },
    });
    const survivorListIds = new Set(survivorLists.map((l) => l.coupsDeCoeurId));
    const removedLists = await tx.coupsDeCoeurBooks.findMany({
        where: { bookId: removed.id },
        select: { coupsDeCoeurId: true, note: true, position: true, featured: true },
    });
    // Mêmes conditions que le report de note dans fuseBooks.
    const notesCopied = removedLists
        .filter((l) => l.note !== null)
        .filter((l) => survivorLists.some((s) => s.coupsDeCoeurId === l.coupsDeCoeurId && s.note === null))
        .map((l) => ({ coupsDeCoeurId: l.coupsDeCoeurId, note: l.note as string }));

    const trash = await tx.deletedAudioTrack.findMany({ where: { bookId: removed.id }, select: { id: true } });

    const survivorBefore = {
        ...Object.fromEntries(
            UNDOABLE_FIELDS.map((f) => {
                const v = survivor[f];
                return [f, v instanceof Date ? v.toISOString() : (v ?? null)];
            }),
        ),
        audio_filepath: survivor.audio_filepath,
        needsReview: survivor.needsReview,
        id_arbre: survivor.id_arbre,
    } as FusionUndoRecord['survivorBefore'];

    return {
        version: 1,
        survivorBefore,
        audioFrom,
        removedAudioPath: removed.audio_filepath,
        assignmentIds: assignments.map((r) => r.id),
        orderIds: orders.map((r) => r.id),
        genresMoved: removedGenres.filter((g) => !survivorGenres.has(g)),
        genresShared: removedGenres.filter((g) => survivorGenres.has(g)),
        listsMoved: removedLists.filter((l) => !survivorListIds.has(l.coupsDeCoeurId)).map((l) => l.coupsDeCoeurId),
        listsShared: removedLists.filter((l) => survivorListIds.has(l.coupsDeCoeurId)),
        notesCopied,
        trashIds: trash.map((t) => t.id),
    };
}

/** Refus attendu, levé DANS la transaction pour l'annuler — message pour le permanent. */
export class UndoRefusal extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'UndoRefusal';
    }
}

export interface UndoFusionOutcome {
    survivor: { id: number; title: string };
    restored: { id: number; title: string };
    orders: number;
    assignments: number;
    /** Champs modifiés depuis la fusion, laissés tels quels sur la fiche conservée. */
    keptFields: string[];
}

/**
 * Défait une fusion manuelle, en une transaction. L'appelant (undoFusion dans
 * app/admin/review/actions.ts) relit ensuite l'audio des deux fiches et
 * revalide le site public.
 *
 * L'ordre compte : la fiche conservée retrouve d'abord ses valeurs (son ISBN en
 * tête, que l'absorbée réclame), puis l'absorbée revient, puis seulement ses
 * demandes et attributions la rejoignent — jamais rattachées, même un instant,
 * à une fiche supprimée.
 */
export async function undoFusionCore(eventId: number, performedById: number): Promise<UndoFusionOutcome> {
    const event = await prisma.bookMergeEvent.findUnique({ where: { id: eventId } });
    if (!event) throw new UndoRefusal('Cette fusion est introuvable.');
    const record = readUndoRecord(event.snapshot);
    if (!record) {
        throw new UndoRefusal(
            undoBlocker({ hasRecord: false, undone: false, removedDeleted: true, survivorDeleted: false })!.message,
        );
    }
    const overrides = readOverrides(event.snapshot);
    const survivorId = event.canonicalId;
    const removedId = event.duplicateId;

    return prisma.$transaction(async (tx) => {
        // Les deux lignes sous verrou, dans l'ordre des id : deux annulations
        // lancées ensemble passent l'une après l'autre, et la seconde trouve
        // l'absorbée déjà revenue.
        const locked = await tx.$queryRaw<{ id: number; title: string; deletedAt: Date | null }[]>`
            SELECT id, title, "deletedAt" FROM "Book"
            WHERE id = ANY(${[survivorId, removedId]}::int[]) ORDER BY id FOR UPDATE`;
        const sRow = locked.find((r) => r.id === survivorId);
        const rRow = locked.find((r) => r.id === removedId);
        if (!sRow || !rRow) throw new UndoRefusal('Une des deux fiches n’existe plus : la fusion ne peut pas être annulée.');

        const undone = await tx.bookReviewEvent.findFirst({
            where: { action: 'UNDO_FUSION', bookId: survivorId, otherBookId: removedId, createdAt: { gt: event.createdAt } },
            select: { id: true },
        });
        const blocker = undoBlocker({
            hasRecord: true,
            undone: !!undone,
            removedDeleted: !!rRow.deletedAt,
            survivorDeleted: !!sRow.deletedAt,
            survivorTitle: sRow.title,
        });
        if (blocker) throw new UndoRefusal(blocker.message);

        const survivor = (await tx.book.findUnique({ where: { id: survivorId } }))!;
        const removed = (await tx.book.findUnique({ where: { id: removedId } }))!;

        // 1. La fiche conservée. Un champ repris de l'absorbée revient à sa
        //    valeur d'avant — sauf s'il a été modifié depuis : ce choix-là est
        //    plus récent que la fusion, on le garde et on le dit.
        const data: Prisma.BookUpdateInput = {};
        const keptFields: string[] = [];
        for (const f of overrides) {
            if (sameFieldValue(survivor[f], removed[f])) {
                (data as Record<string, unknown>)[f] = reviveFieldValue(f, record.survivorBefore[f]);
            } else {
                keptFields.push(UNDOABLE_FIELD_LABELS[f]);
            }
        }
        // Le dossier de l'absorbée repart avec elle, si la conservée le désigne encore.
        const audioReturns =
            record.audioFrom === 'removed' &&
            !!record.removedAudioPath &&
            survivor.audio_filepath === record.removedAudioPath;
        if (audioReturns) data.audio_filepath = record.survivorBefore.audio_filepath;
        // De retour dans la file si la fusion l'en avait sortie.
        if (record.survivorBefore.needsReview && !survivor.needsReview && survivor.id_arbre === null) {
            data.needsReview = true;
            data.id_arbre = record.survivorBefore.id_arbre;
        }
        // L'annonce vocale lit titre, auteur et description — même règle que fuseBooks.
        const spokenChanged = (['title', 'author', 'description'] as const).some(
            (f) => f in data && !sameFieldValue((data as Record<string, unknown>)[f], survivor[f]),
        );
        if (spokenChanged) data.polly_audio_url = null;
        if (Object.keys(data).length) await tx.book.update({ where: { id: survivorId }, data });

        // 2. L'absorbée revient, avec son chemin audio. Un ISBN repris entre-temps
        //    par une troisième fiche fait échouer l'écriture — voir undoFusion.
        await tx.book.update({
            where: { id: removedId },
            data: { deletedAt: null, audio_filepath: record.removedAudioPath },
        });

        // 3. Ce que la fusion avait déplacé, et seulement ce qui est encore là où
        //    elle l'avait mis. updateMany n'est pas filtré par l'extension : les
        //    demandes et attributions supprimées reviennent aussi.
        const assignments = record.assignmentIds.length
            ? await tx.assignment.updateMany({
                  where: { id: { in: record.assignmentIds }, catalogueId: survivorId },
                  data: { catalogueId: removedId },
              })
            : { count: 0 };
        const orders = record.orderIds.length
            ? await tx.orders.updateMany({
                  where: { id: { in: record.orderIds }, catalogueId: survivorId },
                  data: { catalogueId: removedId },
              })
            : { count: 0 };

        // Genres : la conservée perd ceux qu'elle n'avait pas, l'absorbée
        // retrouve tous les siens — sauf un genre supprimé depuis.
        if (record.genresMoved.length) {
            await tx.bookGenre.deleteMany({ where: { bookId: survivorId, genreId: { in: record.genresMoved } } });
        }
        const wantedGenres = [...record.genresMoved, ...record.genresShared];
        if (wantedGenres.length) {
            const alive = await tx.genre.findMany({ where: { id: { in: wantedGenres } }, select: { id: true } });
            if (alive.length) {
                await tx.bookGenre.createMany({
                    data: alive.map((g) => ({ bookId: removedId, genreId: g.id })),
                    skipDuplicates: true,
                });
            }
        }

        // Listes : la ligne déplacée repart avec son rang ; la ligne effacée
        // (les deux fiches dans la même liste) est recréée, sauf liste supprimée.
        if (record.listsMoved.length) {
            await tx.coupsDeCoeurBooks.updateMany({
                where: { bookId: survivorId, coupsDeCoeurId: { in: record.listsMoved } },
                data: { bookId: removedId },
            });
        }
        if (record.listsShared.length) {
            const alive = new Set(
                (
                    await tx.coupsDeCoeur.findMany({
                        where: { id: { in: record.listsShared.map((l) => l.coupsDeCoeurId) } },
                        select: { id: true },
                    })
                ).map((l) => l.id),
            );
            const rows = record.listsShared.filter((l) => alive.has(l.coupsDeCoeurId));
            if (rows.length) {
                await tx.coupsDeCoeurBooks.createMany({
                    data: rows.map((l) => ({ ...l, bookId: removedId })),
                    skipDuplicates: true,
                });
            }
        }
        // Une note reportée, et pas retouchée depuis, quitte la conservée.
        for (const { coupsDeCoeurId, note } of record.notesCopied) {
            await tx.coupsDeCoeurBooks.updateMany({
                where: { bookId: survivorId, coupsDeCoeurId, note },
                data: { note: null },
            });
        }

        if (record.trashIds.length) {
            await tx.deletedAudioTrack.updateMany({
                where: { id: { in: record.trashIds }, bookId: survivorId },
                data: { bookId: removedId },
            });
        }
        // Les durées mesurées décrivent le dossier : elles le suivent (même geste
        // que la fusion, en sens inverse). Sinon « Non calculée » jusqu'à une
        // nouvelle mesure.
        if (audioReturns) {
            await tx.audioTrackDuration.updateMany({
                where: { bookId: survivorId },
                data: { bookId: removedId },
            });
        }

        // 4. La trace : BookMergeEvent est en ajout seul, l'annulation est un
        //    événement à part, que /admin/stats sait apparier à la fusion.
        await tx.bookReviewEvent.create({
            data: { action: 'UNDO_FUSION', bookId: survivorId, otherBookId: removedId, performedById },
        });

        return {
            survivor: { id: survivorId, title: (data.title as string | undefined) ?? survivor.title },
            restored: { id: removedId, title: removed.title },
            orders: orders.count,
            assignments: assignments.count,
            keptFields,
        };
    });
}
