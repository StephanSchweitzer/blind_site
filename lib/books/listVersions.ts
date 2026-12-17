import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import type { ListLayout } from '@/lib/books/listLayout';

/**
 * Les versions finalisées d'une liste de livres (« Finaliser la liste… »).
 *
 * Une trace, pas une publication : le site public et l'éditeur continuent de
 * lire la liste vivante. Une version garde ce que l'impression aurait sorti ce
 * jour-là — les livres visibles, leurs textes tels qu'ils étaient, et la mise en
 * page commune d'alors —, pour pouvoir la réimprimer à l'identique après que la
 * liste, une fiche ou la mise en page ont changé. Côté serveur, voir
 * lib/books/listVersionSnapshot.ts.
 */

/** Ce que garde une version : de quoi rendre le PDF (CoupDeCoeurPDF) sans rien relire d'autre. */
export interface ListVersionSnapshot {
    list: CoupDeCoeur;
    /** Sans les réglages restés à leur valeur d'origine depuis leur ajout : relue par toListLayout. */
    layout: Partial<ListLayout>;
}

/** Une ligne de l'historique, sans le contenu (chargé seulement pour imprimer). */
export interface ListVersionSummary {
    id: number;
    /** « Version 3 » : propre à la liste, jamais réutilisé (une version supprimée laisse son trou). */
    number: number;
    createdAt: string;
    note: string | null;
    /** null : version d'un compte supprimé depuis. */
    finalizedBy: string | null;
}

export interface ListVersionsResponse {
    /** Les versions non supprimées, la plus récente en premier. */
    versions: ListVersionSummary[];
    /** La liste imprimée aujourd'hui diffère de la dernière version finalisée (non supprimée). */
    changedSinceLast: boolean;
    /** Ce qui diffère : le contenu (la liste, ses livres et leurs fiches), la mise en page commune. */
    changes: { list: boolean; layout: boolean };
}

/** La note facultative d'une version (« Validée par la présidente »). */
export const LIST_VERSION_NOTE_MAX_LENGTH = 300;

export const listVersionsUrl = (listId: number) => `/api/listes-de-livres/${listId}/versions`;

export const listVersionLabel = (version: Pick<ListVersionSummary, 'number'>) => `Version ${version.number}`;
