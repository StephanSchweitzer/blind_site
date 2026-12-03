'use client';

import { StickySubmitBar } from '@/components/ui/admin/StickySubmitBar';
import React, { useState, useEffect, useMemo, useId } from 'react';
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
import { Search, Loader2, ExternalLink } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useDirtyTracking } from '@/hooks/useDiscardGuard';
import { DatePickerField } from '@/components/ui/admin/DatePickerField';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { BillingStatus, getBillingStatusLabel } from '@/lib/billing-enums';
import { PaymentMethod, getPaymentMethodLabel } from '@/lib/payment-enums';
import { markToasted, useFormToast } from '@/hooks/useFormToast';
import { useInvalidField } from '@/hooks/useInvalidField';
import { parisDate } from '@/lib/paris-day';
import { UserSearchCombobox } from '@/admin/UserSearchCombobox';
import { OrderNotFinishedNote, REVUE_ALONE, UnavailableOrderList, type UnavailableOrder } from './BillOrderPicker';

// N3 — required fields top→bottom.
const FIELD_ORDER = ['client', 'orders', 'issueDate'];

/**
 * Les trois états que le MENU propose, qui ne sont pas les trois états que la
 * route accepte.
 *
 * POST /api/bills ne crée qu'un brouillon ou une facture émise ; « Payée » reste
 * un état qu'on ATTEINT. Une case « Facture déjà réglée » disait la même chose
 * que « Payée » dans ce menu — deux commandes pour un seul fait —, elle a donc
 * disparu : choisir « Payée » suffit, et fait apparaître le règlement. À
 * l'envoi, « Payée » part en « Émise » accompagnée du règlement : la route crée
 * le paiement, puis encaisse.
 */
const SELECTABLE_STATES: BillingStatus[] = [
    BillingStatus.DRAFT,
    BillingStatus.BILLED,
    BillingStatus.PAID,
];

interface User {
    id: number;
    firstName: string | null;
    lastName: string | null;
    email: string;
}

interface EligibleOrder {
    id: number;
    requestReceivedDate: string;
    /** null = aucun tarif n'a jamais été renseigné, à distinguer de 0 €. */
    cost: number | null;
    billingStatus: string;
    statusId: number;
    statusName: string | null;
    isDuplication: boolean;
    /** Une revue : elle se facture seule, sur sa propre pro-forma. */
    pagePriced: boolean;
    catalogue: { title: string; author: string };
}

/**
 * Une demande qu'on peut cocher les yeux fermés : la prestation est rendue et
 * son tarif est connu.
 *
 * Le reste reste cochable — facturer une demande en cours est parfois le bon
 * geste — mais plus PRÉ-coché. Le formulaire cochait tout par défaut, sans
 * montrer ni le statut ni l'absence de tarif : ouvrir la fiche d'un auditeur et
 * valider suffisait à facturer des demandes pas encore enregistrées, et des
 * demandes sans prix comptées pour zéro.
 *
 * Une duplication n'a pas d'attribution et se termine sur place : « Terminé »
 * est le seul état qui la concerne, comme pour les autres.
 *
 * Jamais une revue : elle se facture seule, et la pré-cocher avec les autres
 * griserait tout le reste — ou en ferait une facture que le serveur refuse.
 */
const isReadyToBill = (o: EligibleOrder): boolean =>
    o.statusId === TERMINE_STATUS_ID && o.cost != null && !o.pagePriced;

/** STATUS.TERMINE — dupliqué ici parce que lib/statusSync.ts est serveur. */
const TERMINE_STATUS_ID = 3;

export interface BillFormData {
    clientId: number;
    orderIds: number[];
    /** Les demandes de orderIds facturées avant leur clôture, chacune avec sa raison. */
    forcedOrders: { orderId: number; reason: string }[];
    state: BillingStatus;
    creationDate: Date;
    issueDate: Date | null;
    /** Le règlement d'une facture saisie déjà encaissée : la route en fait un paiement. */
    paymentReference: string | null;
    paymentDate: Date | null;
    paymentMethod: PaymentMethod | null;
}

