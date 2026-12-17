/**
 * French rendering of the audit trail: model names, field names, operations, and
 * where a traced record lives in the back office.
 *
 * Imported by client components — keep it free of prisma and of anything
 * server-only.
 */

import { AUDIO_TRACK_ACTION_LABELS } from '@/lib/audio-enums';
import { BILLING_STATUS_LABELS, ORDER_BILLING_STATUS_LABELS, BILL_KIND_LABELS } from '@/lib/billing-enums';
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from '@/lib/payment-enums';
import { TEAM_SECTION_LABELS } from '@/lib/team-enums';
import { USER_ACTIVITY_STATUS_LABELS } from '@/lib/user-activity-enums';
import { AUDIO_LINK_STATUS_LABELS } from '@/lib/audio-enums';
import {
    ACCESS_LEVEL_LABELS,
    DELIVERY_METHOD_LABELS,
    LANGUAGE_LABELS,
    MEMBER_TYPE_LABELS,
    SAVE_TYPE_LABELS,
} from '@/lib/user-enums';
import { formatDay } from '@/lib/users/activityStatus';
import { newsTypeLabels } from '@/types/news';
import { DEFAULT_LIST_LAYOUT, DESCRIPTION_ALIGN_LABELS, GENRE_SEPARATOR_LABELS } from '@/lib/books/listLayout';
import { FEATURED_SECTION } from '@/lib/books/listGenres';

/**
 * Les colonnes où null ne veut pas dire « rien » mais « la valeur d'origine » :
 * un texte fixe de la liste imprimée resté celui du code, une section « À la
 * une » sans titre à elle. Le journal écrit ce que la liste imprimait alors —
 * « — » laissait croire que le texte était vide avant la première retouche.
 */
const NULL_MEANS_DEFAULT: Record<string, string> = {
    'BookListLayout.noticeText': DEFAULT_LIST_LAYOUT.noticeText,
    'BookListLayout.contactText': DEFAULT_LIST_LAYOUT.contactText,
    'CoupsDeCoeur.featuredTitle': FEATURED_SECTION,
};

export type AuditOperationValue = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE';

export const OPERATION_LABELS: Record<AuditOperationValue, string> = {
    CREATE: 'Création',
    UPDATE: 'Modification',
    DELETE: 'Suppression',
    RESTORE: 'Restauration',
};

/**
 * Model → French label, following the glossary: Orders are *demandes*,
 * Assignment are *attributions*.
 */
export const MODEL_LABELS: Record<string, string> = {
    User: 'Personne',
    // Adresse / Langue de lecteur are no longer traced as records of their own —
    // they are a field of the fiche that owns them (lib/audit/owned-collections.ts).
    // Kept so events written before that change still read as words for the
    // fortnight they survive in the table.
    Address: 'Adresse',
    ReaderLanguage: 'Langue de lecteur',
    Book: 'Livre',
    Genre: 'Genre',
    CoupsDeCoeur: 'Liste de livres',
    Orders: 'Demande',
    Assignment: 'Attribution',
    AssignmentReader: 'Lecteur d’attribution',
    Bill: 'Facture',
    Payment: 'Paiement',
    News: 'Actualité',
    Announcement: 'Annonce',
    AnnouncementComment: 'Commentaire d’annonce',
    Status: 'Statut',
    MediaFormat: 'Format de média',
    Civility: 'Civilité',
    SiteContact: 'Page Contact',
    BookListLayout: 'Mise en page des listes de livres',
    TeamMember: 'Membre de l’équipe',
    HistoryEvent: 'Événement de l’historique',
    PracticalInfo: 'Information pratique',
    MembershipOption: 'Option d’adhésion',
    AudioTrackEvent: 'Piste audio',
};

export const modelLabel = (model: string): string => MODEL_LABELS[model] ?? model;

/** Deep link to the screen where a traced record is edited, when there is one. */
export function recordHref(model: string, recordId: string): string | null {
    if (recordId === '*' || !/^\d+$/.test(recordId)) return null;
    switch (model) {
        case 'User':
            return `/admin/users/dossier/${recordId}`;
        case 'Book':
            return `/admin/books?book=${recordId}`;
        case 'Orders':
            return `/admin/orders?order=${recordId}`;
        case 'Assignment':
            return `/admin/assignments?assignment=${recordId}`;
        case 'Bill':
            return `/admin/bills?bill=${recordId}`;
        case 'Payment':
            return `/admin/payments?payment=${recordId}`;
        case 'CoupsDeCoeur':
            return `/admin/listes-de-livres`;
        case 'News':
            return `/admin/news?news=${recordId}`;
        case 'Announcement':
            return '/admin/annonces?etat=passees';
        case 'AnnouncementComment':
            return '/admin/annonces';
        // No standalone screen for one AudioTrackEvent row: it is a log line,
        // not a record, and this recordId points at nothing a URL can open. The
        // link comes from its label's `linked` instead, which names the book —
        // where the audio actually is managed. See lib/audit/record-labels.ts.
        default:
            return null;
    }
}

