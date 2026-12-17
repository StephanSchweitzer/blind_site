'use client';

import { useState, useTransition } from 'react';
import { Badge } from '@/components/ui/badge';
import { useRouter, useSearchParams } from 'next/navigation';
import { AdminSearchField } from '@/components/ui/admin/AdminSearchField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Search, Plus, Clock, FilterX } from 'lucide-react';
import {
    BillingStatus,
    BILLING_STATUS_LABELS,
    BILL_KIND_LABELS,
    getBillingStatusColor,
    getBillingStatusLabel,
    BILL_LATE_AFTER_DAYS,
} from '@/lib/billing-enums';
import { AddBillFormBackend } from '@/admin/BillFormBackendBase';
import { EditBillModal } from '@/admin/EditBillModal';
import { BillPDFButton } from '@/admin/BillPDFButton';
import { DeleteBillModal } from '@/admin/DeleteBillModal';
import { CopyIdButton } from '@/admin/CopyableId';
import { MobileFilters } from '@/admin/MobileFilters';
import type { SerializedBillTableRow as Bill } from '@/types/models/bill.model';
import { getUserNameOnly } from '@/lib/users/displayName';
import { RowNote } from '@/admin/RowNote';
import { parisDate } from '@/lib/paris-day';
import { AideLink } from '@/components/ui/admin/AideLink';
import { AdminPageHeader } from "@/components/ui/admin/AdminPageHeader";
import { AdminEmptyState } from "@/components/ui/admin/AdminEmptyState";
import { SearchRescue } from '@/components/ui/search-rescue';
import type { RescueSuggestion } from '@/lib/search-suggestion-types';
import type { PageInfo } from '@/lib/pagination';
import { AdminPaginatedList } from '@/admin/AdminPagination';

interface BillsTableProps {
    initialBills: Bill[];
    /** Page courante, taille, total — lib/pagination.ts `pageInfo`. */
    pagination: PageInfo;
    initialSearch: string;
    availableStatuses: BillingStatus[];
    hideSearch?: boolean;
    presetClient?: { id: number; firstName: string | null; lastName: string | null; email: string } | null;
    /** « Vouliez-vous dire … ? », computed only when the search found nothing. */
    searchSuggestions?: RescueSuggestion[];
}

const isBillLate = (bill: Bill): boolean => {
    if (bill.state !== BillingStatus.BILLED || !bill.issueDate) return false;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - BILL_LATE_AFTER_DAYS);
    return new Date(bill.issueDate) < threshold;
};