interface BillFormBackendBaseProps {
    onSubmit: (formData: BillFormData) => Promise<number>;
    submitButtonText: string;
    loadingText: string;
    onSuccess?: (billId: number) => void;
    initialClient?: User | null;
    /** Tenu à jour tant que le formulaire diffère de ce qu'il a chargé (useDiscardGuard). */
    dirtyRef?: React.RefObject<boolean>;
}

function formatCurrency(amount: number) {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);
}

export function BillFormBackendBase({
                                        onSubmit,
                                        submitButtonText,
                                        loadingText,
                                        onSuccess,
                                        initialClient,
                                        dirtyRef,
                                    }: BillFormBackendBaseProps) {
    const [isLoading, setIsLoading] = useState(false);
    const { toastError, toastFailure } = useFormToast();
    const { registerField, focusFirstInvalid } = useInvalidField();
    // Préfixe des ids qui relient chaque libellé obligatoire à son champ.
    const uid = useId();

    const [selectedClient, setSelectedClient] = useState<User | null>(initialClient ?? null);
    const [state, setState] = useState<BillingStatus>(BillingStatus.BILLED);
    const [creationDate, setCreationDate] = useState<Date>(new Date());
    const [issueDate, setIssueDate] = useState<Date | null>(null);

    // Saisie d'une facture déjà réglée, en un seul geste : la route en crée le
    // paiement. Voir SELECTABLE_STATES.
    const markAsPaid = state === BillingStatus.PAID;
    const [paymentReference, setPaymentReference] = useState('');
    const [paymentDate, setPaymentDate] = useState<Date>(new Date());
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');

    // Eligible orders for the selected client
    const [eligibleOrders, setEligibleOrders] = useState<EligibleOrder[]>([]);
    const [isLoadingOrders, setIsLoadingOrders] = useState(false);
    const [selectedOrderIds, setSelectedOrderIds] = useState<Set<number>>(new Set());
    // Facturées avant leur clôture : id → raison. Le serveur revalide tout (orderAttachBlock).
    const [forcedReasons, setForcedReasons] = useState<Map<number, string>>(new Map());
    // Les autres demandes de l'auditeur, grisées sous les cochables (BillOrderPicker).
    const [unavailableOrders, setUnavailableOrders] = useState<UnavailableOrder[]>([]);
    const [unavailableTotal, setUnavailableTotal] = useState(0);
    // Recherche dans les demandes de l'auditeur. `eligibleOrders` reste la liste
    // COMPLÈTE des cochables, chargée sans recherche : la recherche ne fait que
    // masquer des lignes, si bien qu'une demande cochée puis masquée compte
    // toujours dans le total — et la phrase sous la liste le dit.
    const [orderSearch, setOrderSearch] = useState('');
    const [orderSearchResult, setOrderSearchResult] = useState<{
        matchingIds: Set<number>;
        /** Les grisées trouvées : une demande forcée ici en fait partie côté serveur. */
        unavailableIds: Set<number>;
        unavailable: UnavailableOrder[];
        total: number;
    } | null>(null);

    // Les demandes pré-cochées à l'arrivée de l'auditeur se déduisent de lui :
    // seul un écart avec ce pré-cochage est une saisie à perdre — cocher puis
    // décocher la même case laisse le formulaire propre.
    const [preChecked, setPreChecked] = useState<number[]>([]);
    const checkedIds = [...selectedOrderIds].sort((a, b) => a - b);
    const asPreChecked =
        checkedIds.length === preChecked.length && checkedIds.every((id, i) => id === preChecked[i]);
    const { markSaved } = useDirtyTracking(
        [
            selectedClient?.id ?? null, state, creationDate, issueDate,
            paymentReference, paymentDate, paymentMethod,
            asPreChecked ? null : checkedIds,
        ],
        dirtyRef,
    );

    // When client changes, load their eligible (unbilled) orders
    useEffect(() => {
        const loadOrders = async () => {
            setForcedReasons(new Map());
            if (!selectedClient) {
                setEligibleOrders([]);
                setSelectedOrderIds(new Set());
                return;
            }
            setIsLoadingOrders(true);
            try {
                const res = await fetch(`/api/bills/eligible-orders?clientId=${selectedClient.id}`);
                if (res.ok) {
                    const { orders, unavailable, unavailableTotal } = await res.json();
                    setEligibleOrders(orders);
                    setUnavailableOrders(unavailable ?? []);
                    setUnavailableTotal(unavailableTotal ?? 0);
                    // Pré-cochées : seulement celles qui sont prêtes à être
                    // facturées. Voir isReadyToBill.
                    const ready = (orders as EligibleOrder[])
                        .filter(isReadyToBill)
                        .map((o) => o.id)
                        .sort((a, b) => a - b);
                    setSelectedOrderIds(new Set(ready));
                    setPreChecked(ready);
                } else {
                    setEligibleOrders([]);
                    setUnavailableOrders([]);
                    setUnavailableTotal(0);
                }
            } catch (err) {
                console.error('Error loading eligible orders:', err);
                setEligibleOrders([]);
                setUnavailableOrders([]);
                setUnavailableTotal(0);
            } finally {
                setIsLoadingOrders(false);
            }
        };
        loadOrders();
    }, [selectedClient]);

    // La recherche, à part : elle ne recharge pas les cochables (voir orderSearchResult).
    useEffect(() => {
        if (!selectedClient) return;
        const q = orderSearch.trim();
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            if (!q) {
                setOrderSearchResult(null);
                return;
            }
            try {
                const params = new URLSearchParams({ clientId: String(selectedClient.id), search: q });
                const res = await fetch(`/api/bills/eligible-orders?${params}`, { signal: controller.signal });
                if (!res.ok) return;
                const data = await res.json();
                const unavailable: UnavailableOrder[] = data.unavailable ?? [];
                setOrderSearchResult({
                    matchingIds: new Set((data.orders as EligibleOrder[]).map((o) => o.id)),
                    unavailableIds: new Set(unavailable.map((o) => o.id)),
                    unavailable,
                    total: data.unavailableTotal ?? 0,
                });
            } catch {
                // Abandonnée par une frappe plus récente, ou réseau : la liste reste telle quelle.
            }
        }, 350);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [orderSearch, selectedClient]);

    // Une demande facturée avant clôture est passée chez les cochables ici, mais le
    // serveur la range toujours parmi les grisées : c'est là que la recherche la
    // trouve, et c'est là qu'il ne faut plus la proposer — forcée deux fois, elle
    // était listée et comptée deux fois.
    const matchesSearch = (o: EligibleOrder): boolean =>
        !orderSearchResult ||
        orderSearchResult.matchingIds.has(o.id) ||
        (forcedReasons.has(o.id) && orderSearchResult.unavailableIds.has(o.id));
    const visibleOrders = eligibleOrders.filter(matchesSearch);
    const hiddenSelectedCount = eligibleOrders.filter((o) => selectedOrderIds.has(o.id) && !matchesSearch(o)).length;
    const listedUnavailable = orderSearchResult ? orderSearchResult.unavailable : unavailableOrders;
    const shownUnavailable = listedUnavailable.filter((o) => !forcedReasons.has(o.id));

    // Une revue se facture seule, sur sa pro-forma : le type de la facture se
    // déduit de ce qui est coché (billKindForOrders, côté serveur), et ce qui ne
    // peut plus l'accompagner se grise sur place, avec la raison. Tout décocher
    // rend tout cochable.
    const selected = eligibleOrders.filter((o) => selectedOrderIds.has(o.id));
    const revueSelected = selected.some((o) => o.pagePriced);
    const lockedReason = (o: EligibleOrder): string | null => {
        if (selectedOrderIds.has(o.id) || selected.length === 0) return null;
        if (revueSelected) return 'Une revue est cochée : elle se facture seule, sur sa propre facture';
        return o.pagePriced ? REVUE_ALONE : null;
    };
    // …et le compte des grisées ne la compte plus : sinon « 1 autre demande n'est
    // pas affichée » apparaissait dès qu'on en forçait une.
    const shownUnavailableTotal =
        (orderSearchResult ? orderSearchResult.total : unavailableTotal) -
        (listedUnavailable.length - shownUnavailable.length);

    const totalAmount = useMemo(
        () =>
            eligibleOrders
                .filter(o => selectedOrderIds.has(o.id))
                .reduce((sum, o) => sum + (o.cost ?? 0), 0),
        [eligibleOrders, selectedOrderIds]
    );

    const toggleOrder = (id: number) => {
        setSelectedOrderIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    // « Facturer avant clôture » : la demande passe des grisées aux cochées, avec sa
    // raison. Rien n'est écrit ici — c'est à la création de la facture que le serveur
    // revérifie (blocage, tarif, raison) et enregistre.
    const forceOrder = (order: UnavailableOrder, reason: string): string | null => {
        setEligibleOrders((prev) => prev.some((o) => o.id === order.id) ? prev : [
            {
                id: order.id,
                requestReceivedDate: order.requestReceivedDate,
                cost: order.cost,
                billingStatus: 'UNBILLED',
                statusId: order.statusId,
                statusName: order.statusName,
                isDuplication: order.isDuplication,
                pagePriced: order.pagePriced,
                catalogue: order.catalogue,
            },
            ...prev,
        ]);
        setForcedReasons((prev) => new Map(prev).set(order.id, reason));
        setSelectedOrderIds((prev) => new Set(prev).add(order.id));
        return null;
    };

    const handleClientSelect = (user: User) => {
        setSelectedClient(user);
        setOrderSearch('');
        setOrderSearchResult(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        // N3 — collect failing fields in visual order, then toast + focus the first.
        const invalid: string[] = [];
        if (!selectedClient) invalid.push('client');
        if (selectedOrderIds.size === 0) invalid.push('orders');
        // Une facture réglée a forcément été envoyée : sans date d'émission, elle
        // serait payée sans avoir jamais été émise. Le POST refuse la même chose.
        if (markAsPaid && !issueDate) invalid.push('issueDate');
        // Son paiement en reprend le montant : à 0 € il n'en aurait pas. Le POST
        // refuse la même chose (SETTLED_ZERO_TOTAL).
        const zeroSettled = markAsPaid && selectedOrderIds.size > 0 && totalAmount <= 0;
        if (zeroSettled) invalid.push('orders');

        if (invalid.length) {
            const messages: Record<string, string> = {
                client: 'Veuillez sélectionner un auditeur',
                orders: zeroSettled
                    ? 'Une facture à 0,00 € ne peut pas être enregistrée comme déjà réglée : renseignez le tarif des demandes, ou créez-la simplement émise'
                    : 'Veuillez sélectionner au moins une demande à facturer',
                issueDate: 'Une facture déjà réglée doit porter sa date d\'émission',
            };
            const msg = messages[invalid[0]];
            toastError(msg);
            focusFirstInvalid(FIELD_ORDER, new Set(invalid), msg);
            return;
        }

        setIsLoading(true);
        try {
            const billId = await onSubmit({
                clientId: selectedClient!.id,
                orderIds: Array.from(selectedOrderIds),
                forcedOrders: Array.from(forcedReasons)
                    .filter(([orderId]) => selectedOrderIds.has(orderId))
                    .map(([orderId, reason]) => ({ orderId, reason })),
                // « Payée » n'est pas un état créable : la route crée la facture
                // émise, en enregistre le paiement, puis l'encaisse.
                state: markAsPaid ? BillingStatus.BILLED : state,
                creationDate,
                // Un brouillon n'est pas émis : une date choisie avant de passer le
                // menu sur « Brouillon » ne part pas.
                issueDate: state === BillingStatus.DRAFT ? null : issueDate,
                paymentReference: markAsPaid ? paymentReference.trim() || null : null,
                paymentDate: markAsPaid ? paymentDate : null,
                paymentMethod: markAsPaid ? paymentMethod || null : null,
            });
            markSaved();
            if (onSuccess) onSuccess(billId);
        } catch (err) {
            toastFailure(err, 'Création impossible');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Client */}
                    <div className="space-y-2">
                        <label id={`${uid}-client-label`} className="text-sm font-medium text-foreground">
                            Auditeur <RequiredMark />
                        </label>
                        <UserSearchCombobox<User>
                            value={selectedClient}
                            onSelect={handleClientSelect}
                            triggerRef={registerField('client')}
                            labelledBy={`${uid}-client-label`}
                            viewHref={(user) => `/admin/users/dossier/${user.id}`}
                        />
                    </div>

                    {/* Eligible orders */}
                    {selectedClient && (
                        <div ref={registerField('orders')} tabIndex={-1} role="group" aria-labelledby={`${uid}-orders-label`} className="space-y-2 outline-none rounded-lg">
                            <label id={`${uid}-orders-label`} className="text-sm font-medium text-foreground">
                                Demandes à facturer <RequiredMark />
                            </label>
                            {isLoadingOrders ? (
                                <div className="flex items-center gap-2 text-muted-foreground px-3 py-4">
                                    <Loader2 className="h-4 w-4 animate-spin" /> Chargement des demandes...
                                </div>
                            ) : eligibleOrders.length === 0 && unavailableTotal === 0 ? (
                                <div className="px-3 py-4 bg-card border border-border rounded-md text-muted-foreground text-sm italic">
                                    Aucune demande pour cet auditeur
                                </div>
                            ) : (
                                <>
                                    {/* Une demande absente des cochables se retrouve ici, avec
                                        la raison : un auditeur en a parfois des milliers. */}
                                    <div className="relative">
                                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            value={orderSearch}
                                            onChange={(e) => setOrderSearch(e.target.value)}
                                            placeholder="Rechercher une de ses demandes : titre, auteur, n°…"
                                            aria-label="Rechercher une demande de cet auditeur"
                                            className="pl-8 bg-muted border-border text-foreground placeholder:text-muted-foreground h-9 text-sm"
                                        />
                                    </div>
                                    {visibleOrders.length === 0 ? (
                                        <div className="px-3 py-3 bg-card border border-border rounded-md text-muted-foreground text-sm italic">
                                            {orderSearchResult
                                                ? 'Aucune demande à facturer ne correspond à cette recherche'
                                                : 'Aucune demande à facturer : voyez pourquoi ci-dessous'}
                                        </div>
                                    ) : (
                                        <div className="border border-border rounded-md divide-y divide-border max-h-[260px] overflow-y-auto">
                                            {visibleOrders.map((o) => {
                                                const locked = lockedReason(o);
                                                return (
                                                <label
                                                    key={o.id}
                                                    className={`flex items-center gap-3 px-3 py-2.5 ${locked ? 'bg-muted/40 cursor-default' : 'hover:bg-muted cursor-pointer'}`}
                                                >
                                                    <Checkbox
                                                        checked={selectedOrderIds.has(o.id)}
                                                        onCheckedChange={() => toggleOrder(o.id)}
                                                        disabled={!!locked}
                                                        className="border-2 border-border data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <div className={`${locked ? 'text-muted-foreground' : 'text-foreground'} text-sm font-medium truncate`}>
                                                            #{o.id} — {o.catalogue.title}
                                                        </div>
                                                        <div className="text-muted-foreground text-sm truncate">
                                                            {o.catalogue.author} · {parisDate(o.requestReceivedDate)}
                                                            {o.statusName ? ` · ${o.statusName}` : ''}
                                                            {o.pagePriced ? ' · Revue, tarifée à la page' : ''}
                                                        </div>
                                                        {locked ? (
                                                            <div className="text-muted-foreground text-sm mt-0.5">{locked}</div>
                                                        ) : (
                                                            <>
                                                                {/* Ce qui empêche de cocher les yeux fermés — voir isReadyToBill. */}
                                                                <OrderNotFinishedNote statusId={o.statusId} />
                                                                {forcedReasons.has(o.id) && (
                                                                    <div className="text-amber-800 dark:text-amber-400 text-sm mt-0.5 break-words">
                                                                        Facturée avant clôture — {forcedReasons.get(o.id)}
                                                                    </div>
                                                                )}
                                                                {o.cost == null && (
                                                                    <div className="text-amber-700 dark:text-amber-500 text-sm mt-0.5">
                                                                        Aucun tarif renseigné — serait facturée 0,00 €
                                                                    </div>
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                    <span className={`${locked ? 'text-muted-foreground' : 'text-foreground'} text-sm font-medium whitespace-nowrap`}>
                                                        {o.cost == null ? '—' : formatCurrency(o.cost)}
                                                    </span>
                                                    <a
                                                        href={`/admin/orders?order=${o.id}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={(e) => e.stopPropagation()}
                                                        title="Ouvrir la demande dans un nouvel onglet"
                                                        className="shrink-0 p-1 rounded text-muted-foreground hover:text-blue-600 hover:bg-blue-100 dark:hover:text-blue-400 dark:hover:bg-blue-900/20 transition-colors"
                                                    >
                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                    </a>
                                                </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {hiddenSelectedCount > 0 && (
                                        <p className="text-sm text-muted-foreground px-1">
                                            {hiddenSelectedCount === 1
                                                ? '1 demande cochée est masquée par la recherche ; elle compte dans le total.'
                                                : `${hiddenSelectedCount} demandes cochées sont masquées par la recherche ; elles comptent dans le total.`}
                                        </p>
                                    )}
                                    <UnavailableOrderList
                                        orders={shownUnavailable}
                                        total={shownUnavailableTotal}
                                        clientName={[selectedClient.firstName, selectedClient.lastName].filter(Boolean).join(' ')}
                                        onForce={forceOrder}
                                    />
                                </>
                            )}
                        </div>
                    )}

                    {/* Amount (derived) — la somme des demandes cochées, juste sous
                        elles ; on l'a sous les yeux avant de saisir un règlement. */}
                    <div className="flex items-center justify-between pt-4 border-t border-border">
                        <span className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
                            Montant total ({selectedOrderIds.size} demande{selectedOrderIds.size > 1 ? 's' : ''})
                        </span>
                        <span className="text-xl font-bold text-foreground">{formatCurrency(totalAmount)}</span>
                    </div>
                    {revueSelected && (
                        <p className="-mt-2 text-sm text-muted-foreground">
                            Une revue est cochée : la facture créée sera la sienne, au stade pro-forma tant qu’elle reste en brouillon.
                        </p>
                    )}

                    {/* State */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">État de la facture</label>
                        <Select
                            value={state}
                            onValueChange={(v) => setState(v as BillingStatus)}
                        >
                            <SelectTrigger className="bg-field border-border text-foreground hover:bg-muted transition-colors">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-border">
                                <div className="py-1">
                                    {SELECTABLE_STATES.map((s) => (
                                        <SelectItem
                                            key={s}
                                            value={s}
                                            className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer pl-8 pr-3 py-2.5 transition-colors"
                                        >
                                            <span className="font-medium">{getBillingStatusLabel(s)}</span>
                                        </SelectItem>
                                    ))}
                                </div>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Création et émission côte à côte : deux dates courtes. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                        {/* Creation date */}
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-foreground">Date de création</label>
                            <DatePickerField
                                value={creationDate}
                                onChange={(d) => d && setCreationDate(d)}
                            />
                        </div>

                        {/* Issue date — absente d'un brouillon, qui n'a pas été émis (la route
                            l'ignorerait). Vide sur une facture émise, c'est la date de création
                            qui vaut émission : POST /api/bills la reporte, et le bouton le dit. */}
                        {state !== BillingStatus.DRAFT && (
                            <div className="space-y-2">
                                <label id={`${uid}-issue-date-label`} className="text-sm font-medium text-foreground">
                                    Date d&apos;émission {markAsPaid && <RequiredMark />}
                                </label>
                                <DatePickerField
                                    value={issueDate}
                                    onChange={setIssueDate}
                                    triggerRef={registerField('issueDate')}
                                    labelledBy={`${uid}-issue-date-label`}
                                    placeholder={markAsPaid
                                        ? 'Sélectionner une date'
                                        : `${format(creationDate, 'PPP', { locale: fr })} (date de création)`}
                                />
                            </div>
                        )}
                    </div>

                    {/* Facture déjà réglée — évite la création puis l'encaissement en deux temps.
                        Le règlement n'apparaît qu'avec « Payée » dans le menu ci-dessus (voir
                        SELECTABLE_STATES) : le cas courant est une facture qu'on émet, pas une
                        qu'on rattrape. */}
                    {markAsPaid && (
                        <div className="space-y-3 rounded-md border border-border p-3">
                            <p className="text-sm text-muted-foreground">
                                La facture sera créée émise, son paiement enregistré, puis elle sera
                                marquée payée — en une seule opération. Le règlement devient un
                                paiement à part entière, visible dans « Paiements » et modifiable
                                là-bas ; la facture ne fait que le refléter.
                            </p>

                            {/* Méthode et référence côte à côte, comme dans le formulaire des paiements. */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-foreground">
                                        Méthode de paiement
                                    </label>
                                    <Select
                                        value={paymentMethod || 'NONE'}
                                        onValueChange={(v) => setPaymentMethod(v === 'NONE' ? '' : (v as PaymentMethod))}
                                    >
                                        <SelectTrigger className="bg-field border-border text-foreground hover:bg-muted">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="bg-card border-border">
                                            <SelectItem value="NONE" className="text-muted-foreground hover:bg-muted focus:bg-muted cursor-pointer">
                                                Non renseignée
                                            </SelectItem>
                                            {Object.values(PaymentMethod).map((m) => (
                                                <SelectItem key={m} value={m} className="text-foreground hover:bg-muted focus:bg-muted cursor-pointer">
                                                    {getPaymentMethodLabel(m)}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-foreground">
                                        Référence de paiement
                                        <span className="text-muted-foreground text-sm font-normal"> (facultatif)</span>
                                    </label>
                                    <Input
                                        value={paymentReference}
                                        onChange={(e) => setPaymentReference(e.target.value)}
                                        placeholder="N° de chèque, référence de virement…"
                                        className="bg-field border-border text-foreground"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label id={`${uid}-payment-date-label`} className="text-sm font-medium text-foreground">
                                    Date de paiement <RequiredMark />
                                </label>
                                <DatePickerField
                                    labelledBy={`${uid}-payment-date-label`}
                                    value={paymentDate}
                                    onChange={(d) => d && setPaymentDate(d)}
                                />
                            </div>
                        </div>
                    )}

                    <StickySubmitBar>
                        <Button
                            type="submit"
                            disabled={isLoading}
                            variant="save" className="w-full"
                        >
                            {isLoading ? loadingText : submitButtonText}
                        </Button>
                    </StickySubmitBar>
                </form>
            </div>
    );
}

// Add Bill Form using the base
export function AddBillFormBackend({ onSuccess, initialClient, dirtyRef }: { onSuccess?: (billId: number) => void; initialClient?: User | null; dirtyRef?: React.RefObject<boolean> }) {
    const { toast } = useToast();

    const handleSubmit = async (formData: BillFormData): Promise<number> => {
        const response = await fetch('/api/bills', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                clientId: formData.clientId,
                orderIds: formData.orderIds,
                forcedOrders: formData.forcedOrders,
                state: formData.state,
                creationDate: formData.creationDate.toISOString(),
                issueDate: formData.issueDate ? formData.issueDate.toISOString() : null,
                paymentReference: formData.paymentReference,
                paymentDate: formData.paymentDate ? formData.paymentDate.toISOString() : null,
                paymentMethod: formData.paymentMethod,
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            const message = data?.message || 'Échec de la création de la facture';
            toast({
                variant: 'destructive',
                title: "Création impossible",
                description: message
            });
            throw markToasted(new Error(message));
        }

        toast({
            title: "Facture créée",
            variant: 'success',
        });

        return data.bill.id;
    };

    return (
        <BillFormBackendBase
            onSubmit={handleSubmit}
            submitButtonText="Créer la facture"
            loadingText="Création en cours..."
            onSuccess={onSuccess}
            initialClient={initialClient}
            dirtyRef={dirtyRef}
        />
    );
}