/** The bare essentials of `AuditRecordLabel` this module needs — kept structural
 *  rather than imported from `@/types` so this file stays free of a dependency
 *  on the DTO barrel. */
interface LinkedRecord {
    linked?: { model: string; recordId: string } | null;
}

/**
 * How a traced record names itself in a compact line — shared by the journal
 * and by the per-person detail drawer on /admin/stats, so the two views of the
 * same events never disagree on wording.
 *
 * Normally « Livre n°4549 ». A row that is merely ABOUT another record (a piste
 * audio event has no screen of its own) names that record instead, via
 * `recordLabel.linked` — « Piste audio · Livre n°4549 ».
 */
export function auditIdentity(model: string, recordId: string, recordLabel?: LinkedRecord | null): string {
    const linked = recordLabel?.linked ?? null;
    if (linked) return `${modelLabel(model)} · ${modelLabel(linked.model)} n°${linked.recordId}`;
    return recordId === '*' ? modelLabel(model) : `${modelLabel(model)} n°${recordId}`;
}

/** Where a traced record's link should lead: the linked record when there is one. */
export function auditHref(model: string, recordId: string, recordLabel?: LinkedRecord | null): string | null {
    const linked = recordLabel?.linked ?? null;
    return linked ? recordHref(linked.model, linked.recordId) : recordHref(model, recordId);
}

/**
 * Field → French label. Shared across models, because the same column name means
 * the same thing everywhere in this schema. Unknown fields fall back to their
 * own name rather than being hidden — an untranslated line still tells the truth.
 */
