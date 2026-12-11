// app/api/assignments/[id]/note/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { invalidIdResponse, isRecordNotFound, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import { parseRecordNoteBody } from '@/lib/record-note';

const GONE = 'Cette attribution est introuvable.';

/**
 * PATCH /api/assignments/[id]/note — { notes } : la note de l'attribution, et rien d'autre.
 * Écrite depuis son post-it, en tête de la fenêtre (FilePostIts) ; pourquoi à
 * part du PUT : lib/record-note.ts.
 */
export const PATCH = withAdmin(async (req, { params }) => {
    const id = parseRecordId((await params!).id);
    if (id === null) return invalidIdResponse();

    let body: unknown;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }
    const parsed = parseRecordNoteBody(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    // findUnique ne voit pas le filtre soft-delete (lib/prisma.ts) : contrôlé ici.
    const existing = await prisma.assignment.findUnique({ where: { id }, select: { notes: true, deletedAt: true } });
    if (!existing || existing.deletedAt) return notFoundResponse(GONE);
    // Rien de changé (deux onglets, ou un « Enregistrer » sans retouche) : rien au journal.
    if (existing.notes === parsed.notes) return NextResponse.json({ notes: existing.notes });

    try {
        const row = await prisma.assignment.update({ where: { id }, data: { notes: parsed.notes }, select: { notes: true } });
        return NextResponse.json({ notes: row.notes });
    } catch (error) {
        if (isRecordNotFound(error)) return notFoundResponse(GONE);
        throw error;
    }
});
