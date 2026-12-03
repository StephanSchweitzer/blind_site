'use client';

import { useState, useTransition, useEffect, useRef } from 'react';
import { TEXT_LINK } from '@/components/ui/admin/text-link';
import { Badge } from '@/components/ui/badge';
import { useRouter, useSearchParams } from 'next/navigation';
import { announceNavigation } from '@/components/NavigationFeedback';
import { IntentLink } from '@/components/admin/IntentLink';
import { useSession } from 'next-auth/react';
import { AdminSearchField } from '@/components/ui/admin/AdminSearchField';
import { Button } from '@/components/ui/button';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Search, Plus, FilterX } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { AddUserFormBackend } from '@/admin/AddUserFormBackend';
import { EditUserModal, loadUserForEdit } from '@/admin/EditUserModal';
import { useRecordLoader } from '@/hooks/useRecordLoader';
import { UserType } from '@/types';
import {
    getAccessLevelLabel,
    getAccessLevelColor,
    USER_TYPE_META,
    LANGUAGE_VALUES,
    getLanguageLabel,
} from '@/lib/user-enums';
import {
    OFFERED_USER_ACTIVITY_STATUSES,
    LEGACY_USER_ACTIVITY_STATUSES,
    getUserActivityStatusLabel,
    getUserActivityStatusColor,
} from '@/lib/user-activity-enums';
import { describeUnavailability, resolveEffectiveActivityStatus } from '@/lib/users/activityStatus';
import { CopyIdButton } from '@/admin/CopyableId';
import { MobileFilters } from '@/admin/MobileFilters';
import { AideLink } from '@/components/ui/admin/AideLink';
import { AdminPageHeader } from "@/components/ui/admin/AdminPageHeader";
import { AdminEmptyState } from "@/components/ui/admin/AdminEmptyState";
import { SearchRescue } from '@/components/ui/search-rescue';
import type { RescueSuggestion } from '@/lib/search-suggestion-types';
import type { PageInfo } from '@/lib/pagination';
import { AdminPaginatedList } from '@/admin/AdminPagination';

interface UsersTableProps {
    type: UserType;
    initialUsers: Array<{
        id: number;
        email: string | null;
        firstName: string | null;
        lastName: string | null;
        memberType: string;
        accessLevel: string;
        activityStatus: string;
        unavailableFrom: Date | string | null;
        unavailableUntil: Date | string | null;
        civility?: { name: string } | null;
    }>;
    /** Page courante, taille, total — lib/pagination.ts `pageInfo`. */
    pagination: PageInfo;
    initialSearch: string;
    initialStatus: string;
    initialLanguage: string;
    initialCotisation: string;
    currentUserAccessLevel?: string;
    /** « Vouliez-vous dire … ? », computed only when the search found nobody. */
    searchSuggestions?: RescueSuggestion[];
    /** The same search's matches in the OTHER tabs, when this one found someone. */
    alsoFoundIn?: { tab: string; label: string; count: number }[];
}

/**
 * Status badge: the EFFECTIVE status, with the end date of an unavailability
 * spelled out under it. A window that has elapsed, or has not started, simply
 * reads as Actif — nothing rewrote the row.
 */
