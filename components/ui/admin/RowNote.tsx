import { StickyNote } from 'lucide-react';

/**
 * Dans une ligne de la liste des demandes ou des attributions : la note du
 * dossier, ses premiers mots, sous le titre du livre. Dans celle des factures
 * ou des paiements, sous la personne — ou sous le numéro, quand la liste est
 * dans la fiche d'un membre et n'a pas de colonne de personne.
 *
 * Les premiers mots plutôt qu'une simple icône : une icône qu'il faut ouvrir
 * pour lire, c'est encore « il fallait aller voir », le défaut même que le
 * post-it en tête de la fiche corrige. Pas d'aperçu au survol : inutilisable au
 * clavier, et difficile pour une partie de l'équipe. La note entière est en
 * tête de la fiche, à un clic.
 *
 * Rose comme le post-it de la fiche, pour qu'on reconnaisse la même chose.
 * Deux lignes au plus. La note du dossier lié ne s'affiche pas ici : seulement
 * sur la fiche, où elle est titrée (« Note de la demande »).
 */
export function RowNote({ note }: { note: string | null | undefined }) {
    const text = note?.trim();
    if (!text) return null;
    return (
        <div className="mt-1 flex max-w-xs items-start gap-1.5 text-sm text-pink-800 dark:text-pink-300">
            <StickyNote aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-pink-700 dark:text-pink-400" />
            <span className="line-clamp-2 break-words">
                <span className="sr-only">Note : </span>
                {text}
            </span>
        </div>
    );
}
