// app/api/payments/[id]/note/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { invalidIdResponse, isRecordNotFound, notFoundResponse, parseRecordId } from '@/lib/api-errors';
import { parseRecordNoteBody } from '@/lib/record-note';

const GONE = 'Ce paiement est introuvable.';

/**
 * PATCH /api/payments/[id]/note — { notes } : la note du paiement, et rien d'autre.
 * Écrite depuis son post-it, en tête de la fenêtre (FilePostIts) ; pourquoi à
 * part : lib/record-note.ts.
 *
 * La note d'un paiement, c'est sa colonne `observations` — le champ libre de la
 * reprise Access, déjà cherché par la recherche des paiements (lib/search.ts) et
 * déjà au journal sous « Observations ». Pas de seconde colonne : deux champs
 * libres côte à côte, personne ne saurait lequel lire.
 *
 * Aucun contrôle du reçu : les observations n'en ont jamais fait partie
 * (RECEIPT_LOCKED_FIELDS, lib/payments/status.ts) et ne s'impriment pas.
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
    const existing = await prisma.payment.findUnique({ where: { id }, select: { observations: true, isActive: true } });
    if (!existing || !existing.isActive) return notFoundResponse(GONE);
    // Rien de changé (deux onglets, ou un « Enregistrer » sans retouche) : rien au journal.
    if (existing.observations === parsed.notes) return NextResponse.json({ notes: existing.observations });

    try {
        const row = await prisma.payment.update({
            where: { id },
            data: { observations: parsed.notes },
            select: { observations: true },
        });
        return NextResponse.json({ notes: row.observations });
    } catch (error) {
        if (isRecordNotFound(error)) return notFoundResponse(GONE);
        throw error;
    }
});