const FIELD_LABELS: Record<string, string> = {
    // identity / people
    name: 'Nom',
    firstName: 'Prénom',
    lastName: 'Nom de famille',
    email: 'E-mail',
    homePhone: 'Téléphone fixe',
    cellPhone: 'Téléphone mobile',
    memberType: 'Type de membre',
    accessLevel: 'Niveau d’accès',
    role: 'Rôle',
    civilityId: 'Civilité',
    civilityOther: 'Civilité (autre)',
    nonProfitAffiliation: 'Affiliation',
    notes: 'Notes',
    gestconteNotes: 'Notes Gestconte',
    gestconteId: 'Identifiant Gestconte',
    deletedAt: 'Date de suppression',
    passwordNeedsChange: 'Mot de passe à changer',

    // activity / availability
    activityStatus: 'Statut d’activité',
    activityChangedAt: 'Statut modifié le',
    isActive: 'Actif',
    isAvailable: 'Prend des attributions',
    availabilityNotes: 'Notes de disponibilité',
    unavailableFrom: 'Indisponible à partir du',
    unavailableUntil: 'Indisponible jusqu’au',
    specialization: 'Spécialisation',
    maxConcurrentAssignments: 'Attributions simultanées max',
    saveType: 'Logiciel d’enregistrement',

    // address
    addressLine1: 'Adresse',
    addressSupplement: 'Complément d’adresse',
    city: 'Ville',
    postalCode: 'Code postal',
    stateProvince: 'Région',
    country: 'Pays',
    isDefault: 'Adresse par défaut',
    // Synthetic: the whole set of adresses / langues carried by one fiche, which
    // is how both are traced (lib/audit/owned-collections.ts). Neither is a
    // column on User, so neither can collide with one.
    addresses: 'Adresses',
    languages: 'Langues',
    links: 'Liée à',
    // Synthetic too: the books of a liste de livres (CoupsDeCoeurBooks), traced
    // by difference — see COLLECTION_DELTAS below.
    booksAdded: 'Livres ajoutés',
    booksRemoved: 'Livres retirés',
    booksNoted: 'Notes modifiées',

    // books
    title: 'Titre',
    subtitle: 'Sous-titre',
    author: 'Auteur',
    publisher: 'Éditeur',
    publishedDate: 'Date de publication',
    isbn: 'ISBN',
    description: 'Description',
    available: 'Disponible',
    hiddenFromCatalogue: 'Masqué du catalogue public',
    pageCount: 'Nombre de pages',
    readingDurationMinutes: 'Durée de lecture (min)',
    audio_filepath: 'Chemin audio',
    audioLinkStatus: 'État du lien audio',
    audioCheckedAt: 'Audio vérifié le',
    audioTrackCount: 'Nombre de pistes',
    audioSizeKb: 'Poids de l’audio (Kio)',
    polly_audio_url: 'Audio de synthèse',
    needsReview: 'À vérifier',
    escalatedAt: 'Escaladé le',
    addedById: 'Ajouté par',
    source_access_id: 'Identifiant Access',
    id_arbre: 'Identifiant arbre',
    bookId: 'Livre',

    // audio track events
    action: 'Action',
    filename: 'Nom du fichier',
    newFilename: 'Nouveau nom',
    sizeBytes: 'Taille (octets)',
    durationSeconds: 'Durée de la piste (s)',
    performedById: 'Effectué par',

    // demandes / attributions
    aveugleId: 'Auditeur',
    catalogueId: 'Livre',
    orderId: 'Demande',
    assignmentId: 'Attribution',
    statusId: 'Statut',
    processedByStaffId: 'Traité par',
    readerId: 'Lecteur',
    assignedDate: 'Attribué le',
    requestReceivedDate: 'Demande reçue le',
    createdDate: 'Créée le',
    closureDate: 'Date de clôture',
    receptionDate: 'Date de réception',
    sentToReaderDate: 'Envoyée au lecteur le',
    returnedToECADate: 'Rendue aux ECA le',
    isDuplication: 'Duplication',
    lentPhysicalBook: 'Livre papier prêté',
    mediaFormatId: 'Format de média',
    deliveryMethod: 'Mode de remise',
    preferredDeliveryMethod: 'Mode de remise préféré',
    preferredMediaFormatId: 'Format de média préféré',

    // billing / payments
    clientId: 'Client',
    billId: 'Facture',
    state: 'État',
    creationDate: 'Date de création',
    issueDate: 'Date d’émission',
    paymentDate: 'Date de paiement',
    requestDate: 'Date de la demande',
    paymentReference: 'Référence de paiement',
    paymentMethod: 'Mode de paiement',
    invoiceAmount: 'Montant de la facture',
    billingStatus: 'Statut de facturation',
    amount: 'Montant',
    type: 'Type',
    cost: 'Coût',
    pages: 'Pages lues',
    billedPages: 'Pages comptées',
    pricePerPage: 'Prix par page',
    transferFee: 'Frais d’envoi',
    kind: 'Type de facture',
    currentBalance: 'Solde',
    paymentThreshold: 'Seuil de paiement',
    receiptNumber: 'Numéro de reçu',
    cotisationYear: 'Année de cotisation',
    isAllocated: 'Affecté',
    allocationDate: 'Date d’affectation',
    observations: 'Observations',
    deletionReason: 'Motif de suppression',
    exportDate: 'Date d’export',
    importDate: 'Date d’import',
    sourceVenteId: 'Identifiant vente (import)',
    sourceEcritureId: 'Identifiant écriture (import)',
    fiscalite: 'Fiscalité',
    comptable: 'Comptable',

    // content / CMS
    content: 'Contenu',
    body: 'Contenu',
    question: 'Question',
    publishedAt: 'Publié le',
    authorId: 'Auteur',
    remindOn: 'Rappel le',
    doneAt: 'Fait le',
    doneById: 'Fait par',
    endsOn: 'Dernier jour',
    withdrawnAt: 'Retirée le',
    withdrawnById: 'Retirée par',
    editedAt: 'Modifié le',
    deletedById: 'Supprimé par',
    announcementId: 'Annonce',
    active: 'Actif',
    sortOrder: 'Ordre',
    iconKey: 'Icône',
    colorTheme: 'Thème de couleur',
    audioPath: 'Chemin audio',
    section: 'Section',
    year: 'Année',
    highlightLabel: 'Libellé mis en avant',
    highlightValue: 'Valeur mise en avant',
    bullets: 'Points clés',
    ctaLabel: 'Libellé du bouton',
    ctaHref: 'Lien du bouton',
    orgName: 'Nom de l’organisation',
    orgSubtitle: 'Sous-titre',
    addressLines: 'Adresse',
    phones: 'Téléphones',
    hoursText: 'Horaires',
    metroText: 'Métro',
    busText: 'Bus',
    visitText: 'Visite',
    language: 'Langue',
    userId: 'Personne',
    createdAt: 'Créé le',
    // Mise en page des listes de livres (lib/books/listLayout.ts), en points.
    bodySize: 'Taille du texte',
    lineSpacing: 'Interligne (en % du corps)',
    spaceBeforeGenre: 'Espace avant un genre',
    spaceAfterGenre: 'Espace sous un genre',
    spaceBetweenBooks: 'Espace entre deux livres',
    genreSeparator: 'Entre deux genres',
    noticeText: 'Message de l’encadré',
    contactText: 'Pour adresser une demande',
    contactAtTop: 'Contact en tête, dans l’encadré',
    contactAtEnd: 'Contact à la fin de la liste',
    splitLongDescriptions: 'Présentations longues coupées entre deux pages',
    descriptionAlign: 'Alignement des présentations',
    // Liste de livres : le titre donné à sa section « À la une ».
    featuredTitle: 'Titre de la section « À la une »',
};

