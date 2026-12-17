import { StickySubmitBar } from '@/components/ui/admin/StickySubmitBar';
import { TEXT_LINK } from '@/components/ui/admin/text-link';
import React, { useState, useId, useRef } from 'react';
import { useReferenceData } from '@/components/admin/ReferenceDataProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { RequiredMark } from "@/components/ui/admin/RequiredMark";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { AlertCircle, ExternalLink } from 'lucide-react';
import { DatePickerField } from '@/components/ui/admin/DatePickerField';
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { IntentLink } from '@/components/admin/IntentLink';
import { getBillingStatusLabel } from '@/lib/billing-enums';
import { DELIVERY_METHOD_VALUES, getDeliveryMethodLabel } from '@/lib/user-enums';
import { isLegacyValue } from '@/lib/select-options';
import type { BillingStatus } from '@prisma/client';
import { useFormToast } from '@/hooks/useFormToast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useDirtyTracking } from '@/hooks/useDiscardGuard';
import { useInvalidField } from '@/hooks/useInvalidField';
import { useRecordingAdvice } from '@/hooks/useRecordingAdvice';
import { RecordingAdviceNotice, recordingConflictConfirmText } from '@/components/ui/admin/RecordingAdviceNotice';
import type { RecordingContext, RecordingDecision } from '@/lib/orders/recordingAdvice';
import { useUserActivityGuard } from '@/hooks/useUserActivityGuard';
import { UserActivityGuardDialog } from '@/components/ui/admin/UserActivityGuardDialog';
import { MailingLabelButton } from '@/components/ui/admin/MailingLabelButton';

import { UserSearchCombobox } from '@/admin/UserSearchCombobox';
import { CotisationStatusPill } from '@/components/ui/admin/CotisationStatusPill';
import { BookSearchCombobox } from '@/admin/BookSearchCombobox';
import { BookAudioButton } from '@/admin/BookAudioButton';
import { BookUsageLinks } from '@/admin/BookUsageLinks';
import { getUserDisplayName } from '@/lib/users/displayName';
// Le statut n'est plus choisi dans un menu : deriveOrderStatus le tire de la date
// de clôture et de l'attribution, comme l'attribution tire le sien de ses dates.
// Avant, c'était l'inverse : on choisissait « Terminé » et la date se remplissait.
import { STATUS, deriveOrderStatus } from '@/lib/statusSync';
import { costSuggestion } from '@/lib/pricing';
import { parisDate } from '@/lib/paris-day';
import type { LastReopen } from '@/lib/lastReopen';
import { LastReopenLine } from '@/admin/LastReopenLine';
import { PagePricingFields } from '@/admin/PagePricingFields';
import { FilePostIts, type NoteFlush } from '@/admin/FilePostIts';
import { LinkedAnnouncements } from '@/admin/AnnouncementBoard';
import { type PagePricingForm, emptyPagePricing, pagePricingError } from '@/lib/orders/pagePricingForm';

// N3 — required fields, visual top→bottom.
const EDIT_FIELD_ORDER = ['aveugleId', 'catalogueId', 'deliveryMethod', 'mediaFormatId'];

export interface User {
    id: number;
    email: string;
    firstName?: string | null;
    lastName?: string | null;
    civility?: { name: string } | string | null;
    preferredMediaFormatId?: number | null;
    preferredDeliveryMethod?: 'RETRAIT' | 'ENVOI' | 'NON_APPLICABLE' | null;
}

export interface Book {
    id: number;
    title: string;
    author: string;
    audio_filepath?: string | null;
    /** Weight of the recording in Kio — drives the tarif conseillé. */
    audioSizeKb?: number | null;
}

export interface Status {
    id: number;
    name: string;
}

export interface MediaFormat {
    id: number;
    name: string;
}

export interface OrderFormData {
    aveugleId: number | null;
    catalogueId: number | null;
    requestReceivedDate: Date;
    statusId: number | null;
    isDuplication: boolean;
    mediaFormatId: number | null;
    deliveryMethod: 'RETRAIT' | 'ENVOI' | 'NON_APPLICABLE' | null;
    processedByStaffId: number | null;
    // createdDate: Date | null;
    closureDate: Date | null;
    cost: string;
    /** Tarification à la page ; décochée, la demande se tarife au poids et `cost` reste saisi. */
    pagePricing: PagePricingForm;
    billingStatus: 'UNBILLED' | 'BILLED' | 'UNBILLABLE';
    lentPhysicalBook: boolean;
    notes: string;
    /** Case « Facturer cette demande à … » — envoyée seulement quand elle est proposée. */
    billToNewClient?: boolean;
    /** Posée par « Rouvrir » seulement, jamais saisie dans le formulaire : la
     *  raison va sur l'événement REOPENED, plus dans les notes. */
    reopenReason?: string;
}

// Read-only context for the affectation linked to this order (if any).
// statusName comes straight from the Status table; reader is the current
// reader (most recent entry in the assignment's reader history).
export interface OrderAssignment {
    id: number;
    statusId: number;
    statusName: string;
    reader?: { id: number; name: string | null } | null;
    sentToReaderDate?: string | null;
    returnedToECADate?: string | null;
    notes?: string | null;
}

interface OrderFormBackendBaseProps {
    initialData?: OrderFormData;
    /** Order id when editing — lets the recording-duplicate check ignore self. */
    currentOrderId?: number;
    onSubmit: (formData: OrderFormData) => Promise<number>;
    submitButtonText: string;
    loadingText: string;
    onSuccess?: (orderId: number, isDeleted?: boolean) => void;
    onDelete?: () => Promise<void>;
    showDelete?: boolean;
    // Pre-fetched selections to avoid additional API calls
    initialSelectedUser?: User | null;
    initialSelectedBook?: Book | null;
    initialSelectedStaff?: User | null;
    // Linked bill (read-only context)
    initialBill?: { id: number; state: string } | null;
    // Linked attribution (read-only context). `null` = none; `undefined` = not
    // known yet (still loading, or creating) — the derived statut then falls back
    // to the saved one rather than flashing « Attente envoi vers lecteur ».
    initialAssignment?: OrderAssignment | null;
    /** Dernière réouverture, affichée sous le statut (lib/lastReopen.ts). */
    lastReopen?: LastReopen | null;
    /** Greys out and disables every field/button — set when the demande is soft-deleted. */
    readOnly?: boolean;
    /** Tenu à jour tant que le formulaire diffère de ce qu'il a chargé (useDiscardGuard). */
    dirtyRef?: React.RefObject<boolean>;
}

// Euro display helpers: keep only digits + one decimal separator while typing,
// then pad to 2 decimals on blur. The € sign is a visual adornment, never stored.
export const sanitizeDecimal = (v: string): string => {
    const raw = (v ?? '').replace(/[^0-9.,]/g, '').replace(',', '.');
    const parts = raw.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
};
export const formatEuro2 = (v: string | null | undefined): string => {
    if (v == null || String(v).trim() === '') return '';
    const n = parseFloat(String(v).replace(',', '.'));
    return Number.isNaN(n) ? '' : n.toFixed(2);
};

