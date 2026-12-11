import 'server-only';

import { prisma } from '@/lib/prisma';
import { getUserDisplayName } from '@/lib/users/displayName';

/**
 * La dernière réouverture d'une demande ou d'une attribution, telle que la fiche
 * l'affiche sous son statut (LastReopenLine) : quand, par qui, et pourquoi.
 *
 * La raison saisie dans « Rouvrir » s'ajoutait aux notes (« Rouverte le … : … »).
 * Elle s'y mêlait à celles des permanents, et faisait passer pour annoté un
 * dossier qui ne l'était pas — or la note s'affiche désormais en post-it, en tête
 * de la fiche et dans les listes. Elle vit maintenant sur l'événement REOPENED
 * (OrderEvent/AssignmentEvent.reason), et se relit ici.
 *
 * Les dossiers importés d'Access n'ont aucun événement, et les réouvertures
 * d'avant la colonne n'ont pas de raison : `null`, ou une raison `null`.
 */
export interface LastReopen {
    /** ISO. */
    at: string;
    byName: string | null;
    reason: string | null;
}

const select = {
    createdAt: true,
    reason: true,
    performedBy: { select: { firstName: true, lastName: true, email: true, civility: { select: { name: true } } } },
} as const;

function toLastReopen(
    row: { createdAt: Date; reason: string | null; performedBy: Parameters<typeof getUserDisplayName>[0] } | null
): LastReopen | null {
    if (!row) return null;
    return {
        at: row.createdAt.toISOString(),
        byName: row.performedBy ? getUserDisplayName(row.performedBy) : null,
        reason: row.reason,
    };
}

export async function getLastOrderReopen(orderId: number): Promise<LastReopen | null> {
    return toLastReopen(await prisma.orderEvent.findFirst({
        where: { orderId, type: 'REOPENED' },
        orderBy: { createdAt: 'desc' },
        select,
    }));
}

export async function getLastAssignmentReopen(assignmentId: number): Promise<LastReopen | null> {
    return toLastReopen(await prisma.assignmentEvent.findFirst({
        where: { assignmentId, type: 'REOPENED' },
        orderBy: { createdAt: 'desc' },
        select,
    }));
}