/** Reserved keys the extension writes instead of a real column. */
const RESERVED_FIELD_LABELS: Record<string, string> = {
    _count: 'Enregistrements concernés',
    _tronque: 'Contenu non tracé',
    _source: 'Restauré depuis l’événement',
};

export function fieldLabel(field: string): string {
    return RESERVED_FIELD_LABELS[field] ?? FIELD_LABELS[field] ?? field;
}

export const isReservedField = (field: string): boolean => field in RESERVED_FIELD_LABELS;

/**
 * The diff lines of an owned collection traced by difference
 * (`delta` in lib/audit/owned-collections.ts), per collection field. Each side
 * holds a JSON array of names: `added` on the « après » side, `removed` on the
 * « avant » side. `noted`, for a collection whose entries carry a remark
 * (`delta.note`), holds `[name, remark]` pairs on both sides, aligned: the
 * remark before, the remark after. Declared here rather than derived from
 * OWNED_COLLECTIONS, because the journal's client code reads it and that
 * module has no business in the browser bundle.
 */
export interface CollectionDeltaFields {
    added: string;
    removed: string;
    noted?: string;
}

export const COLLECTION_DELTAS: Record<string, CollectionDeltaFields> = {
    books: { added: 'booksAdded', removed: 'booksRemoved', noted: 'booksNoted' },
};

const DELTA_FIELDS = new Set(Object.values(COLLECTION_DELTAS).flatMap(({ added, removed }) => [added, removed]));
const NOTED_FIELDS = new Set(Object.values(COLLECTION_DELTAS).flatMap(({ noted }) => (noted ? [noted] : [])));

export const isCollectionDeltaField = (field: string): boolean => DELTA_FIELDS.has(field);

/** One side of a `noted` line: each entry's name and its remark on that side, or null when it isn't one. */
export function parseDeltaNotes(value: string | number | boolean | null): Array<[string, string | null]> | null {
    if (typeof value !== 'string') return null;
    try {
        const parsed: unknown = JSON.parse(value);
        const isPair = (pair: unknown): pair is [string, string | null] =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === 'string' &&
            (pair[1] === null || typeof pair[1] === 'string');
        return Array.isArray(parsed) && parsed.every(isPair) ? parsed : null;
    } catch {
        return null;
    }
}

/** The names one side of a delta line holds, or null when it isn't one. */
export function parseDeltaNames(value: string | number | boolean | null): string[] | null {
    if (typeof value !== 'string') return null;
    try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) && parsed.every((name) => typeof name === 'string') ? parsed : null;
    } catch {
        return null;
    }
}

/** Marker written in place of a value too long to keep. */
export const TRUNCATION_MARKER_RE = /^\[(texte de \d+ caractères|binaire|valeur illisible)\]$/;

/**
 * The zone every moment in the journal is read in — the same one
 * `formatDateTime` stamps the row's own timestamp with
 * (app/admin/stats/stats-utils.ts). Declared here rather than imported from
 * lib/stats.ts, which pulls in the Prisma runtime and would follow this module
 * into the browser bundle.
 *
 * Pinned rather than left to the viewer's locale: this is a French association
 * whose working day is the Paris day everywhere else in the app, and a row
 * whose header and whose diff disagreed about the hour would be unreadable.
 */
const DISPLAY_TIMEZONE = 'Europe/Paris';

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

/**
 * Is this stored value a DAY rather than a moment?
 *
 * Day-valued columns — an indisponibilité's two ends, a date d'attribution, une
 * date de paiement — are normalized to UTC midnight on the way in
 * (`toDayStart`, lib/users/activityStatus.ts). Rendering one with a time, in the
 * viewer's zone, does not merely add noise: west of UTC it moves the date, and
 * the journal reported an indisponibilité declared for the 20th as starting on
 * the 19th.
 *
 * A genuine timestamp landing exactly on UTC midnight is a once-a-day
 * coincidence and reads here as its bare date — still true, only less precise.
 */