export default function BillsTable({
                                       initialBills,
                                       pagination,
                                       initialSearch,
                                       availableStatuses,
                                       hideSearch = false,
                                       presetClient = null,
                                       searchSuggestions,
                                   }: BillsTableProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [isPending, startTransition] = useTransition();
    // Pagination : un clic simple navigue dans une transition, pour griser la liste.
    const navigate = (href: string) => startTransition(() => router.push(href, { scroll: false }));

    const [searchTerm, setSearchTerm] = useState(initialSearch);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const addGuard = useDiscardGuard({
        description: 'Cette facture n’a pas encore été créée. En fermant, tout ce qui a été saisi sera perdu.',
    });
    const [viewBillId, setViewBillId] = useState<number | null>(() => {
        const param = searchParams.get('bill');
        const id = param ? parseInt(param, 10) : NaN;
        return Number.isNaN(id) ? null : id;
    });
    const [billToDelete, setBillToDelete] = useState<number | null>(null);

    const currentStatus = searchParams.get('status') as BillingStatus | null;
    const showLateOnly = searchParams.get('late') === 'true';
    const currentKind = searchParams.get('kind');

    // Every filter the URL carries except the free-text search — the « Filtres »
    // button's badge on a phone, and whether « Effacer les filtres » shows.
    const activeFilterCount = [currentStatus, currentKind, showLateOnly].filter(Boolean).length;
    // Dans un dossier, une personne a le plus souvent une page de factures ou
    // moins : les filtres n'y reviennent qu'à partir de deux pages, ou si l'un
    // d'eux est posé — même règle que les demandes du dossier.
    const showFilters = !presetClient || pagination.totalPages > 1 || activeFilterCount > 0;

    const updateUrl = (updates: Record<string, string | undefined>) => {
        const params = new URLSearchParams(searchParams.toString());
        Object.entries(updates).forEach(([key, value]) => {
            if (value) {
                params.set(key, value);
            } else {
                params.delete(key);
            }
        });
        startTransition(() => {
            router.push(`?${params.toString()}`);
        });
    };

    // Strip the `bill` param from the URL so closing/reopening behaves cleanly
    // and the deep-link state doesn't linger after the modal is dismissed.
    const clearBillParam = () => {
        if (searchParams.get('bill')) {
            const params = new URLSearchParams(searchParams.toString());
            params.delete('bill');
            // History API instead of router.replace() so dropping the param does
            // not start a navigation that pre-empts a following router.refresh().
            const qs = params.toString();
            // Preserve Next's routing metadata; passing null wipes it and breaks refresh.
            window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname);
        }
    };

    const handleSearch = () => {
        updateUrl({ search: searchTerm || undefined, page: '1' });
    };

    const handleClearSearch = () => {
        setSearchTerm('');
        updateUrl({ search: undefined, page: '1' });
    };

    const handleStatusFilter = (value: string) => {
        updateUrl({
            status: value === 'all' ? undefined : value,
            late: undefined,
            page: '1',
        });
    };

    // Le type se combine avec l'état et le retard : il ne les remet pas à zéro.
    const handleKindFilter = (value: string) => {
        updateUrl({ kind: value === 'all' ? undefined : value, page: '1' });
    };

    const handleLateFilter = (checked: boolean) => {
        updateUrl({
            late: checked ? 'true' : undefined,
            status: undefined,
            page: '1',
        });
    };

    const handleClearFilters = () =>
        updateUrl({ status: undefined, kind: undefined, late: undefined, page: '1' });

    const handleBillAdded = () => {
        setIsAddModalOpen(false);
        router.refresh();
    };

    const handleBillDeleted = () => {
        setBillToDelete(null);
        router.refresh();
    };

    const formatDate = (dateString: string | null) => {
        if (!dateString) return '-';
        return parisDate(dateString);
    };

    const formatCurrency = (amount: string) => {
        return new Intl.NumberFormat('fr-FR', {
            style: 'currency',
            currency: 'EUR',
        }).format(parseFloat(amount));
    };

    return (
        <Card className="bg-card border-border">
            <CardHeader className="border-b border-border">
                {/* Dans un dossier, l'onglet porte déjà le titre. */}
                <AdminPageHeader
                    title="Factures"
                    section="Factures"
                    inDossier={!!presetClient}
                    aide={<AideLink section="factures" />}
                    actions={
                        <Button
                            onClick={() => setIsAddModalOpen(true)}
                            className="bg-primary hover:bg-primary/90 text-primary-foreground flex items-center gap-2"
                        >
                            <Plus className="h-4 w-4" />
                            Ajouter une facture
                        </Button>
                    }
                />
            </CardHeader>

            <CardContent className="pt-6">
                {/* Search and Filter Section */}
                <div className="flex flex-col sm:flex-row sm:items-end gap-4 mb-6">
                    {!hideSearch && (
                        <div className="flex-1 flex gap-2">
                            <AdminSearchField
                                id="bills-search"
                                label="Rechercher une facture"
                                placeholder="Rechercher par auditeur…"
                                value={searchTerm}
                                onValueChange={setSearchTerm}
                                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                                onClear={handleClearSearch}
                            />
                            <Button
                                onClick={handleSearch}
                                className="bg-primary hover:bg-primary/90 text-primary-foreground"
                                disabled={isPending}
                            >
                                Rechercher
                            </Button>
                        </div>
                    )}

                    {showFilters && (
                    <MobileFilters
                        activeCount={activeFilterCount}
                        className="flex flex-wrap items-end gap-3"
                    >
                        <div className="w-full sm:w-[200px]">
                            <label htmlFor="bills-status" className="text-sm text-muted-foreground mb-1.5 block">État</label>
                            <Select
                                value={showLateOnly ? BillingStatus.BILLED : (currentStatus ?? 'all')}
                                onValueChange={handleStatusFilter}
                                disabled={showLateOnly}
                            >
                                <SelectTrigger id="bills-status" className="bg-card border-border text-foreground disabled:opacity-50">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    <SelectItem value="all" className="text-foreground">Tous les états</SelectItem>
                                    {availableStatuses.map((status) => (
                                        <SelectItem key={status} value={status} className="text-foreground">
                                            {BILLING_STATUS_LABELS[status]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="w-full sm:w-[180px]">
                            <label htmlFor="bills-kind" className="text-sm text-muted-foreground mb-1.5 block">Type</label>
                            <Select value={currentKind ?? 'all'} onValueChange={handleKindFilter}>
                                <SelectTrigger id="bills-kind" className="bg-card border-border text-foreground">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    <SelectItem value="all" className="text-foreground">Tous les types</SelectItem>
                                    <SelectItem value="STANDARD" className="text-foreground">Factures standard</SelectItem>
                                    <SelectItem value="PROFORMA" className="text-foreground">{BILL_KIND_LABELS.PROFORMA}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* h-10 : la hauteur d'un select, pour s'aligner sur eux. */}
                        <label className="flex h-10 items-center gap-2 text-foreground text-sm cursor-pointer whitespace-nowrap">
                            <Checkbox
                                checked={showLateOnly}
                                onCheckedChange={(checked) => handleLateFilter(!!checked)}
                                className="border-border"
                            />
                            Factures à relancer
                        </label>
                    </MobileFilters>
                    )}
                </div>

                <AdminPaginatedList
                    info={pagination}
                    noun={{ one: 'facture', many: 'factures', feminine: true }}
                    label="Pages des factures"
                    onNavigate={navigate}
                    pending={isPending}
                    aside={activeFilterCount > 0 && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleClearFilters}
                            className="text-muted-foreground hover:text-foreground hover:bg-muted"
                        >
                            <FilterX className="h-4 w-4" aria-hidden="true" />
                            Effacer les filtres
                        </Button>
                    )}
                >
                {/* Bills Table */}
                <div className="relative">
                    {initialBills.length === 0 ? (
                        <AdminEmptyState
                            message="Aucune facture trouvée"
                            onClearFilters={activeFilterCount > 0 && !searchSuggestions?.length ? handleClearFilters : undefined}
                        >
                            <SearchRescue
                                suggestions={searchSuggestions}
                                unit={{ one: 'facture', many: 'factures', feminine: true }}
                                onApply={(s) => {
                                    setSearchTerm(s.query);
                                    // A lifted filter is its URL parameter, cleared.
                                    const lifted = Object.fromEntries(s.lifted.map((key) => [key, undefined]));
                                    updateUrl({ ...lifted, search: s.query, page: '1' });
                                }}
                                onOpenRow={(row) => setViewBillId(Number(row.id))}
                            />
                        </AdminEmptyState>
                    ) : (
                        <div className="border border-border rounded-lg overflow-clip">
                            <div>
                                <Table stickyHeader mobileCards>
                                    <TableHeader className="bg-card">
                                        <TableRow className="border-b border-border hover:bg-muted">
                                            <TableHead className="text-foreground font-medium">ID</TableHead>
                                            {/* Dans un dossier, c'est toujours la même personne. */}
                                            {!presetClient && (
                                                <TableHead className="text-foreground font-medium">Auditeur</TableHead>
                                            )}
                                            <TableHead className="text-foreground font-medium">Date de création</TableHead>
                                            <TableHead className="text-foreground font-medium">Date d&apos;émission</TableHead>
                                            <TableHead className="text-foreground font-medium">Date de paiement</TableHead>
                                            <TableHead className="text-foreground font-medium">Montant</TableHead>
                                            <TableHead className="text-foreground font-medium">État</TableHead>
                                            {/* Header text is for screen readers only, but the cell
                                                itself must stay in flow — an sr-only <th> is
                                                position:absolute and drops out of the column count,
                                                leaving the header one cell short of every body row. */}
                                            <TableHead className="text-foreground font-medium w-[1%] whitespace-nowrap">
                                                <span className="sr-only">Imprimer la facture</span>
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {initialBills.map((bill) => {
                                            const late = isBillLate(bill);
                                            return (
                                                <TableRow
                                                    key={bill.id}
                                                    onClick={() => setViewBillId(bill.id)}
                                                    className={`group border-b border-border cursor-pointer ${
                                                        late
                                                            ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/20 dark:hover:bg-amber-950/30'
                                                            : 'hover:bg-muted'
                                                    }`}
                                                >
                                                    <TableCell className="font-medium text-foreground whitespace-nowrap">
                                                        <CopyIdButton id={bill.id} label="de la facture" />
                                                        {bill.kind === 'PROFORMA' && (
                                                            <div className="text-sm font-normal text-amber-700 dark:text-amber-300">
                                                                {BILL_KIND_LABELS.PROFORMA}
                                                            </div>
                                                        )}
                                                        {/* Sans colonne Auditeur (dans la fiche d'un
                                                            auditeur), la note se range sous le numéro. */}
                                                        {presetClient && (
                                                            <div className="whitespace-normal font-normal">
                                                                <RowNote note={bill.notes} />
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    {!presetClient && (
                                                        <TableCell className="text-foreground">
                                                            <div>
                                                                <div className="font-medium">{getUserNameOnly(bill.client) || 'N/A'}</div>
                                                                <div className="text-sm text-muted-foreground">{bill.client.email}</div>
                                                                <RowNote note={bill.notes} />
                                                            </div>
                                                        </TableCell>
                                                    )}
                                                    <TableCell className="text-foreground">
                                                        {formatDate(bill.creationDate)}
                                                    </TableCell>
                                                    <TableCell className="text-foreground">
                                                        {formatDate(bill.issueDate)}
                                                    </TableCell>
                                                    <TableCell className="text-foreground">
                                                        {formatDate(bill.paymentDate)}
                                                    </TableCell>
                                                    <TableCell className="text-foreground font-semibold">
                                                        {formatCurrency(bill.invoiceAmount)}
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex items-center gap-1.5">
                                                            {late && (
                                                                <span title="Émise depuis plus de 30 jours, à relancer" className="shrink-0">
                                                                    <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                                                    <span className="sr-only">Émise depuis plus de 30 jours, à relancer</span>
                                                                </span>
                                                            )}
                                                            <Badge variant="status" className={getBillingStatusColor(bill.state)}>
                                                                {getBillingStatusLabel(bill.state)}
                                                            </Badge>
                                                        </div>
                                                    </TableCell>
                                                    {/* Impression directe, sans ouvrir la facture.
                                                        Un brouillon passe quand même par la
                                                        confirmation d'émission — le raccourci
                                                        économise un clic, pas une décision. */}
                                                    <TableCell className="w-[1%] whitespace-nowrap text-right">
                                                        <BillPDFButton
                                                            variant="icon"
                                                            billId={bill.id}
                                                            onBillUpdated={() => router.refresh()}
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    )}
                </div>

                </AdminPaginatedList>
            </CardContent>

            {/* Add Bill Dialog */}
            <Dialog open={isAddModalOpen} onOpenChange={(open) => addGuard.onOpenChange(open, setIsAddModalOpen)}>
                <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                    <DialogHeader>
                        <DialogTitle className="text-foreground">Ajouter une facture</DialogTitle>
                    </DialogHeader>
                    <div className="px-1">
                        <AddBillFormBackend
                            onSuccess={handleBillAdded}
                            initialClient={presetClient}
                            dirtyRef={addGuard.dirtyRef}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            {/* View Bill Detail Modal */}
            <EditBillModal
                isOpen={viewBillId !== null}
                onOpenChange={(open) => { if (!open) { setViewBillId(null); clearBillParam(); } }}
                billId={viewBillId}
                onRequestDelete={(id) => { setViewBillId(null); clearBillParam(); setBillToDelete(id); }}
                onBillUpdated={() => router.refresh()}
            />

            {/* Delete Bill Modal */}
            <DeleteBillModal
                isOpen={billToDelete !== null}
                onOpenChange={(open) => { if (!open) setBillToDelete(null); }}
                billId={billToDelete}
                onBillDeleted={handleBillDeleted}
            />
        </Card>
    );
}