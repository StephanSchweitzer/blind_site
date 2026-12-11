import type { LastReopen } from '@/lib/lastReopen';
import { parisDateDisplay } from '@/lib/paris-day';

/**
 * Sous le statut d'une demande ou d'une attribution : sa dernière réouverture,
 * et la raison saisie dans « Rouvrir ». Elle allait dans les notes ; voir
 * lib/lastReopen.ts pour pourquoi elle n'y va plus. Discrète, comme les autres
 * lignes sous le statut : c'est de l'historique, pas une consigne.
 */
export function LastReopenLine({ reopen }: { reopen: LastReopen | null | undefined }) {
    if (!reopen) return null;
    const by = reopen.byName ? ` par ${reopen.byName}` : '';
    return (
        <p className="text-sm text-muted-foreground">
            Rouverte le {parisDateDisplay(reopen.at)}{by}
            {reopen.reason ? <> : « {reopen.reason} »</> : '.'}
        </p>
    );
}
