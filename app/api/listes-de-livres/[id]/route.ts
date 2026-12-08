import { NextResponse } from 'next/server';
import { revalidatePublic } from '@/lib/revalidate-public';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth/guards';
import { isRecordNotFound, notFoundResponse } from '@/lib/api-errors';
import { parseListEntries } from '@/lib/books/listEntries';
import { parseFeaturedTitle } from '@/lib/books/listGenres';
// Back-office only. The public /listes-de-livres page reads the active list
// through `/api/listes-de-livres` (and /preview, /position), which stay open;
// this route is the editor's view of a single entry.
export const GET = withAdmin(async (_req, { params }) => {
    const { id } = (await params) ?? {};
    const coupId = Number(id);
    if (!Number.isInteger(coupId)) {
        return NextResponse.json({ error: 'Identifiant invalide' }, { status: 400 });
    }

    try {
        const coupDeCoeur = await prisma.coupsDeCoeur.findUnique({
            where: { id: coupId },
            include: {
                books: {
                    include: {
                        // Genres are needed to group books the same way the public PDF
                        // export does — see CoupDeCoeurPDFButton.
                        book: { include: { genres: { include: { genre: true } } } }
                    }
                }
            }
        });

        if (!coupDeCoeur) {
            return NextResponse.json({ error: 'Coup de coeur not found' }, { status: 404 });
        }

        return NextResponse.json(coupDeCoeur);
    } catch (error) {
        console.error('Failed to fetch coup de coeur:', error);
        return NextResponse.json({ error: 'Failed to fetch coup de coeur' }, { status: 500 });
    }
});