/** Le jour local d'une date de clôture, pour comparer sans l'heure (null = pas de date). */
function dayKey(date: Date | string | null | undefined): string | null {
    if (!date) return null;
    const d = new Date(date);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// La facture citée dans une note du formulaire, ouverte dans un nouvel onglet comme
// « Voir la facture » plus bas : la demande en cours de saisie ne se perd pas.
function BillLink({ billId, children }: { billId: number; children: React.ReactNode }) {
    return (
        <IntentLink
            href={`/admin/bills?bill=${billId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline underline-offset-2 hover:opacity-80"
        >
            {children}
        </IntentLink>
    );
}

export function OrderFormBackendBase({
                                         initialData,
                                         currentOrderId,
                                         onSubmit,
                                         submitButtonText,
                                         loadingText,
                                         onSuccess,
                                         onDelete,
                                         showDelete,
                                         initialSelectedUser,
                                         initialSelectedBook,
                                         initialSelectedStaff,
                                         initialBill,
                                         initialAssignment,
                                         lastReopen,
                                         readOnly = false,
                                         dirtyRef,
                                     }: OrderFormBackendBaseProps) {
    const [isLoading, setIsLoading] = useState(false);
    const { toastError, toastFailure } = useFormToast();
    const confirm = useConfirm();
    const { registerField, focusFirstInvalid } = useInvalidField();
    // Préfixe des ids qui relient chaque libellé obligatoire à son champ.
    const uid = useId();
    const {
        blocked: activityBlocked,
        role: activityRole,
        requireActive,
        resolveAndClose: closeActivityGuard,
    } = useUserActivityGuard();

    // ── Ce que la facture liée verrouille ───────────────────────────────
    // Le verrou suit l'ÉTAT de la facture, pas le rattachement. Une demande
    // rejoint le brouillon de son auditeur toute seule dès qu'un permanent la
    // passe « Terminé », et un brouillon n'a jamais quitté ECA : verrouiller au
    // rattachement figerait la demande à l'instant même où on la termine. La
    // frontière est l'émission — sauf pour deux champs qui ne rendent pas le
    // document périmé mais FAUX sur qui doit quoi, et qui sont donc verrouillés
    // dès le brouillon : l'auditeur (il décide de quelle facture la demande
    // relève) et « Non facturable » (le montant resterait compté dans le total).
    //
    // Les mêmes règles sont appliquées côté serveur (lib/billing.ts), qui refuse
    // de toute façon. Ceci n'en est que le rappel de tous les jours — grisé plutôt
    // qu'annoncé après coup, parce que la règle est connue avant que le permanent
    // ne remplisse quoi que ce soit.
    const hasBill = !!initialBill;
    const billIssued = hasBill && initialBill!.state !== 'DRAFT';
    // Cost is locked while the linked bill is finalized (payée/soldée); reopen to edit.
    const costLocked = initialBill?.state === 'PAID' || initialBill?.state === 'SOLDE';
    // Le statut ENREGISTRÉ, pas celui en cours de saisie : c'est lui qui dit si la
    // demande est déjà partie sur une facture en tant que prestation rendue.
    const savedStatusIsTermine = initialData?.statusId === STATUS.TERMINE;
    // Revenir en arrière depuis « Terminé » : refusé sur une facture émise…
    const statusRollbackLocked = savedStatusIsTermine && billIssued;
    // …et permis sur un brouillon, mais la demande en sort — annoncé avant, pas après.
    const statusRollbackDetaches = savedStatusIsTermine && hasBill && !billIssued;

    // True only right after picking a book that already has audio auto-checks the
    // « Duplication » box — drives the "cochée automatiquement" banner. Reset once
    // the admin touches the checkboxes, and never set when merely opening an existing
    // order, so the banner doesn't nag on every (already-duplication) order.
    const [dupAutoChecked, setDupAutoChecked] = useState(false);

    // Cochée par défaut : voir offerBillToNewClient plus bas.
    const [billToNewClient, setBillToNewClient] = useState(true);

    // Form data state
    const [formData, setFormData] = useState<OrderFormData>(() =>
        initialData
            ? { ...initialData, cost: formatEuro2(initialData.cost) }
            : {
                aveugleId: initialSelectedUser?.id ?? null,
                catalogueId: null,
                requestReceivedDate: new Date(),
                statusId: null,
                isDuplication: false,
                mediaFormatId: null,
                deliveryMethod: null,
                processedByStaffId: null,
                //createdDate: new Date(),
                closureDate: null,
                cost: '3.00',
                pagePricing: emptyPagePricing(),
                billingStatus: 'UNBILLED',
                lentPhysicalBook: false,
                notes: '',
            }
    );
    // La note s'enregistre seule, depuis son post-it (FilePostIts) : elle ne
    // compte pas parmi les modifications du formulaire — sinon l'enregistrer
    // laisserait croire à des changements en attente. Son brouillon, lui,
    // compte : fermer la fenêtre le perdrait.
    const [noteDraftDirty, setNoteDraftDirty] = useState(false);
    const { markSaved } = useDirtyTracking([{ ...formData, notes: null }, noteDraftDirty], dirtyRef);
    // La dernière note enregistrée, lue à l'envoi du formulaire : l'état React
    // de cet envoi-là ne l'a pas encore vue si elle vient d'être enregistrée.
    const savedNoteRef = useRef(initialData?.notes ?? '');
    const noteFlushRef = useRef<NoteFlush>(null);

    // ── Statut dérivé (voir deriveOrderStatus) ──────────────────────────────
    // L'attribution arrive avec la demande (EditOrderModal, include=assignment),
    // donc connue au montage. Garde-fou si un appelant ne la fournit pas : tant
    // qu'elle n'est pas connue, une demande d'enregistrement sans date garde son
    // statut enregistré plutôt que d'afficher « Attente envoi vers lecteur ».
    // Une création n'a pas d'attribution, par définition.
    const assignmentUnknown = !!initialData && initialAssignment === undefined;
    const assignmentStatusId = initialAssignment?.statusId ?? null;
    // Le statut ne se déduit que si la session touche ce dont il dépend — la date
    // de clôture ou le type —, comme PUT /api/orders/[id]. Sinon on renvoie le
    // statut enregistré : une ancienne demande reprise d'Access dont la paire
    // statut/date n'a jamais été cohérente (« Terminé » sans date, par exemple)
    // basculait à la première note modifiée — rouverte, retirée de son brouillon,
    // ou refusée tout court sur une facture émise.
    const dependsOnTouched = (data: OrderFormData): boolean =>
        !initialData ||
        data.isDuplication !== initialData.isDuplication ||
        dayKey(data.closureDate) !== dayKey(initialData.closureDate);
    // Une fonction et non une simple valeur : la réouverture envoie un état qui
    // n'est pas encore celui du formulaire (date effacée), voir submitForm. Elle
    // redéduit toujours (`rederive`) : une demande « Terminé » sans date n'a pas de
    // date à effacer, et c'est pourtant bien ce qu'on lui demande de quitter.
    const statusFor = (data: OrderFormData, rederive = false): number =>
        !rederive && !dependsOnTouched(data) && initialData!.statusId != null
            ? initialData!.statusId
            : assignmentUnknown && !data.isDuplication && !data.closureDate
                ? (initialData!.statusId ?? STATUS.ATTENTE)
                : deriveOrderStatus({
                    isDuplication: data.isDuplication,
                    hasClosureDate: !!data.closureDate,
                    assignmentStatusId,
                });
    const derivedStatusId = statusFor(formData);

    // « Rouvrir la demande » : le pendant de « Rouvrir l'attribution ». Rouvrir =
    // effacer la date de clôture, donc le statut retombe sur ce que dit
    // l'attribution ; la raison, facultative, rejoint les notes — OrderEvent n'a
    // pas de champ texte, et c'est là que le prochain permanent la lira.
    const [reopenOpen, setReopenOpen] = useState(false);
    const [reopenReason, setReopenReason] = useState('');

    // ── Auditeur changé sur une demande déjà terminée, hors facture ─────────
    // Elle ne rejoindra plus de brouillon toute seule (l'accrual ne réagit qu'au
    // PASSAGE à « Terminé »), donc on propose de la facturer au nouvel auditeur —
    // case cochée, parce que c'est le cas courant : la demande était au mauvais
    // nom, on l'a retirée de sa facture pour la corriger. Décochable, parce qu'une
    // demande « Terminé » sans facture peut aussi être un reliquat d'Access déjà
    // réglé, qu'une correction d'historique ne doit pas refacturer. Le serveur
    // applique la même condition (billToNewClient, PUT /api/orders/[id]).
    const offerBillToNewClient =
        !!initialData &&
        !hasBill &&
        savedStatusIsTermine &&
        derivedStatusId === STATUS.TERMINE &&
        formData.aveugleId != null &&
        formData.aveugleId !== initialData.aveugleId &&
        formData.billingStatus !== 'UNBILLABLE';

    // Options data
    const { statuses, mediaFormats } = useReferenceData();

    // Selected display values
    const [selectedUser, setSelectedUser] = useState<User | null>(initialSelectedUser || null);
    const [selectedBook, setSelectedBook] = useState<Book | null>(initialSelectedBook || null);
    const [selectedStaff] = useState<User | null>(initialSelectedStaff || null);

    const audioAlreadyExists = Boolean(selectedBook?.audio_filepath);

    // ── Mises en garde « enregistrement » ───────────────────────────────
    // On ne décide plus ici de les montrer ou non : on donne au hook la décision
    // saisie et la décision ENREGISTRÉE, et il ne fabrique un avis que tant que
    // la première s'écarte de la seconde. Ouvrir une demande d'enregistrement
    // pour la modifier ne produit donc aucun avis — c'est elle, l'enregistrement
    // dont on l'avertirait. Le raisonnement complet est dans
    // lib/orders/recordingAdvice.ts ; la règle n'existe qu'à cet endroit-là,
    // pour qu'elle ne puisse plus disparaître d'un coup de ménage dans le JSX.
    const recordingContext = React.useMemo<RecordingContext>(
        () => ({
            catalogueId: formData.catalogueId,
            lentPhysicalBook: formData.lentPhysicalBook,
            isDuplication: formData.isDuplication,
            bookHasAudio: audioAlreadyExists,
        }),
        [formData.catalogueId, formData.lentPhysicalBook, formData.isDuplication, audioAlreadyExists]
    );
    const savedRecordingDecision = React.useMemo<RecordingDecision | null>(
        () =>
            initialData
                ? {
                    catalogueId: initialData.catalogueId,
                    lentPhysicalBook: initialData.lentPhysicalBook,
                    isDuplication: initialData.isDuplication,
                }
                : null,
        [initialData]
    );
    const recordingCurrent = React.useMemo(() => [recordingContext], [recordingContext]);
    const {
        adviceFor: recordingAdviceFor,
        conflicts: recordingConflicts,
        blockingRecordingFor,
        recordingUnderWayFor,
    } = useRecordingAdvice({
        current: recordingCurrent,
        saved: savedRecordingDecision,
        excludeOrderId: currentOrderId,
    });
    const recordingAdvice = recordingAdviceFor(recordingContext);

    const handleUserSelect = async (user: User) => {
        // Vetoed selections return false so the picker stays open (N.B. the
        // activity-guard dialog takes over the screen in that case).
        const proceed = await requireActive(user.id, 'aveugle');
        if (!proceed) return false;

        setSelectedUser(user);
        setFormData((prev) => ({
            ...prev,
            aveugleId: user.id,
            // Seed the demande's media format from the person's preference, but
            // only as a default: don't clobber a format the admin already chose.
            mediaFormatId:
                user.preferredMediaFormatId != null && !prev.mediaFormatId
                    ? user.preferredMediaFormatId
                    : prev.mediaFormatId,
            // Same idea for delivery method. NON_APPLICABLE is no longer a valid
            // demande option, so only seed RETRAIT/ENVOI.
            deliveryMethod:
                (user.preferredDeliveryMethod === 'RETRAIT' || user.preferredDeliveryMethod === 'ENVOI') && !prev.deliveryMethod
                    ? user.preferredDeliveryMethod
                    : prev.deliveryMethod,
        }));
    };

    const handleBookSelect = async (book: Book) => {
        // The search results are lightweight; fetch the full book so we know
        // whether it already has an audio file.
        let full: Book = book;
        try {
            const res = await fetch(`/api/books/${book.id}`);
            if (res.ok) full = await res.json();
        } catch (err) {
            console.error('Error fetching book details:', err);
        }

        setSelectedBook(full);

        // Une demande qui a déjà une attribution est un enregistrement, et le serveur
        // refuse de la basculer en duplication (guardDuplicationFlip). Corriger son
        // livre vers un titre déjà enregistré ne doit donc pas cocher la case — sinon
        // la correction elle-même serait refusée.
        const autoDuplication = Boolean(full.audio_filepath) && !initialAssignment;
        // Only when we actually auto-check duplication here should the
        // "cochée automatiquement" banner show.
        setDupAutoChecked(autoDuplication);
        // Le tarif dépend du poids de l'enregistrement : en changeant de livre on
        // l'aligne sur le nouveau, sinon le coût du livre précédent resterait là
        // sans que personne le remarque. Ça reste une proposition — le champ est
        // libre juste en dessous.
        //
        // Jamais sur une facture émise, payée ou soldée : le montant est parti chez
        // l'auditeur, et changer de livre après coup corrige une erreur des ECA —
        // l'auditeur n'a pas à la payer. Le coût facturé reste, et le formulaire le dit.
        const suggested = costSuggestion(full.audioSizeKb);
        setFormData(prev => ({
            ...prev,
            catalogueId: full.id,
            // Audio already exists -> default this to a duplication (not forced;
            // the admin can uncheck it, e.g. for a re-recording / re-read).
            ...(autoDuplication ? { isDuplication: true, lentPhysicalBook: false } : {}),
            ...(suggested && !billIssued ? { cost: suggested.value } : {}),
        }));
    };


    const handleDuplicationChange = (checked: boolean) => {
        // The admin is now deciding manually — the auto-check banner no longer applies.
        setDupAutoChecked(false);
        // Le statut suit tout seul (deriveOrderStatus) : une duplication sans date
        // est « À faire », un enregistrement repart de son attribution.
        setFormData(prev => ({
            ...prev,
            isDuplication: checked,
            lentPhysicalBook: checked ? false : prev.lentPhysicalBook,
        }));
    };

    const handleRecordingChange = (checked: boolean) => {
        // The admin is now deciding manually — the auto-check banner no longer applies.
        setDupAutoChecked(false);
        setFormData(prev => ({
            ...prev,
            lentPhysicalBook: checked,
            isDuplication: checked ? false : prev.isDuplication,
        }));
    };

    // Sur une demande enregistrée « Terminé », la date se corrige d'un jour mais ne
    // s'efface pas d'ici : rouvrir passe par « Rouvrir la demande », qui dit ce que
    // la réouverture entraîne (facture) et en garde la raison. Sur une facture émise
    // elle ne s'efface pas du tout — guardOrderLeavingTermineOnBill le refuse côté
    // serveur. Le calendrier rend `undefined` quand on reclique le jour choisi : on
    // l'ignore dans ces cas-là.
    const setClosureDate = (date: Date | null) => {
        if (!date && savedStatusIsTermine) return;
        setFormData(prev => ({ ...prev, closureDate: date }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);

        // N3 — collect failing required fields in visual order.
        const invalid: string[] = [];
        if (!formData.aveugleId) invalid.push('aveugleId');
        if (!formData.catalogueId) invalid.push('catalogueId');
        if (!formData.mediaFormatId) invalid.push('mediaFormatId');
        if (!formData.deliveryMethod) invalid.push('deliveryMethod');

        if (invalid.length) {
            const messages: Record<string, string> = {
                aveugleId: 'Veuillez sélectionner un auditeur',
                catalogueId: 'Veuillez sélectionner un livre',
                mediaFormatId: 'Veuillez sélectionner un format média',
                deliveryMethod: 'Veuillez sélectionner une méthode de livraison',
            };
            const firstName = EDIT_FIELD_ORDER.find((n) => invalid.includes(n)) ?? invalid[0];
            const msg = messages[firstName];
            toastError(msg);
            focusFirstInvalid(EDIT_FIELD_ORDER, new Set(invalid), msg);
            setIsLoading(false);
            return;
        }

        // guardOrderCompletion (lib/statusSync.ts) : la date ferait passer la demande
        // « Terminé » alors que l'enregistrement n'est pas revenu. Dit ici plutôt
        // qu'en 409 générique — même principe que readerBlocksAdvance côté attribution.
        if (closureBlocksSave) {
            toastError(closureBlockedMessage);
            setIsLoading(false);
            return;
        }

        // Warn before creating a SECOND active recording demande for this book.
        // Même porte que l'avis affiché dans le formulaire : modifier une demande
        // sans toucher à sa décision d'enregistrement ne demande rien à personne.
        const conflicts = await recordingConflicts();
        if (conflicts.length > 0) {
            if (!(await confirm({
                title: 'Une demande d’enregistrement est déjà en cours',
                description: recordingConflictConfirmText(conflicts, []),
            }))) {
                setIsLoading(false);
                return;
            }
        }

        // Une duplication n'a pas de lecture : sa saisie de pages, gardée en mémoire,
        // ne la concerne pas et ne doit ni la bloquer ni partir au serveur.
        const pageError = formData.isDuplication ? null : pagePricingError(formData.pagePricing);
        if (pageError) {
            toastError(pageError);
            setIsLoading(false);
            return;
        }

        await submitForm();
    };

    // `overrides` : des champs posés par un geste plutôt que saisis — la
    // réouverture (handleReopenConfirm) efface la date dans le même envoi que le
    // reste du formulaire, sans attendre un re-rendu. Comme submitForm côté
    // attribution.
    const submitForm = async (overrides?: Partial<OrderFormData>, rederive = false) => {
        setIsLoading(true);
        try {
            // Une note restée ouverte s'enregistre d'abord ; refusée, rien ne part.
            if (noteFlushRef.current && !(await noteFlushRef.current.flush())) return;
            const data: OrderFormData = { ...formData, notes: savedNoteRef.current, ...overrides };
            // statusId n'est jamais saisi : c'est toujours la valeur que
            // deriveOrderStatus tire de ces mêmes données.
            const submitted: OrderFormData = { ...data, statusId: statusFor(data, rederive) };
            const newOrderId = await onSubmit(
                offerBillToNewClient ? { ...submitted, billToNewClient } : submitted
            );
            markSaved();
            if (onSuccess) {
                onSuccess(newOrderId);
            }
        } catch (err) {
            // The onSubmit wrapper already shows a detailed error toast; only
            // what it could not see (a lost connection) is reported here.
            toastFailure(err);
            return;
        } finally {
            setIsLoading(false);
        }
    };

    const handleReopenConfirm = async () => {
        setReopenOpen(false);
        // Une note ouverte s'enregistre d'abord, le formulaire déjà verrouillé :
        // sinon son bouton restait cliquable pendant ce premier envoi. La raison,
        // elle, ne touche plus à la note : elle part avec la date effacée et se
        // lit sous le statut (OrderEvent.reason, lastReopen).
        setIsLoading(true);
        if (noteFlushRef.current && !(await noteFlushRef.current.flush())) {
            setIsLoading(false);
            return;
        }
        void submitForm({ closureDate: null, reopenReason: reopenReason.trim() }, true);
    };

    const handleDeleteClick = async () => {
        if (!onDelete) return;

        if (await confirm({
            title: selectedBook?.title ? `Supprimer la demande « ${selectedBook.title} » ?` : 'Supprimer cette demande ?',
            // Soft delete (DELETE /api/orders/[id]) — OrderDeletedNotice restores it.
            description: 'Elle disparaîtra des listes, mais pourra être restaurée.',
            confirmLabel: 'Supprimer',
            destructive: true,
        })) {
            setIsLoading(true);
            try {
                await onDelete();
            } catch (err) {
                toastFailure(err, 'Suppression impossible');
            } finally {
                setIsLoading(false);
            }
        }
    };

    // Tarif conseillé : 3 € par CD entamé (lib/pricing.ts, lib/cd-capacity.ts). Null
    // tant que le poids du livre est inconnu — mieux vaut ne rien annoncer qu'un
    // tarif fondé sur un dossier jamais synchronisé.
    const tarif = costSuggestion(selectedBook?.audioSizeKb);
    // On ne signale l'écart que s'il est réel : le champ est saisi à la main, donc
    // « 6 » et « 6.00 » sont le même montant et ne doivent pas déclencher l'alerte.
    const costDiffersFromTarif =
        tarif != null && !costLocked && formatEuro2(formData.cost) !== tarif.value;

    // Livre corrigé sur une demande existante. Rien n'est bloqué — c'est un geste de
    // correction — mais deux conséquences se voient mal depuis ce formulaire :
    // l'attribution suit (le serveur la réaligne), et une facture déjà partie garde
    // son coût tout en étant à réimprimer.
    const bookChanged = !!initialData && formData.catalogueId !== initialData.catalogueId;
    // Le lecteur a le livre en main, ou l'a déjà rendu enregistré : l'enregistrement
    // porte sur l'ancien titre.
    const assignmentUnderway =
        !!initialAssignment &&
        (!!initialAssignment.reader || !!initialAssignment.sentToReaderDate || !!initialAssignment.returnedToECADate);

    // A duplication is normally « À faire » — do it now. The exception is a book
    // with no audio yet because a lecteur is still recording it: nothing can be
    // copied until that comes back. A closed demande is excluded — it waits for
    // nothing. Same rule as the list badge (lib/orders/duplicationBlocked.ts);
    // derived, never stored.
    const demandeIsClosed = derivedStatusId === STATUS.TERMINE;

    // La saisie « à la page » survit au passage en duplication (cochée par le choix
    // d'un livre déjà enregistré, par exemple) : elle reste dans formData, mais n'est
    // ni affichée ni envoyée tant que la demande est une duplication.
    const pagePricingActive = formData.pagePricing.pageBased && !formData.isDuplication;

    // ── La date de clôture : le seul champ qui fait bouger le statut ici ─────
    // Une duplication peut être close à tout moment. Un enregistrement seulement
    // une fois l'attribution « Terminé » — l'enregistrement est revenu aux ECA —,
    // ce que guardOrderCompletion exige de toute façon. Une date déjà présente
    // reste modifiable (et effaçable) même hors de ce cas : une demande reprise
    // d'Access peut porter n'importe quelle paire, et c'est ici qu'on la corrige.
    // De même pour une demande déjà enregistrée « Terminé » sans date : on peut lui
    // donner la sienne sans qu'elle change de statut.
    const recordingIsBack = assignmentStatusId === STATUS.TERMINE;
    const closureDateEnabled =
        formData.isDuplication || recordingIsBack || !!formData.closureDate || savedStatusIsTermine;
    // La date est là, mais l'enregistrement, lui, n'est pas revenu.
    const closureBlocked =
        !formData.isDuplication && !!formData.closureDate && !assignmentUnknown && !recordingIsBack;
    // Refusé seulement si l'enregistrement CHANGERAIT le statut, comme le serveur
    // (guardOrderCompletion n'y regarde que sur un vrai changement) : une demande
    // déjà « Terminé » reprise d'Access reste modifiable pour ses notes.
    const closureBlocksSave = closureBlocked && derivedStatusId !== initialData?.statusId;
    const closureBlockedMessage = assignmentStatusId === null
        ? "Cette demande d'enregistrement n'a pas d'attribution : créez-la et terminez-la (date de retour aux ECA) avant de renseigner la date de clôture."
        : "L'attribution n'est pas terminée : l'enregistrement doit être revenu aux ECA (date de retour sur l'attribution) avant que la demande puisse être close.";

    const statusName = (id: number | null | undefined) =>
        statuses.find((s) => s.id === id)?.name ?? '—';
    // On vient de toucher la date ou le type, et le statut enregistré ne
    // correspond plus : dire ce que l'enregistrement va changer. (Sans y toucher,
    // statusFor renvoie le statut enregistré, donc rien ne s'annonce.)
    const statusWillChange =
        !!initialData && !assignmentUnknown && derivedStatusId !== initialData.statusId;

    // Offert sur une demande ENREGISTRÉE « Terminé », avec ou sans date — comme
    // « Rouvrir l'attribution » sur une attribution terminée. Une date saisie dans
    // cette session, elle, s'efface par « Effacer » à côté du champ.
    const canReopen = !!initialData && !readOnly && savedStatusIsTermine;
    // Ce que la demande redeviendra une fois la date effacée.
    const reopenedStatusId = statusFor({ ...formData, closureDate: null }, true);

    const duplicationAwaitsAudio = formData.isDuplication && !audioAlreadyExists && !demandeIsClosed;
    const blockingRecording = duplicationAwaitsAudio ? blockingRecordingFor(formData.catalogueId) : null;
    // Rien à copier et personne pour l'enregistrer — comme sur le formulaire de
    // création, seulement une fois la vérification revenue (`false`, pas `null`).
    const noRecordingPlanned = duplicationAwaitsAudio && recordingUnderWayFor(formData.catalogueId) === false;

    return (
        <>
        <div>
                {/* Les annonces en cours qui citent la demande, puis la note, en
                    post-it, et celle de l'attribution — avant le bandeau et le
                    premier champ : c'est ce qu'on doit avoir lu avant de toucher à
                    quoi que ce soit (LinkedAnnouncements, FilePostIts). */}
                {currentOrderId && (
                <div className="mb-4 space-y-3">
                    <LinkedAnnouncements kind="order" id={currentOrderId} />
                    <FilePostIts
                        note={formData.notes}
                        saveUrl={`/api/orders/${currentOrderId}/note`}
                        onSaved={(notes) => {
                            savedNoteRef.current = notes;
                            setFormData((f) => ({ ...f, notes }));
                        }}
                        onDraftDirtyChange={setNoteDraftDirty}
                        flushRef={noteFlushRef}
                        disabled={readOnly}
                        linkedNote={initialAssignment?.notes ? {
                            title: "Note de l'attribution",
                            text: initialAssignment.notes,
                            href: `/admin/assignments?assignment=${initialAssignment.id}`,
                            linkLabel: "Voir l'attribution",
                        } : null}
                    />
                </div>
                )}

                {/* Un seul bandeau pour dire pourquoi le formulaire n'est pas tout à fait
                    le même aujourd'hui ; le détail de chaque verrou reste sous le champ
                    concerné. Rien pour un brouillon : il n'est jamais sorti d'ECA, et
                    l'annoncer ferait passer pour une contrainte ce qui n'est qu'un cumul
                    en cours. */}
                {billIssued && initialBill && (
                    <Alert className="mb-4 bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800">
                        <AlertCircle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                        <AlertDescription className="text-amber-800 dark:text-amber-300">
                            Cette demande figure sur la{' '}
                            <BillLink billId={initialBill.id}>facture #{initialBill.id}</BillLink> (
                            {getBillingStatusLabel(initialBill.state as BillingStatus).toLowerCase()}), déjà
                            imprimée et envoyée à l&apos;auditeur. Le livre, la date et le coût restent
                            modifiables — le document devra alors être réimprimé. L&apos;auditeur est
                            verrouillé et la date de clôture ne peut plus être effacée : rouvrez la
                            facture et retirez-en la demande pour y toucher.
                        </AlertDescription>
                    </Alert>
                )}

                <form onSubmit={handleSubmit}>
                    {/* min-w-0 : un fieldset a par défaut `min-width: min-content` — le
                        champ le plus large du formulaire l'élargissait au-delà du modal
                        sur un téléphone, et tout le formulaire défilait de côté. */}
                    <fieldset disabled={readOnly} className="min-w-0 space-y-4 disabled:opacity-60">
                    {/* User Search (Aveugle) */}
                    <div className="space-y-2">
                        <label id={`${uid}-aveugle-label`} className="text-sm font-medium text-foreground">
                            Auditeur <RequiredMark />
                        </label>
                        <UserSearchCombobox<User>
                            value={selectedUser}
                            onSelect={handleUserSelect}
                            disabled={hasBill}
                            triggerRef={registerField('aveugleId')}
                            labelledBy={`${uid}-aveugle-label`}
                            viewHref={(user) => `/admin/users/dossier/${user.id}`}
                        />
                        {/* Une cotisation échue se voit ici, pas seulement dans le dossier :
                            une pastille qui ne dit rien tant que la cotisation est à jour,
                            et qui ne bloque rien — jamais une confirmation, que l'habitude
                            ferait cliquer sans lire. `key` : l'état de la pastille repart à
                            zéro quand on change d'auditeur. */}
                        {selectedUser && (
                            <div>
                                <CotisationStatusPill key={selectedUser.id} userId={selectedUser.id} lapsedOnly />
                            </div>
                        )}
                        {/* Sur une facture émise, le bandeau du haut dit déjà que
                            l'auditeur est verrouillé : la note ne reste que pour un
                            brouillon, qu'aucun bandeau n'annonce. */}
                        {hasBill && !billIssued && initialBill && (
                            <p className="text-sm text-amber-700 dark:text-amber-400">
                                Auditeur verrouillé : la demande figure sur la{' '}
                                <BillLink billId={initialBill.id}>facture #{initialBill.id}</BillLink>, qui
                                appartient à cet auditeur. Retirez-la de la facture pour le modifier.{' '}
                                <BillLink billId={initialBill.id}>
                                    Vous pouvez la voir ici
                                    <ExternalLink className="inline h-3 w-3 ml-1 align-[-1px]" aria-hidden="true" />
                                </BillLink>
                            </p>
                        )}
                        {offerBillToNewClient && selectedUser && (
                            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-900/20">
                                <div className="flex items-start gap-3">
                                    <Checkbox
                                        id="billToNewClient"
                                        checked={billToNewClient}
                                        onCheckedChange={(checked) => setBillToNewClient(checked === true)}
                                        className="mt-0.5 border-2 border-muted-foreground/40 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                                    />
                                    <label htmlFor="billToNewClient" className="text-sm text-foreground cursor-pointer leading-snug flex-1">
                                        <span className="font-medium">
                                            Facturer cette demande à {getUserDisplayName(selectedUser)}
                                        </span>
                                        <span className="block text-sm text-muted-foreground mt-1">
                                            {pagePricingActive
                                                ? 'Elle est terminée et ne figure sur aucune facture : sa facture sera créée à l’enregistrement, au stade pro-forma.'
                                                : 'Elle est terminée et ne figure sur aucune facture : elle sera ajoutée à son brouillon, ou un brouillon sera ouvert.'}{' '}
                                            Décochez si elle ne doit pas être facturée (ancienne demande déjà réglée,
                                            correction d&apos;historique) : elle restera « Terminé » sans facture.
                                        </span>
                                    </label>
                                </div>
                            </div>
                        )}
                        {/* The envelope this demande will go back in. Sits under the
                            auditeur — the person being written to — the same way the
                            audio button sits under the livre. */}
                        {selectedUser && (
                            <MailingLabelButton
                                userId={selectedUser.id}
                                shipment={
                                    currentOrderId
                                        ? {
                                            orderId: currentOrderId,
                                            title: selectedBook?.title,
                                            isDuplication: formData.isDuplication,
                                            mediaFormat: mediaFormats.find(
                                                (m) => m.id === formData.mediaFormatId
                                            )?.name,
                                        }
                                        : null
                                }
                                className="h-8 px-2.5 text-sm"
                            />
                        )}
                    </div>

                    {/* Request Received Date */}
                    <div className="space-y-2">
                        <label id={`${uid}-received-label`} className="text-sm font-medium text-foreground">
                            Date de réception <RequiredMark />
                        </label>
                        <DatePickerField
                            labelledBy={`${uid}-received-label`}
                            value={formData.requestReceivedDate}
                            onChange={(date) => date && setFormData({ ...formData, requestReceivedDate: date })}
                        />
                    </div>

                    {/* Book Search */}
                    <div className="space-y-2">
                        <label id={`${uid}-book-label`} className="text-sm font-medium text-foreground">
                            Livre <RequiredMark />
                        </label>
                        <BookSearchCombobox<Book>
                            value={selectedBook}
                            onSelect={handleBookSelect}
                            triggerRef={registerField('catalogueId')}
                            labelledBy={`${uid}-book-label`}
                            viewHref={(b) => `/admin/books?book=${b.id}`}
                        />
                        {/* The recordings of the book this demande is about, without
                            leaving the form. */}
                        {selectedBook && (
                            <BookAudioButton
                                bookId={selectedBook.id}
                                bookTitle={selectedBook.title}
                                size="sm"
                                // A demande on CD opens the ZIP on one folder per CD.
                                // Matched on the format's name, never its id.
                                defaultSplitByCd={
                                    mediaFormats.find((m) => m.id === formData.mediaFormatId)?.name === 'CDR'
                                }
                            />
                        )}
                        {/* Sur une demande existante seulement : les autres demandes et
                            attributions de ce livre, pour démêler un doublon de saisie.
                            Pas en création — ce n'est pas une mise en garde
                            d'enregistrement, et celles-là passent par RecordingAdvice
                            (.claude/rules/order-recording-warnings.md). */}
                        {/* Seulement s'il y a autre chose que cette demande et son
                            attribution : « 1 demande · 1 attribution » ne nommait qu'elles. */}
                        {currentOrderId && selectedBook && (
                            <BookUsageLinks
                                bookId={selectedBook.id}
                                beyond={
                                    bookChanged
                                        ? { orders: 0, assignments: 0 }
                                        : { orders: 1, assignments: initialAssignment ? 1 : 0 }
                                }
                            />
                        )}
                        {bookChanged && (initialAssignment || billIssued) && (
                            <div className="bg-amber-50 border border-amber-300 text-amber-900 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-200 p-3 rounded-lg text-sm space-y-2">
                                {initialAssignment && (
                                    <p>
                                        L&apos;attribution liée sera mise à jour avec ce livre.
                                        {assignmentUnderway && (
                                            <>
                                                {' '}Elle est déjà « {initialAssignment.statusName} »
                                                {initialAssignment.reader ? ` (lecteur : ${initialAssignment.reader.name || 'sans nom'})` : ''} :
                                                ce qui a été lu ou enregistré porte sur l&apos;ancien livre.
                                                Vérifiez que l&apos;enregistrement se trouve bien dans le dossier audio de ce livre-ci.
                                            </>
                                        )}
                                    </p>
                                )}
                                {billIssued && initialBill && (
                                    <p>
                                        La facture #{initialBill.id} est déjà{' '}
                                        {getBillingStatusLabel(initialBill.state as BillingStatus).toLowerCase()} : le
                                        coût facturé n&apos;est pas recalculé — l&apos;auditeur n&apos;a pas à payer une
                                        erreur de saisie. Pensez à réimprimer la facture pour que le livre corresponde.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Type de la demande */}
                    <div className="space-y-2 pt-4 border-t border-border">
                        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
                            Type de la demande
                        </h3>
                        <div className="space-y-4">
                            {dupAutoChecked && formData.isDuplication && (
                                <div className="bg-amber-50 border border-amber-300 text-amber-900 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-200 p-3 rounded-lg text-sm">
                                    Un fichier audio existe déjà pour ce livre. La case
                                    « Duplication » a été cochée automatiquement — décochez-la
                                    s&apos;il s&apos;agit d&apos;une réécoute / nouvel enregistrement.
                                </div>
                            )}
                            {/* Côte à côte, comme les deux boutons du formulaire de création. */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                                <div className="bg-card/50 p-4 rounded-lg border border-border">
                                    <div className="flex items-center space-x-3">
                                        <Checkbox
                                            id="isDuplication"
                                            checked={formData.isDuplication}
                                            onCheckedChange={handleDuplicationChange}
                                            className="border-2 border-muted-foreground/40 data-[state=checked]:bg-primary data-[state=checked]:border-primary w-6 h-6"
                                        />
                                        <label htmlFor="isDuplication" className="text-base font-bold text-foreground cursor-pointer leading-tight flex-1">
                                            Duplication
                                        </label>
                                    </div>
                                    {blockingRecording && blockingRecording.orderId !== null && (
                                        <p className="mt-2 ml-9 text-sm text-amber-700 dark:text-amber-400">
                                            À faire après l&apos;enregistrement : cet ouvrage n&apos;a pas encore de
                                            fichier audio et la demande d&apos;enregistrement n° {blockingRecording.orderId}{' '}
                                            attend son lecteur. La duplication ne pourra être faite qu&apos;au retour
                                            de l&apos;enregistrement.
                                        </p>
                                    )}
                                    {noRecordingPlanned && (
                                        <p className="mt-2 ml-9 text-sm text-amber-700 dark:text-amber-400">
                                            Aucun enregistrement prévu : cet ouvrage n&apos;a pas de fichier audio et
                                            personne ne l&apos;enregistre. S&apos;il doit être lu, il faut une demande
                                            d&apos;enregistrement.
                                        </p>
                                    )}
                                    {blockingRecording && blockingRecording.orderId === null && (
                                        <p className="mt-2 ml-9 text-sm text-amber-700 dark:text-amber-400">
                                            À faire après l&apos;enregistrement en cours : cet ouvrage n&apos;a pas encore
                                            de fichier audio et un enregistrement est en cours
                                            {blockingRecording.readerName ? ` (lecteur ${blockingRecording.readerName}` : ''}
                                            {blockingRecording.readerName && blockingRecording.sentToReaderDate
                                                ? `, envoyé le ${parisDate(blockingRecording.sentToReaderDate)}`
                                                : ''}
                                            {blockingRecording.readerName ? ')' : ''}. La duplication ne pourra
                                            être faite qu&apos;au retour de l&apos;enregistrement.
                                        </p>
                                    )}
                                </div>

                                <div className="bg-card/50 p-4 rounded-lg border border-border">
                                    <div className="flex items-center space-x-3">
                                        <Checkbox
                                            id="lentPhysicalBook"
                                            checked={formData.lentPhysicalBook}
                                            onCheckedChange={handleRecordingChange}
                                            className="border-2 border-muted-foreground/40 data-[state=checked]:bg-primary data-[state=checked]:border-primary w-6 h-6"
                                        />
                                        <label htmlFor="lentPhysicalBook" className="text-base font-bold text-foreground cursor-pointer leading-tight flex-1">
                                            Enregistrement
                                        </label>
                                    </div>
                                    <RecordingAdviceNotice advice={recordingAdvice} className="mt-2 ml-9" />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Attribution liée — read-only, au-dessus de la date de clôture et du
                        statut : c'est elle qui fait « En cours » puis « Attente envoi vers
                        auditeur ». Hidden for duplications: a duplication never has an
                        attribution, so showing it confuses the team. */}
                    {!formData.isDuplication && (
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-foreground">Attribution</label>
                            {initialAssignment ? (
                                <div className="flex items-center justify-between gap-3 px-3 py-2 bg-card border border-border rounded-md">
                                    <div className="text-sm text-foreground space-y-0.5">
                                        <div>
                                            <span className="text-foreground">{initialAssignment.statusName}</span>
                                            {initialAssignment.reader && (
                                                <span> — Lecteur : <span className="text-foreground">{initialAssignment.reader.name || 'Sans nom'}</span></span>
                                            )}
                                        </div>
                                        {initialAssignment.sentToReaderDate && (
                                            <div className="text-sm text-muted-foreground">
                                                Envoyé au lecteur le {format(new Date(initialAssignment.sentToReaderDate), 'dd/MM/yyyy', { locale: fr })}
                                            </div>
                                        )}
                                        {initialAssignment.returnedToECADate && (
                                            <div className="text-sm text-muted-foreground">
                                                Revenu aux ECA le {format(new Date(initialAssignment.returnedToECADate), 'dd/MM/yyyy', { locale: fr })}
                                            </div>
                                        )}
                                    </div>
                                    <IntentLink
                                        href={`/admin/assignments?assignment=${initialAssignment.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-sm font-medium text-blue-400 hover:text-blue-300 underline underline-offset-2 whitespace-nowrap"
                                    >
                                        Voir l&apos;attribution
                                    </IntentLink>
                                </div>
                            ) : (
                                <div className="px-3 py-2 bg-card border border-border rounded-md text-muted-foreground text-sm italic">
                                    {assignmentUnknown ? 'Chargement…' : 'Aucune attribution'}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Date de clôture et méthode de livraison côte à côte : l'une dit quand
                        la demande part chez l'auditeur, l'autre comment — comme « Date d'envoi
                        au lecteur » et sa méthode sur l'attribution. C'est la date, et non
                        plus un menu, qui fait passer la demande « Terminé » : le statut en
                        dessous en est déduit (deriveOrderStatus). */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-foreground">
                                Date de clôture (envoi à l&apos;auditeur)
                            </label>
                            {/* Le cas courant — on expédie aujourd'hui — reste à un clic,
                                comme quand choisir « Terminé » remplissait la date.
                                « Effacer » seulement pour une date saisie dans cette
                                session : une demande déjà close se rouvre par « Rouvrir la
                                demande », sous le statut, comme une attribution. */}
                            <DatePickerField
                                value={formData.closureDate}
                                onChange={setClosureDate}
                                disabled={!closureDateEnabled}
                                clearable={!savedStatusIsTermine}
                            />
                            {!closureDateEnabled && !assignmentUnknown && (
                                <p className="text-sm text-muted-foreground">
                                    {assignmentStatusId === null
                                        ? 'Renseignable une fois l’attribution créée et terminée (date de retour aux ECA).'
                                        : 'Renseignable une fois l’enregistrement revenu aux ECA (date de retour sur l’attribution).'}
                                </p>
                            )}
                            {closureBlocksSave && (
                                <p className="text-sm text-amber-700 dark:text-amber-400">
                                    {closureBlockedMessage}
                                </p>
                            )}
                        </div>

                        {/* Delivery Method */}
                        <div className="space-y-2">
                            <label id={`${uid}-delivery-label`} className="text-sm font-medium text-foreground">
                                Méthode de livraison <RequiredMark />
                            </label>
                            <Select
                                value={formData.deliveryMethod || ''}
                                onValueChange={(value) => setFormData({ ...formData, deliveryMethod: value as 'RETRAIT' | 'ENVOI' | 'NON_APPLICABLE'})}
                            >
                                <SelectTrigger ref={registerField('deliveryMethod')} id={`${uid}-delivery`} aria-labelledby={`${uid}-delivery-label ${uid}-delivery`} className="bg-field border-border text-foreground hover:bg-muted transition-colors">
                                    <SelectValue placeholder="Sélectionner une méthode" />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    <div className="py-1">
                                        <SelectItem
                                            value="RETRAIT"
                                            className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 border-b border-border/50 transition-colors"
                                        >
                                            <span className="font-medium">Retrait</span>
                                        </SelectItem>
                                        <SelectItem
                                            value="ENVOI"
                                            className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 transition-colors"
                                        >
                                            <span className="font-medium">Envoi</span>
                                        </SelectItem>
                                        {/* An older demande saved as NON_APPLICABLE keeps its option, so
                                            editing it doesn't show an empty required field and force a rewrite. */}
                                        {isLegacyValue(DELIVERY_METHOD_VALUES, formData.deliveryMethod) && (
                                            <SelectItem
                                                value={formData.deliveryMethod!}
                                                className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 border-t border-border/50 transition-colors"
                                            >
                                                <span className="font-medium">{getDeliveryMethodLabel(formData.deliveryMethod!)}</span>
                                            </SelectItem>
                                        )}
                                    </div>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {/* Statut — déduit, pas choisi : de la date de clôture et de l'attribution
                        (deriveOrderStatus). Affiché comme celui de l'attribution, avec le même
                        geste pour revenir en arrière. */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Statut</label>
                        <div
                            tabIndex={-1}
                            className="flex items-center w-full rounded-md bg-card/60 border border-border px-3 py-2 text-foreground cursor-not-allowed outline-none"
                            aria-readonly="true"
                        >
                            {statusName(derivedStatusId)}
                        </div>
                        <p className="text-sm text-muted-foreground">
                            {formData.isDuplication
                                ? 'Déterminé automatiquement par la date de clôture.'
                                : 'Déterminé automatiquement par l’attribution et la date de clôture.'}
                            {statusWillChange && (
                                <> Enregistré aujourd&apos;hui : « {statusName(initialData?.statusId)} » — il
                                deviendra « {statusName(derivedStatusId)} » à l&apos;enregistrement.</>
                            )}
                        </p>
                        {derivedStatusId === STATUS.ATTENTE && assignmentStatusId === null && !assignmentUnknown && (
                            <p className="text-sm text-muted-foreground">
                                La demande passera « En cours » dès que son attribution aura un lecteur
                                et une date d&apos;envoi.
                            </p>
                        )}
                        {derivedStatusId === STATUS.ATTENTE_AUDITEUR && (
                            <p className="text-sm text-amber-700 dark:text-amber-400">
                                L&apos;enregistrement est revenu du lecteur mais n&apos;a pas encore été
                                expédié à l&apos;auditeur. Renseignez la date de clôture le jour de
                                l&apos;expédition : la demande passera « Terminé »
                                {/* Le retour du lecteur ne facture rien : des permanents la
                                    cherchaient sur les factures dès ce moment-là. */}
                                {!hasBill && formData.billingStatus !== 'UNBILLABLE'
                                    ? <> et c&apos;est à ce moment qu&apos;elle sera facturée.</>
                                    : '.'}
                            </p>
                        )}
                        <LastReopenLine reopen={lastReopen} />
                        {/* Rouverture refusée sur une facture émise (statusRollbackLocked) :
                            le bandeau du haut le dit — « la date de clôture ne peut plus
                            être effacée » —, le bouton ci-dessous est seulement grisé. */}
                        {canReopen && (
                            <div className="pt-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={isLoading || statusRollbackLocked}
                                    onClick={() => { setReopenReason(''); setReopenOpen(true); }}
                                    className="h-8 px-2.5 text-sm"
                                >
                                    Rouvrir la demande
                                </Button>
                            </div>
                        )}
                    </div>

                    {/* Media Format */}
                    <div className="space-y-2">
                        <label id={`${uid}-media-label`} className="text-sm font-medium text-foreground">
                            Format média <RequiredMark />
                        </label>
                        <Select
                            value={formData.mediaFormatId?.toString() || ''}
                            onValueChange={(value) => setFormData({ ...formData, mediaFormatId: parseInt(value) })}
                        >
                            <SelectTrigger ref={registerField('mediaFormatId')} id={`${uid}-media`} aria-labelledby={`${uid}-media-label ${uid}-media`} className="bg-field border-border text-foreground hover:bg-muted transition-colors">
                                <SelectValue placeholder="Sélectionner un format" />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-border max-h-[280px] overflow-y-auto">
                                <div className="py-1">
                                    {mediaFormats.map((format) => (
                                        <SelectItem
                                            key={format.id}
                                            value={format.id.toString()}
                                            className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 border-b border-border/50 last:border-b-0 transition-colors"
                                        >
                                            <span className="font-medium">{format.name}</span>
                                        </SelectItem>
                                    ))}
                                </div>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Facturation — un seul champ. Avec une facture, c'est elle qui dit
                        l'état (« Facturé » ne se choisit pas, il se constate) ; sans, le
                        choix entre « Non facturé » et « Non facturable ». */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Facturation</label>
                        {initialBill ? (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 bg-card border border-border rounded-md text-sm">
                                <span className="text-foreground">
                                    Facture #{initialBill.id} — {getBillingStatusLabel(initialBill.state as BillingStatus)}
                                </span>
                                <span aria-hidden className="text-muted-foreground">·</span>
                                <IntentLink
                                    href={`/admin/bills?bill=${initialBill.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`font-medium whitespace-nowrap ${TEXT_LINK}`}
                                >
                                    Voir la facture
                                </IntentLink>
                            </div>
                        ) : formData.billingStatus === 'BILLED' ? (
                            <div className="bg-card border border-border rounded-md px-3 py-2.5 text-foreground">
                                Facturé
                            </div>
                        ) : (
                            <Select
                                value={formData.billingStatus}
                                onValueChange={(value) => setFormData({ ...formData, billingStatus: value as 'UNBILLED' | 'BILLED' | 'UNBILLABLE'})}
                            >
                                <SelectTrigger className="bg-field border-border text-foreground hover:bg-muted transition-colors">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    <div className="py-1">
                                        <SelectItem
                                            value="UNBILLED"
                                            className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 border-b border-border/50 transition-colors"
                                        >
                                            <span className="font-medium">Non facturé</span>
                                        </SelectItem>
                                        <SelectItem
                                            value="UNBILLABLE"
                                            className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 transition-colors"
                                        >
                                            <span className="font-medium">Non facturable</span>
                                        </SelectItem>
                                    </div>
                                </SelectContent>
                            </Select>
                        )}
                        {/* Le total d'une facture se calcule par billId, pas par état de
                            facturation : une ligne « Non facturable » resterait facturée
                            tout en se déclarant hors du cycle. Sur une facture émise, le
                            bandeau du haut suffit. */}
                        {hasBill && !billIssued && initialBill && (
                            <p className="text-sm text-amber-700 dark:text-amber-400">
                                « Non facturable » indisponible : la demande figure sur la{' '}
                                <BillLink billId={initialBill.id}>facture #{initialBill.id}</BillLink> et son
                                montant y est compté. Retirez-la de la facture d&apos;abord.
                            </p>
                        )}
                    </div>

                    {/* Tarification à la page. La case ne bouge plus une fois la demande
                        sur une facture (le serveur refuse : une pro-forma et une facture
                        standard ne portent pas les mêmes demandes), ni sur une duplication
                        (elle n'a pas de lecture à compter). Les champs se figent avec le
                        coût quand la facture est payée ou soldée. */}
                    <PagePricingFields
                        value={formData.isDuplication ? { ...formData.pagePricing, pageBased: false } : formData.pagePricing}
                        onChange={(pagePricing) => setFormData({ ...formData, pagePricing })}
                        toggleDisabledReason={
                            billIssued
                                ? 'Indisponible sur une demande rattachée à une facture.'
                                : hasBill
                                ? `Modifiable seulement tant que la demande n'est pas rattachée à une facture (#${initialBill?.id}). Détachez-la d'abord.`
                                : formData.isDuplication
                                    ? "Une duplication n'a pas de lecture : elle ne se tarife pas à la page."
                                    : null
                        }
                        fieldsDisabledReason={
                            costLocked
                                ? `Tarif verrouillé : la facture #${initialBill?.id} est ${initialBill?.state === 'PAID' ? 'payée' : 'soldée'}. Rouvrez-la pour le modifier.`
                                : null
                        }
                    />

                    {/* Cost — dérivé des pages quand la demande est tarifée à la page */}
                    {!pagePricingActive && (
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Coût</label>
                        <div className="relative">
                            <Input
                                type="text"
                                inputMode="decimal"
                                value={formData.cost}
                                onChange={(e) => setFormData({ ...formData, cost: sanitizeDecimal(e.target.value) })}
                                onBlur={() => setFormData({ ...formData, cost: formatEuro2(formData.cost) })}
                                disabled={costLocked}
                                className={`bg-card border-border text-foreground pr-8 ${costLocked ? 'opacity-50 cursor-not-allowed' : ''}`}
                                placeholder="0.00"
                            />
                            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground">€</span>
                        </div>
                        {costLocked && (
                            <p className="text-sm text-amber-700 dark:text-amber-400">
                                Coût verrouillé : la facture #{initialBill?.id} est {initialBill?.state === 'PAID' ? 'payée' : 'soldée'}. Rouvrez-la pour le modifier.
                            </p>
                        )}
                        {tarif && !costLocked && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                <span className="text-muted-foreground">
                                    Tarif conseillé : <span className="font-medium text-foreground">{tarif.value} €</span>
                                    {' '}({tarif.label})
                                </span>
                                {costDiffersFromTarif && (
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, cost: tarif.value })}
                                        className={`font-medium ${TEXT_LINK}`}
                                    >
                                        Appliquer
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                    )}

                    {/* Une ligne, pas une section « Informations système » pour un
                        seul champ en lecture seule. */}
                    {selectedStaff && (
                        <p className="text-sm text-muted-foreground">
                            Traité par {getUserDisplayName(selectedStaff)}
                        </p>
                    )}

                    {/* Submit Button */}
                    <StickySubmitBar>
                        <Button
                            type="submit"
                            disabled={isLoading}
                            variant="save" className="w-full"
                        >
                            {isLoading ? loadingText : submitButtonText}
                        </Button>
                    </StickySubmitBar>
                    {/* pt-2 : le fieldset est en space-y-4, il faut 24 px sous la
                        barre d'enregistrement pour que son ombre ne mange pas le
                        bouton (voir StickySubmitBar). */}
                    <div className="space-y-4 pt-2">
                        {showDelete && onDelete && (
                            <Button
                                type="button"
                                variant="destructive"
                                disabled={isLoading}
                                onClick={handleDeleteClick}
                                className="w-full bg-red-600 hover:bg-red-700 text-white border-red-600 dark:border-red-500"
                            >
                                Supprimer la demande
                            </Button>
                        )}
                    </div>
                    </fieldset>
                </form>
            </div>
        <AlertDialog open={reopenOpen} onOpenChange={setReopenOpen}>
            <AlertDialogContent className="bg-card border-border">
                <AlertDialogHeader>
                    <AlertDialogTitle className="text-foreground">
                        Rouvrir la demande ?
                    </AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="space-y-2 text-sm text-muted-foreground">
                            <p>
                                La date de clôture sera effacée et la demande repassera
                                « {statusName(reopenedStatusId)} ».
                                {!formData.isDuplication && ' L’attribution n’est pas modifiée.'}
                            </p>
                            {statusRollbackDetaches && initialBill && (
                                <p className="text-amber-700 dark:text-amber-400">
                                    La demande figure sur la facture #{initialBill.id} (brouillon) : elle en
                                    sera retirée, et y reviendra une fois close de nouveau.
                                </p>
                            )}
                            {statusRollbackLocked && initialBill && (
                                <p className="text-red-700 dark:text-red-400">
                                    La demande figure sur la facture #{initialBill.id} («&nbsp;
                                    {getBillingStatusLabel(initialBill.state as BillingStatus)}&nbsp;») : elle ne peut
                                    pas être rouverte en l&apos;état. Rouvrez la facture #{initialBill.id} et
                                    retirez-en la demande, puis revenez ici.
                                </p>
                            )}
                            <p>Les autres modifications du formulaire sont enregistrées en même temps.</p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <Input
                    placeholder="Raison de la réouverture (optionnel)"
                    value={reopenReason}
                    onChange={(e) => setReopenReason(e.target.value)}
                    className="bg-field border-border text-foreground"
                />
                <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction disabled={statusRollbackLocked} onClick={handleReopenConfirm}>
                        Rouvrir
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        <UserActivityGuardDialog
            blocked={activityBlocked}
            role={activityRole}
            onClose={closeActivityGuard}
        />
        </>
    );
}