const isStoredDay = (date: Date): boolean =>
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0;

/**
 * Enum columns → the label map that words their values, keyed on
 * `Model.champ`.
 *
 * Keyed on the MODEL too, not on the field name alone, because the same column
 * name carries different enums on different models: `type` is a PaymentType on
 * a Payment and a NewsType on a News, and a field-keyed lookup would confidently
 * word a paiement « Annonce ». FIELD_LABELS above can afford to be field-keyed —
 * it only ever has to say « Type » — but a wrong VALUE is worse than a raw one,
 * so every entry here names the model it belongs to.
 *
 * Only audited models can appear (lib/audit/config.ts); the event logs that
 * carry their own enums — BillEvent.fromState, UserActivityEvent.toStatus — are
 * their own history and never produce an AuditEvent.
 *
 * Every map is the same one the corresponding screen renders, so the journal
 * and the fiche can never word a status differently.
 */
const ENUM_VALUE_LABELS: Record<string, Record<string, string>> = {
    'User.memberType':              MEMBER_TYPE_LABELS,
    'User.accessLevel':             ACCESS_LEVEL_LABELS,
    'User.activityStatus':          USER_ACTIVITY_STATUS_LABELS,
    'User.preferredDeliveryMethod': DELIVERY_METHOD_LABELS,
    'User.saveType':                SAVE_TYPE_LABELS,
    'Book.audioLinkStatus':         AUDIO_LINK_STATUS_LABELS,
    'Bill.state':                   BILLING_STATUS_LABELS,
    'Bill.kind':                    BILL_KIND_LABELS,
    'Payment.type':                 PAYMENT_TYPE_LABELS,
    'Payment.paymentMethod':        PAYMENT_METHOD_LABELS,
    'Orders.deliveryMethod':        DELIVERY_METHOD_LABELS,
    'Orders.billingStatus':         ORDER_BILLING_STATUS_LABELS,
    'Assignment.deliveryMethod':    DELIVERY_METHOD_LABELS,
    'ReaderLanguage.language':      LANGUAGE_LABELS,
    'News.type':                    newsTypeLabels,
    'AudioTrackEvent.action':       AUDIO_TRACK_ACTION_LABELS,
    'TeamMember.section':           TEAM_SECTION_LABELS,
    'BookListLayout.genreSeparator': GENRE_SEPARATOR_LABELS,
    'BookListLayout.descriptionAlign': DESCRIPTION_ALIGN_LABELS,
};

/**
 * The French wording of an enum value, or null when this column isn't one — or
 * when it is but the value is unknown to the map. Falling back to null (and so
 * to the raw value) is deliberate: a row recorded under a since-removed enum
 * value must keep telling the truth rather than disappear behind a guess.
 */
function enumValueLabel(
    model: string | undefined,
    field: string | undefined,
    value: string
): string | null {
    if (!model || !field) return null;
    return ENUM_VALUE_LABELS[`${model}.${field}`]?.[value] ?? null;
}

/**
 * Human rendering of one diff side.
 *
 * `model` and `field` are what turn a stored enum into words — « Indisponible »
 * rather than « UNAVAILABLE ». They are optional so an unlabelled call still
 * renders something truthful, but every journal row should pass them.
 */
export function formatAuditValue(
    value: string | number | boolean | null,
    model?: string,
    field?: string
): string {
    if (value === null) return NULL_MEANS_DEFAULT[`${model}.${field}`] ?? '—';
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    if (typeof value === 'number') return String(value);

    if (field && isCollectionDeltaField(field)) {
        const names = parseDeltaNames(value);
        if (names) return names.length === 0 ? '—' : names.join(' · ');
    }
    if (field && NOTED_FIELDS.has(field)) {
        const notes = parseDeltaNotes(value);
        if (notes) {
            return notes.length === 0
                ? '—'
                : notes.map(([name, note]) => `${name} : ${note ?? '(aucune note)'}`).join(' · ');
        }
    }

    const asEnum = enumValueLabel(model, field, value);
    if (asEnum) return asEnum;

    // Dates reach the diff as ISO strings (lib/audit/diff.ts serializes every
    // Date with toISOString, so they always carry a Z).
    if (ISO_DATETIME_RE.test(value)) {
        const parsed = new Date(value);
        if (!Number.isNaN(parsed.getTime())) {
            return isStoredDay(parsed)
                ? formatDay(parsed) ?? value
                : parsed.toLocaleString('fr-FR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                      timeZone: DISPLAY_TIMEZONE,
                  });
        }
    }
    return value === '' ? '(vide)' : value;
}
