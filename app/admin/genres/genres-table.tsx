'use client';

import { useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { AdminSearchField } from "@/components/ui/admin/AdminSearchField";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { AddGenreFormBackend, EditGenreFormBackend } from '@/admin/GenreFormBackendBase';
import { CopyableId } from '@/admin/CopyableId';
import type { Genre } from '@/types';
import { AideLink } from '@/components/ui/admin/AideLink';
import { AdminPageHeader } from "@/components/ui/admin/AdminPageHeader";
import { AdminEmptyState } from "@/components/ui/admin/AdminEmptyState";
import { SearchRescue } from '@/components/ui/search-rescue';
import type { RescueRow, RescueSuggestion } from '@/lib/search-suggestion-types';
import type { PageInfo } from '@/lib/pagination';
import { AdminPaginatedList } from '@/admin/AdminPagination';

export interface GenreRow extends Genre {
    /** Books already carrying this genre — surfaced in the edit dialogue. */
    booksCount?: number;
}

interface GenresTableProps {
    initialGenres: GenreRow[];
    /** Page courante, taille, total — lib/pagination.ts `pageInfo`. */
    pagination: PageInfo;
    initialSearch: string;
    /** « Vouliez-vous dire … ? », computed only when the search found nothing. */
    searchSuggestions?: RescueSuggestion<RescueRow & { genre: GenreRow }>[];
}

export function GenresTable({ initialGenres, pagination, initialSearch, searchSuggestions }: GenresTableProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    // Pagination : un clic simple navigue dans une transition, pour griser la liste.
    const navigate = (href: string) => startTransition(() => router.push(href, { scroll: false }));
    const searchParams = useSearchParams();
    const [search, setSearch] = useState(initialSearch);
    const [isAddOpen, setIsAddOpen] = useState(false);
    const [editing, setEditing] = useState<GenreRow | null>(null);
    // ✕, Échap, un clic à côté ou « Annuler » demandent d'abord si la saisie est en cours.
    const addGuard = useDiscardGuard({
        description: 'Ce genre n’a pas encore été créé. En fermant, tout ce qui a été saisi sera perdu.',
    });
    const editGuard = useDiscardGuard({
        description: 'Les modifications apportées à ce genre n’ont pas été enregistrées. En fermant, elles seront perdues.',
    });
    const closeEdit = () => setEditing(null);

    const handleSaved = () => {
        setEditing(null);
        setIsAddOpen(false);
        router.refresh();
    };

    // Keep the search box in sync with the URL (back/forward, deep links)
    // without an effect: adjust state during render when the URL value changes.
    const urlSearch = searchParams.get('search') ?? '';
    const [syncedSearch, setSyncedSearch] = useState(urlSearch);
    if (urlSearch !== syncedSearch) {
        setSyncedSearch(urlSearch);
        setSearch(urlSearch);
    }

    const handleSearch = (value: string) => {
        setSearch(value);
        const params = new URLSearchParams(searchParams);
        if (value) {
            params.set('search', value);
        } else {
            params.delete('search');
        }
        params.delete('page'); // Reset to first page on search
        router.push(`?${params.toString()}`);
    };

    return (
        <Card className="bg-card border-border">
            <CardHeader className="border-b border-border">
                <AdminPageHeader
                    title="Genres"
                    section="Genres"
                    aide={<AideLink section="genres" />}
                    actions={
                        <Button
                            className="w-full sm:w-auto bg-primary hover:bg-primary/90"
                            onClick={() => setIsAddOpen(true)}
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Ajouter un genre
                        </Button>
                    }
                />
            </CardHeader>
            <CardContent className="pt-6">
                <div className="flex items-center gap-2 mb-4">
                    <AdminSearchField
                        id="genres-search"
                        label="Rechercher un genre"
                        placeholder="Rechercher des genres…"
                        value={search}
                        onValueChange={handleSearch}
                        className="max-w-sm"
                    />
                </div>

                <AdminPaginatedList
                    info={pagination}
                    noun={{ one: 'genre', many: 'genres' }}
                    label="Pages des genres"
                    onNavigate={navigate}
                    pending={isPending}
                >
                {initialGenres.length === 0 ? (
                    <AdminEmptyState message="Aucun genre trouvé">
                        <SearchRescue
                            suggestions={searchSuggestions}
                            unit={{ one: 'genre', many: 'genres' }}
                            onApply={(s) => handleSearch(s.query)}
                            onOpenRow={(row) => setEditing(row.genre)}
                        />
                    </AdminEmptyState>
                ) : (
                <div className="rounded-md border border-border bg-card">
                    <Table stickyHeader mobileCards>
                        <TableHeader className="bg-card">
                            <TableRow className="border-b border-border">
                                <TableHead className="text-foreground font-medium">Nom</TableHead>
                                <TableHead className="text-foreground font-medium">Description</TableHead>
                                <TableHead className="text-foreground font-medium">Livres</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialGenres.map((genre) => (
                                <TableRow
                                    key={genre.id}
                                    className="border-b border-border hover:bg-muted cursor-pointer"
                                    onClick={() => setEditing(genre)}
                                >
                                    <TableCell className="text-foreground">
                                        {/* La ligne entière ouvre le genre ; le nom est le
                                            bouton qui le fait au clavier — plus de colonne
                                            « Actions » qui répétait le clic sur la ligne. */}
                                        <button
                                            type="button"
                                            className="text-left font-medium hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setEditing(genre);
                                            }}
                                        >
                                            {genre.name}
                                        </button>
                                    </TableCell>
                                    <TableCell className="text-foreground">{genre.description || '—'}</TableCell>
                                    <TableCell className="text-muted-foreground">{genre.booksCount ?? '—'}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
                )}

                </AdminPaginatedList>
            </CardContent>

            {/* Add */}
            <Dialog open={isAddOpen} onOpenChange={(open) => addGuard.onOpenChange(open, setIsAddOpen)}>
                <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                    <DialogHeader>
                        <DialogTitle className="text-foreground">Ajouter un genre</DialogTitle>
                    </DialogHeader>
                    <div className="px-1">
                        <AddGenreFormBackend
                            onSuccess={handleSaved}
                            onCancel={() => addGuard.requestClose(() => setIsAddOpen(false))}
                            dirtyRef={addGuard.dirtyRef}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            {/* Edit */}
            {editing && (
                <Dialog open onOpenChange={(open) => editGuard.onOpenChange(open, (open) => { if (!open) closeEdit(); })}>
                    <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                        <DialogHeader>
                            <DialogTitle className="text-foreground flex flex-wrap items-center gap-2">
                                Modifier le genre
                                <CopyableId id={editing.id} label="du genre" />
                            </DialogTitle>
                        </DialogHeader>
                        <div className="px-1">
                            <EditGenreFormBackend
                                genreId={editing.id}
                                initialData={{
                                    name: editing.name,
                                    description: editing.description ?? '',
                                }}
                                booksCount={editing.booksCount}
                                onSuccess={handleSaved}
                                onCancel={() => editGuard.requestClose(closeEdit)}
                                dirtyRef={editGuard.dirtyRef}
                            />
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </Card>
    );
}