import {
    describeUnavailability,
    resolveEffectiveActivityStatus,
    type ActivityStatusFields,
} from '@/lib/users/activityStatus';
import { getUserActivityStatusLabel } from '@/lib/user-activity-enums';

type ReaderAvailability = Partial<ActivityStatusFields> & { availabilityNotes?: string | null };

/**
 * Sur la carte du lecteur d'une attribution : ce que la page Disponibilités sait
 * de lui et qu'il faut savoir avant de l'appeler ou de lui envoyer un livre.
 *
 * - Indisponible aujourd'hui (ou radié, décédé) : en ambre, comme les autres
 *   « à suivre » de la fiche. Il garde ses attributions en cours : on ne le
 *   lisait que dans son dossier ou sur Disponibilités.
 * - Indisponibilité à venir : en discret, avec ses dates.
 * - Ses « Notes de disponibilité » (« ne lit que le matin… »).
 *
 * L'ambre plutôt que la couleur du statut (violet pour Indisponible dans la
 * liste des membres) : sur la fiche, tout ce qui demande attention avant d'agir
 * est en ambre.
 *
 * Rien quand il n'y a rien à dire. Les champs ne viennent qu'avec le lecteur
 * chargé avec l'attribution (assignmentIncludeConfigs.all) ; un lecteur choisi
 * ensuite dans le sélecteur ne les a pas, et passe de toute façon par le garde
 * d'activité (lib/users/activityGuard.ts). Après une réattribution, la fiche
 * recharge l'historique par GET /api/assignments/[id]/readers, qui les sélectionne
 * aussi.
 */
export function ReaderAvailabilityLines({ reader }: { reader: ReaderAvailability }) {
    const notes = reader.availabilityNotes?.trim();
    let status: { text: string; inForce: boolean } | null = null;
    if (reader.activityStatus) {
        const fields = reader as ActivityStatusFields;
        const effective = resolveEffectiveActivityStatus(fields);
        const detail = describeUnavailability(fields);
        if (effective !== 'ACTIVE') {
            const label = getUserActivityStatusLabel(effective);
            status = { text: detail ? `${label} ${detail}` : label, inForce: true };
        } else if (detail) {
            status = { text: detail.charAt(0).toUpperCase() + detail.slice(1), inForce: false };
        }
    }
    if (!status && !notes) return null;
    return (
        <div className="mt-1 space-y-0.5 text-sm">
            {status && (
                <p className={status.inForce ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}>
                    {status.text}
                </p>
            )}
            {notes && (
                <p className="text-muted-foreground break-words">
                    Notes de disponibilité : « {notes} »
                </p>
            )}
        </div>
    );
}