function StatusCell({
    user,
}: {
    user: { activityStatus: string; unavailableFrom: Date | string | null; unavailableUntil: Date | string | null };
}) {
    const status = resolveEffectiveActivityStatus(user);
    const detail = describeUnavailability(user);

    return (
        <div className="flex flex-col gap-0.5">
            <Badge variant="status" className={`w-fit ${getUserActivityStatusColor(status)}`}>
                {getUserActivityStatusLabel(status)}
            </Badge>
            {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
        </div>
    );
}

export default function UsersTable({
                                       type,
                                       initialUsers,
                                       pagination,
                                       initialSearch,
                                       initialStatus,
                                       initialLanguage,
                                       initialCotisation,
                                       currentUserAccessLevel,
                                       searchSuggestions,
                                       alsoFoundIn = [],
                                   }: UsersTableProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [isPending, startTransition] = useTransition();
    // Pagination : un clic simple navigue dans une transition, pour griser la liste.
    const navigate = (href: string) => startTransition(() => router.push(href, { scroll: false }));

    const [searchTerm, setSearchTerm] = useState(initialSearch);
    const { data: session } = useSession();
    // Creating a permanent is a super_admin-only gesture (it's an accessLevel
    // change — see CLAUDE.md); any other tab (auditeurs, lecteurs,
    // bienfaiteurs) is open to admins too.
    const canCreateUsers = type === 'permanents'
        ? session?.user.accessLevel === 'super_admin'
        : session?.user.accessLevel === 'admin' || session?.user.accessLevel === 'super_admin';
    const [statusFilter, setStatusFilter] = useState(initialStatus || 'all');
    const [languageFilter, setLanguageFilter] = useState(initialLanguage || 'all');
    const [cotisationFilter, setCotisationFilter] = useState(initialCotisation || 'all');
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const addGuard = useDiscardGuard({
        description: 'Cette personne n’a pas encore été créée. En fermant, tout ce qui a été saisi sera perdu.',
    });

    const { plural, singular } = USER_TYPE_META[type];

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

    const handleSearch = () => {
        updateUrl({ search: searchTerm || undefined, page: '1' });
    };

    const handleClearSearch = () => {
        setSearchTerm('');
        updateUrl({ search: undefined, page: '1' });
    };

    const handleStatusFilter = (value: string) => {
        setStatusFilter(value);
        updateUrl({ status: value === 'all' ? undefined : value, page: '1' });
    };

    const handleLanguageFilter = (value: string) => {
        setLanguageFilter(value);
        updateUrl({ language: value === 'all' ? undefined : value, page: '1' });
    };

    const handleCotisationFilter = (value: string) => {
        setCotisationFilter(value);
        updateUrl({ cotisation: value === 'all' ? undefined : value, page: '1' });
    };

    // Every filter except the free-text search — the « Filtres » button's badge
    // on a phone, and whether « Effacer les filtres » shows. La langue ne
    // compte que sur l'onglet des lecteurs, le seul qui l'affiche.
    const activeFilterCount = [
        statusFilter !== 'all' && statusFilter !== '',
        cotisationFilter !== 'all',
        type === 'lecteurs' && languageFilter !== 'all',
    ].filter(Boolean).length;

    const handleClearFilters = () => {
        setStatusFilter('all');
        setCotisationFilter('all');
        setLanguageFilter('all');
        updateUrl({ status: undefined, cotisation: undefined, language: undefined, page: '1' });
    };

    const handleUserAdded = () => {
        setIsAddModalOpen(false);
        router.refresh();
    };

    // One request per open; the modal opens at once on its skeleton. Row click
    // and the ?user= deep link go through the same path.
    const userLoader = useRecordLoader(loadUserForEdit);
    const openUserById = (userId: number | string) => userLoader.open(String(userId));

    const closeUserModal = () => {
        userLoader.close();
        clearUserParam();
        // The activity-status changer (UserActivityHistory) inside this modal
        // persists via its own request without refreshing the table; the main-form
        // save path doesn't run for a status-only change. Refresh on close so the
        // new status shows without a hard reload.
        router.refresh();
    };

    const handleRowClick = (user: typeof initialUsers[0]) => openUserById(user.id);

    // Deep-link: open the edit modal when arriving with ?user=<id>.
    // openedRef prevents re-firing on router.refresh() / re-render for the same id.
    const userParam = searchParams.get('user');
    const openedRef = useRef<string | null>(null);

    useEffect(() => {
        if (userParam && openedRef.current !== userParam) {
            openedRef.current = userParam;
            openUserById(userParam);
        } else if (!userParam) {
            openedRef.current = null;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userParam]);

    const clearUserParam = () => {
        // No deep-link param to clear (the normal row-click edit case): do nothing.
        if (!searchParams.get('user')) return;
        const params = new URLSearchParams(searchParams.toString());
        params.delete('user');
        // Use the History API, not router.replace(), so dropping the param doesn't
        // start a navigation that pre-empts the router.refresh() fired right after it.
        const qs = params.toString();
        window.history.replaceState(window.history.state, '', qs ? `?${qs}` : window.location.pathname);
    };

    return (
        <Card className="border-border bg-card shadow-xl">
            <CardHeader className="border-b border-border">
                <AdminPageHeader
                    title={plural}
                    section={plural}
                    aide={<AideLink section="membres" />}
                    actions={canCreateUsers && (
                        <Button
                            onClick={() => setIsAddModalOpen(true)}
                            className="bg-primary hover:bg-primary/90 text-primary-foreground"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Ajouter un membre
                        </Button>
                    )}
                />
            </CardHeader>

            <CardContent className="pt-6">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2 mb-6">
                    <div className="flex flex-1 gap-2 sm:min-w-[280px]">
                        <AdminSearchField
                            id="users-search"
                            label={`Rechercher parmi les ${plural.toLowerCase()}`}
                            placeholder="Rechercher par nom, email…"
                            value={searchTerm}
                            onValueChange={setSearchTerm}
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                            onClear={handleClearSearch}
                        />
                        {/* Icône seule : son nom est dit aux lecteurs d'écran. */}
                        <Button onClick={handleSearch} size="icon" aria-label="Rechercher" className="shrink-0 bg-card border border-border text-foreground hover:bg-muted hover:text-white">
                            <Search className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <MobileFilters
                        activeCount={activeFilterCount}
                        className="flex flex-col md:flex-row md:flex-wrap gap-2"
                    >
                    <div className="sm:w-56">
                        <label htmlFor="users-status" className="text-sm text-muted-foreground mb-1.5 block">Statut</label>
                        <Select value={statusFilter} onValueChange={handleStatusFilter}>
                            <SelectTrigger id="users-status" className="bg-card border-border text-foreground">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-border">
                                <SelectItem value="all" className="text-foreground">Tous les statuts</SelectItem>
                                <SelectItem value="inactive" className="text-foreground">Non actifs (tous sauf actifs)</SelectItem>
                                {OFFERED_USER_ACTIVITY_STATUSES.map((s) => (
                                    <SelectItem key={s} value={s} className="text-foreground">
                                        {getUserActivityStatusLabel(s)}
                                    </SelectItem>
                                ))}
                                {/* Retired statuses stay filterable so the people left
                                    on them can still be found — just listed apart. */}
                                {LEGACY_USER_ACTIVITY_STATUSES.map((s) => (
                                    <SelectItem key={s} value={s} className="text-muted-foreground">
                                        {getUserActivityStatusLabel(s)} (ancien)
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="sm:w-52">
                        <label htmlFor="users-cotisation" className="text-sm text-muted-foreground mb-1.5 block">Cotisation</label>
                        <Select value={cotisationFilter} onValueChange={handleCotisationFilter}>
                            <SelectTrigger id="users-cotisation" className="bg-card border-border text-foreground">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-border">
                                <SelectItem value="all" className="text-foreground">Toutes les cotisations</SelectItem>
                                <SelectItem value="a_jour" className="text-foreground">Cotisation à jour</SelectItem>
                                <SelectItem value="en_retard" className="text-foreground">Cotisation non à jour</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {type === 'lecteurs' && (
                        <div className="sm:w-48">
                            <label htmlFor="users-language" className="text-sm text-muted-foreground mb-1.5 block">Langue</label>
                            <Select value={languageFilter} onValueChange={handleLanguageFilter}>
                                <SelectTrigger id="users-language" className="bg-card border-border text-foreground">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    <SelectItem value="all" className="text-foreground">Toutes les langues</SelectItem>
                                    {LANGUAGE_VALUES.map((l) => (
                                        <SelectItem key={l} value={l} className="text-foreground">
                                            {getLanguageLabel(l)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    </MobileFilters>
                </div>

                {/* Another tab: its own page, the search and filters carried over —
                    the same link « Essayez plutôt » builds when nobody is found. */}
                {initialUsers.length > 0 && alsoFoundIn.length > 0 && (
                    <p className="-mt-3 mb-4 text-sm text-muted-foreground">
                        Aussi dans :{' '}
                        {alsoFoundIn.map((t, i) => {
                            const params = new URLSearchParams(searchParams.toString());
                            params.delete('page');
                            return (
                                <span key={t.tab}>
                                    {i > 0 && <span aria-hidden className="text-muted-foreground/50"> · </span>}
                                    <IntentLink
                                        href={`/admin/users/${t.tab}?${params.toString()}`}
                                        className={TEXT_LINK}
                                    >
                                        {t.label} ({t.count})
                                    </IntentLink>
                                </span>
                            );
                        })}
                    </p>
                )}

                <AdminPaginatedList
                    info={pagination}
                    noun={{ one: singular, many: `${singular}s`, feminine: false }}
                    label="Pages de la liste"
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
                <div className="space-y-6">
                    {initialUsers.length === 0 ? (
                        <AdminEmptyState
                            message={<>Aucun {singular} trouv&#233;</>}
                            onClearFilters={activeFilterCount > 0 && !searchSuggestions?.length ? handleClearFilters : undefined}
                        >
                            <SearchRescue
                                suggestions={searchSuggestions}
                                unit={{ one: 'personne', many: 'personnes', feminine: true }}
                                onApply={(s) => {
                                    setSearchTerm(s.query);
                                    // A lifted filter is its URL parameter, cleared.
                                    const lifted = Object.fromEntries(s.lifted.map((key) => [key, undefined]));
                                    if (s.kind === 'scope' && s.scope) {
                                        // Another tab: its own page, the other filters carried over.
                                        const params = new URLSearchParams(searchParams.toString());
                                        params.set('search', s.query);
                                        params.delete('page');
                                        startTransition(() => router.push(`/admin/users/${s.scope}?${params.toString()}`));
                                        return;
                                    }
                                    updateUrl({ ...lifted, search: s.query, page: '1' });
                                }}
                                onOpenRow={(row, s) => {
                                    // The dialogue is shaped by its tab's member type: a person
                                    // from another tab opens there, through its deep link.
                                    if (s.kind === 'scope' && s.scope) {
                                        const href = `/admin/users/${s.scope}?user=${row.id}`;
                                        announceNavigation(href);
                                        router.push(href);
                                    } else {
                                        openUserById(row.id);
                                    }
                                }}
                            />
                        </AdminEmptyState>
                    ) : (
                        <div className="border border-border rounded-lg overflow-clip">
                            <div>
                                <Table stickyHeader mobileCards>
                                    <TableHeader className="bg-card">
                                        <TableRow className="border-b border-border hover:bg-muted">
                                            <TableHead className="text-foreground font-medium">ID</TableHead>
                                            {/* Le nom d'abord : c'est par lui qu'on cherche quelqu'un, et
                                                beaucoup d'auditeurs n'ont pas d'email. */}
                                            <TableHead className="text-foreground font-medium">Nom complet</TableHead>
                                            <TableHead className="text-foreground font-medium">Email</TableHead>
                                            {/* Sur un onglet d'un seul type de membre, une colonne \u00ab Type \u00bb
                                                r\u00e9p\u00e9terait l'onglet sur chaque ligne ; seuls les permanents
                                                ont une valeur qui varie : leur niveau d'acc\u00e8s. */}
                                            {type === 'permanents' && (
                                                <TableHead className="text-foreground font-medium">Niveau d&apos;acc&#232;s</TableHead>
                                            )}
                                            <TableHead className="text-foreground font-medium">Statut</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {initialUsers.map((user) => (
                                            <TableRow
                                                key={user.id}
                                                onClick={() => handleRowClick(user)}
                                                className="group border-b border-border hover:bg-muted cursor-pointer"
                                            >
                                                <TableCell className="font-medium text-foreground whitespace-nowrap">
                                                    <CopyIdButton id={user.id} label="de la personne" />
                                                </TableCell>
                                                <TableCell className="font-medium text-foreground">
                                                    {(user.firstName || user.lastName || user.civility)
                                                        ? `${user.civility?.name ? user.civility.name + ' ' : ''}${user.firstName || ''} ${user.lastName || ''}`.trim()
                                                        : <span className="font-normal text-muted-foreground italic">Non d&#233;fini</span>}
                                                </TableCell>
                                                <TableCell className="text-foreground">
                                                    {user.email || <span className="text-muted-foreground italic">Non d&#233;fini</span>}
                                                </TableCell>
                                                {type === 'permanents' && (
                                                    <TableCell>
                                                        <Badge variant="status" className={getAccessLevelColor(user.accessLevel)}>
                                                            {getAccessLevelLabel(user.accessLevel)}
                                                        </Badge>
                                                    </TableCell>
                                                )}
                                                <TableCell>
                                                    <StatusCell user={user} />
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    )}

                </div>

                </AdminPaginatedList>
            </CardContent>

            <Dialog open={isAddModalOpen} onOpenChange={(open) => addGuard.onOpenChange(open, setIsAddModalOpen)}>
                <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                    <DialogHeader>
                        <DialogTitle className="text-foreground">Ajouter un membre</DialogTitle>
                    </DialogHeader>
                    <div className="px-1">
                        <AddUserFormBackend
                            onSuccess={handleUserAdded}
                            userType={type}
                            currentUserAccessLevel={currentUserAccessLevel}
                            dirtyRef={addGuard.dirtyRef}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            {userLoader.openId && (
                <EditUserModal
                    // A fresh form per person: its state is seeded from the loaded record once.
                    key={userLoader.openId}
                    isOpen
                    onOpenChange={(open) => { if (!open) closeUserModal(); }}
                    userId={userLoader.openId}
                    user={userLoader.data}
                    error={userLoader.error}
                    currentUserAccessLevel={currentUserAccessLevel}
                    userType={type}
                />
            )}
        </Card>
    );
}