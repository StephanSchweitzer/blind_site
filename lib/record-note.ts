/**
 * La note d'une demande, d'une attribution, d'une facture ou d'un paiement,
 * enregistrée seule depuis son post-it (FilePostIts) : PATCH
 * /api/orders/[id]/note, /api/assignments/[id]/note, /api/bills/[id]/note et
 * /api/payments/[id]/note (qui l'écrit dans `observations`).
 *
 * Seule, et non par le PUT du formulaire : le PUT rejoue toutes les règles du
 * dossier (date de clôture, facture émise, statut…), et une consigne urgente ne
 * doit pas attendre qu'on ait réglé un champ sans rapport. Le journal suit tout
 * seul — l'update passe par l'extension d'audit comme les autres.
 */

/** Large : la note n'a jamais eu de limite, celle-ci ne sert qu'à refuser l'absurde. */
export const RECORD_NOTE_MAX_LENGTH = 10_000;

export type RecordNoteBody = { ok: true; notes: string | null } | { ok: false; error: string };

/** `{ notes: string }` → la valeur à écrire ; une note vide ou faite d'espaces s'efface (null). */
export function parseRecordNoteBody(body: unknown): RecordNoteBody {
    const notes = (body as { notes?: unknown } | null)?.notes;
    if (typeof notes !== 'string') return { ok: false, error: 'La note est manquante.' };
    if (notes.length > RECORD_NOTE_MAX_LENGTH) {
        return { ok: false, error: `La note dépasse ${RECORD_NOTE_MAX_LENGTH.toLocaleString('fr-FR')} caractères.` };
    }
    return { ok: true, notes: notes.trim() === '' ? null : notes };
}