// PUT: Update a specific coup de coeur by ID
export const PUT = withAdmin(async (req, { params }) => {
    const { id } = (await params) ?? {};
    const coupId = Number(id);
    if (!Number.isInteger(coupId)) {
        return NextResponse.json({ error: 'Identifiant invalide' }, { status: 400 });
    }

    try {
        const body = await req.json();
        const { title, description, audioPath, active } = body;
        const entries = parseListEntries(body);

        if (!title || !entries) {
            return NextResponse.json(
                { error: 'Title and a valid books array are required' },
                { status: 400 }
            );
        }

        const updatedCoupDeCoeur = await prisma.$transaction(async (tx) => {
            // Update the main record first
            const updated = await tx.coupsDeCoeur.update({
                where: { id: coupId },
                data: {
                    title,
                    description: description || null,
                    audioPath: audioPath || null,
                    active: active ?? true,
                    // Absent (un appelant qui ne l'envoie pas) : inchangé.
                    ...(body.featuredTitle !== undefined && { featuredTitle: parseFeaturedTitle(body.featuredTitle) }),
                }
            });

            console.log(updated);

            // Sync the set, never replace it: a delete-all + create-all would
            // make the journal report every book as removed then added.
            const wanted = new Map(entries.map(entry => [entry.bookId, entry]));
            const current = await tx.coupsDeCoeurBooks.findMany({
                where: { coupsDeCoeurId: coupId },
                select: { bookId: true, note: true, position: true, featured: true }
            });
            const present = new Map(current.map(row => [row.bookId, row]));

            const removed = [...present.keys()].filter(bookId => !wanted.has(bookId));
            if (removed.length > 0) {
                await tx.coupsDeCoeurBooks.deleteMany({
                    where: { coupsDeCoeurId: coupId, bookId: { in: removed } }
                });
            }

            const added = [...wanted.values()].filter(entry => !present.has(entry.bookId));
            if (added.length > 0) {
                await tx.coupsDeCoeurBooks.createMany({
                    data: added.map(({ bookId, note, position, featured }) => ({
                        coupsDeCoeurId: coupId,
                        bookId,
                        note: note ?? null,
                        position: position ?? null,
                        featured: featured ?? false,
                    }))
                });
            }

            // Notes, ranks and « À la une »: only the rows where one actually
            // changed. `undefined` (a client that doesn't send it) leaves it as
            // it stands.
            const changed = [...wanted.values()].flatMap(({ bookId, note, position, featured }) => {
                const row = present.get(bookId);
                if (!row) return [];
                const nextNote = note === undefined ? row.note : note;
                const nextPosition = position === undefined ? row.position : position;
                const nextFeatured = featured === undefined ? row.featured : featured;
                if (nextNote === row.note && nextPosition === row.position && nextFeatured === row.featured) return [];
                return [{ bookId, note: nextNote, position: nextPosition, featured: nextFeatured }];
            });
            // A changed note is a decision the journal reports (« Notes
            // modifiées », lib/audit/owned-collections.ts), so it goes through
            // the delegate, one row at a time: the audit extension cannot see
            // raw SQL. Notes are typed by hand, a few per save at most, and
            // the journal folds the events of one save into one row.
            const renoted = changed.filter(row => row.note !== present.get(row.bookId)?.note);
            for (const { bookId, note, position, featured } of renoted) {
                await tx.coupsDeCoeurBooks.update({
                    where: { coupsDeCoeurId_bookId: { coupsDeCoeurId: coupId, bookId } },
                    data: { note, position, featured },
                });
            }

            // Ranks alone: one statement, not one update per row. Reordering a
            // list of forty books changes forty ranks, each Prisma update on an
            // owned collection costs the audit extension three more reads, and
            // a rank never shows in the journal anyway. Raw SQL is outside the
            // trail; that is all it loses. « À la une » rides along: it is
            // placement, like the rank — the journal never showed where a
            // book sat in the list either.
            const reranked = changed.filter(row => row.note === present.get(row.bookId)?.note);
            if (reranked.length > 0) {
                await tx.$executeRaw`
                    UPDATE "CoupsDeCoeurBooks" AS c
                    SET "position" = v.position, "featured" = v.featured
                    FROM UNNEST(
                        ${reranked.map(row => row.bookId)}::int[],
                        ${reranked.map(row => row.position)}::int[],
                        ${reranked.map(row => row.featured)}::boolean[]
                    ) AS v(book_id, position, featured)
                    WHERE c."coupsDeCoeurId" = ${coupId} AND c."bookId" = v.book_id`;
            }

            // Fetch the final result
            return tx.coupsDeCoeur.findUnique({
                where: { id: coupId },
                include: {
                    books: {
                        include: {
                            book: true
                        }
                    }
                }
            });
        }, {
            timeout: 10000 // Increase timeout to 10 seconds just to be safe
        });

        revalidatePublic(CACHE_TAGS.coupsDeCoeur, '/listes-de-livres');

        return NextResponse.json({
            message: 'Coup de coeur updated successfully',
            coupDeCoeur: updatedCoupDeCoeur,
        });
    } catch (error) {
        console.error('Failed to update coup de coeur:', error);
        return NextResponse.json({ error: 'Failed to update coup de coeur' }, { status: 500 });
    }
});

// DELETE: Delete a specific coup de coeur by ID
export const DELETE = withAdmin(async (_req, { params }) => {
    const { id } = (await params) ?? {};
    const coupId = Number(id);
    if (!Number.isInteger(coupId)) {
        return NextResponse.json({ error: 'Identifiant invalide' }, { status: 400 });
    }

    try {
        // Ses livres partent avec elle par cascade (CoupsDeCoeurBooks), en une
        // seule instruction : ni liste vidée mais restée en place, ni livres à
        // retirer d'abord. C'est aussi ce qui laisse le journal les voir encore
        // au moment de la suppression — il les garde dans l'instantané, et une
        // restauration les rattache.
        await prisma.coupsDeCoeur.delete({
            where: { id: coupId }
        });

        revalidatePublic(CACHE_TAGS.coupsDeCoeur, '/listes-de-livres');

        return NextResponse.json({ message: 'Coup de coeur deleted successfully' });
    } catch (error) {
        if (isRecordNotFound(error)) return notFoundResponse('Liste introuvable');
        console.error('Failed to delete coup de coeur:', error);
        return NextResponse.json({ error: 'Failed to delete coup de coeur' }, { status: 500 });
    }
});