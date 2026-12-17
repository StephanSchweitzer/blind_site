/**
 * Les formes d'une annonce côté navigateur — sans Prisma, pour que les
 * composants clients puissent les importer. Le serveur les remplit dans
 * lib/annonces/annonces.ts.
 */

/** Ce qu'une annonce peut citer, autant de fois qu'il le faut (ANNOUNCEMENT_MAX_LINKS). */
export type AnnouncementLinkKind = 'user' | 'order' | 'assignment' | 'bill';

export const ANNOUNCEMENT_LINK_LABELS: Record<AnnouncementLinkKind, string> = {
    user: 'Fiche',
    order: 'Demande',
    assignment: 'Attribution',
    bill: 'Facture',
};

export interface AnnouncementLink {
    kind: AnnouncementLinkKind;
    id: number;
    /** « Demande #812 — Mme Morvan », prêt à afficher. */
    label: string;
    /** Le dossier ou la liste ouverte sur cette ligne (les liens `?order=`…). */
    href: string;
    /** La fiche, la demande… a été supprimée depuis : le lien reste, barré. */
    deleted: boolean;
}

export interface AnnouncementPerson {
    id: number;
    name: string;
}

export interface AnnouncementItem {
    id: number;
    content: string;
    /** Dernier jour affiché, 'YYYY-MM-DD', ou null : l'annonce reste jusqu'à ce qu'on la retire. */
    endsOn: string | null;
    /** Passée pour tout le monde : son dernier jour est derrière, ou elle a été retirée. */
    past: boolean;
    createdAt: string;
    updatedAt: string;
    withdrawnAt: string | null;
    author: AnnouncementPerson | null;
    withdrawnBy: AnnouncementPerson | null;
    links: AnnouncementLink[];
    /** Vous avez cliqué « Vu » : elle est dans vos « Vues », plus sur votre tableau de bord. */
    seenByMe: boolean;
    /** Qui a cliqué « Vu », dans l'ordre ; « vous » en tête si vous en êtes. */
    seenBy: string[];
    /** L'auteur ou un super admin : modifier le texte, retirer pour tous, remettre. */
    canEdit: boolean;
    /** Seules les réactions données, dans l'ordre de ANNOUNCEMENT_REACTIONS. */
    reactions: AnnouncementReactionSummary[];
    /** Les commentaires non supprimés, du plus ancien au plus récent. */
    comments: AnnouncementComment[];
    /**
     * Les commentaires d'autres que vous écrits depuis votre « Vu » : tant qu'il
     * y en a, l'annonce revient dans votre « En cours ». Toujours 0 si vous ne
     * l'avez pas encore vue — tout y est nouveau.
     */
    newComments: number;
}

export interface AnnouncementComment {
    id: number;
    content: string;
    author: AnnouncementPerson | null;
    createdAt: string;
    /** Corrigé par son auteur : « modifié » sous le commentaire. */
    editedAt: string | null;
    /** Votre commentaire : vous seul le corrigez. */
    mine: boolean;
    /** Vous, ou un super admin : supprimer. */
    canDelete: boolean;
    /** Écrit par un autre depuis votre « Vu ». */
    isNew: boolean;
    /** Écrit par un autre, avec « @ » et votre prénom : « vous mentionne » sur la carte. */
    mentionsMe: boolean;
}

/** Un commentaire répond à une annonce ; il n'a pas à être plus long qu'elle. */
export const ANNOUNCEMENT_COMMENT_MAX_LENGTH = 1000;

/**
 * Les trois onglets. « En cours » et « Vues » sont propres à chacun (le « Vu »
 * d'un collègue ne range rien chez vous) ; « Passées » est le même pour tous.
 */
export type AnnouncementState = 'en-cours' | 'vues' | 'passees';

export const ANNOUNCEMENT_STATE_LABELS: Record<AnnouncementState, string> = {
    'en-cours': 'En cours',
    vues: 'Vues',
    passees: 'Passées',
};

/** Ce que le formulaire envoie, à la création comme à la modification. */
export interface AnnouncementInput {
    content: string;
    endsOn: string | null;
    links: { kind: AnnouncementLinkKind; id: number }[];
}

/** Au-delà, ce n'est plus une annonce : la fiche ou la demande a son champ Notes. */
export const ANNOUNCEMENT_MAX_LENGTH = 1000;

/** Une annonce cite quelques dossiers ; au-delà, c'est une liste, qui a ses pages. */
export const ANNOUNCEMENT_MAX_LINKS = 10;

// ── réactions ───────────────────────────────────────────────────────────────

/** Les valeurs de l'enum Prisma AnnouncementReactionKind, sans importer Prisma ici. */
export type AnnouncementReactionKind = 'coeur' | 'pouce' | 'fete' | 'sourire';

/**
 * Quatre émojis, pas un sélecteur complet : de quoi dire merci ou bravo à un
 * collègue sans transformer le tableau en fil de discussion. Rien de négatif
 * (ni 👎 ni 😢), qui se lirait mal sous le message d'un collègue ; pas de 👀
 * non plus, « Vu » a son propre bouton. L'ordre est celui de l'affichage.
 * Le libellé est ce que lit un lecteur d'écran — un émoji seul s'y annonce
 * mal, ou pas du tout.
 */
export const ANNOUNCEMENT_REACTIONS: { kind: AnnouncementReactionKind; emoji: string; label: string }[] = [
    { kind: 'coeur', emoji: '❤️', label: 'Cœur' },
    { kind: 'pouce', emoji: '👍', label: 'Pouce levé' },
    { kind: 'fete', emoji: '🎉', label: 'Bravo' },
    { kind: 'sourire', emoji: '😄', label: 'Sourire' },
];

export interface AnnouncementReactionSummary {
    kind: AnnouncementReactionKind;
    count: number;
    /** Qui a réagi, dans l'ordre des réactions ; « vous » en tête si vous en êtes. */
    names: string[];
    /** Vous avez déjà réagi ainsi : le bouton retire votre réaction. */
    mine: boolean;
}
