'use client';

import React, { useState } from 'react';
import { Printer, Loader2 } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { ConfirmOptions } from '@/components/ui/confirm-dialog';
import { useUnsavedPrintGuard } from '@/hooks/useUnsavedPrintGuard';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import { visibleListEntries } from '@/lib/books/listEntries';
import { LIST_LAYOUT_URL, toListLayout } from '@/lib/books/listLayout';
import { listVersionLabel, listVersionsUrl, type ListVersionSummary, type ListVersionsResponse } from '@/lib/books/listVersions';
import { listPdfFileName, printListPdf, printListVersion } from '@/lib/books/printList';
import { parisDate } from '@/lib/paris-day';

interface CoupDeCoeurPDFButtonProps {
    /** The list is only ever printed by id — the table only carries rows, and the
     * editor screen would otherwise print a genre-less document (its own fetch
     * doesn't ask for genres). One fetch, always with genres, keeps both callers
     * in sync with the public export. */
    coupDeCoeurId: number;
    /** `icon` is the compact form for table rows. */
    variant?: 'button' | 'icon';
    /**
     * L'éditeur a des modifications non enregistrées : la liste s'imprime
     * depuis la base, l'impression prévient d'abord (useUnsavedPrintGuard).
     */
    unsaved?: boolean;
    /**
     * La mise en page réglée dans l'aperçu n'est pas enregistrée : l'aperçu la
     * montre, mais la liste s'imprime dans la mise en page enregistrée.
     * L'impression prévient d'abord, comme pour `unsaved`.
     */
    unsavedLayout?: boolean;
    className?: string;
}

const FULL_TEXT = 'Imprimer la liste de livres';

// La mise en page se règle dans l'aperçu, qui la montre aussitôt, et s'enregistre
// à part (« Enregistrer la mise en page ») : sans un mot, 11 pt réglés et vus
// dans l'aperçu sortaient en 12, la taille enregistrée (décembre 2026). Le dire
// avec les mots de l'aperçu, pas ceux du formulaire.
const UNSAVED_LAYOUT_PROMPT: ConfirmOptions = {
    title: 'Mise en page non enregistrée',
    description:
        'Vous avez réglé la mise en page dans l’aperçu sans cliquer sur « Enregistrer la mise en page ». La liste s’imprimera dans la mise en page enregistrée, pas dans celle de l’aperçu.\n\nPour imprimer celle de l’aperçu, revenez à l’aperçu, cliquez sur « Enregistrer la mise en page », puis imprimez.',
    confirmLabel: 'Imprimer sans la nouvelle mise en page',
    cancelLabel: 'Revenir à l’aperçu',
};

// Les deux à la fois : une seule question, plutôt que deux fenêtres à la suite.
const UNSAVED_LIST_AND_LAYOUT_PROMPT: ConfirmOptions = {
    title: 'Modifications non enregistrées',
    description:
        'Vous avez modifié cette liste et réglé la mise en page sans les enregistrer. Le document imprimé reprendra la liste et la mise en page enregistrées : vos modifications n’y figureront pas.\n\nPour qu’elles y figurent, cliquez sur « Enregistrer » en bas de la page et sur « Enregistrer la mise en page » dans l’aperçu, puis imprimez.',
    confirmLabel: 'Imprimer sans mes modifications',
    cancelLabel: 'Revenir au formulaire',
};

/** Ce qui a changé depuis la dernière version, dit en une phrase. */
const changesSentence = ({ list, layout }: ListVersionsResponse['changes']) =>
    list && layout
        ? 'le contenu de la liste et la mise en page commune ont changé'
        : layout
            ? 'la mise en page commune a changé'
            : 'le contenu de la liste a changé';

export const CoupDeCoeurPDFButton: React.FC<CoupDeCoeurPDFButtonProps> = ({
    coupDeCoeurId,
    variant = 'button',
    unsaved = false,
    unsavedLayout = false,
    className = '',
}) => {
    const guardPrint = useUnsavedPrintGuard(
        unsaved || unsavedLayout,
        unsavedLayout ? (unsaved ? UNSAVED_LIST_AND_LAYOUT_PROMPT : UNSAVED_LAYOUT_PROMPT) : undefined,
    );
    const [isPrinting, setIsPrinting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // La liste a changé depuis sa dernière version finalisée : laquelle imprimer ?
    const [choice, setChoice] = useState<{ version: ListVersionSummary; changes: ListVersionsResponse['changes'] } | null>(null);

    const run = async (print: () => Promise<void>) => {
        setError(null);
        setIsPrinting(true);
        try {
            await print();
        } catch (err) {
            console.error('Coup de coeur print failed:', err);
            setError(err instanceof Error ? err.message : 'Erreur inattendue');
        } finally {
            setIsPrinting(false);
        }
    };

    const printCurrent = async () => {
        const [res, layoutRes] = await Promise.all([
            fetch(`/api/listes-de-livres/${coupDeCoeurId}`),
            // La mise en page commune des listes (lib/books/listLayout.ts).
            fetch(LIST_LAYOUT_URL),
        ]);
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || 'Échec du chargement de la liste de livres');
        // Pas de repli sur les valeurs d'origine : la liste imprimée est la
        // version officielle, elle ne part pas dans une autre mise en page.
        if (!layoutRes.ok) throw new Error("La mise en page des listes n'a pas pu être chargée. Réessayez.");
        const layout = toListLayout(await layoutRes.json());

        // The editor's route returns every book still attached to the list,
        // including soft-deleted ones (badged « Supprimé » there, so they come
        // back if the fiche is restored) and titles hidden from the public
        // catalogue. The printed list goes to auditeurs: it gets exactly what
        // the public export prints (app/(public)/listes-de-livres/data.ts), no more.
        type AdminListBook = CoupDeCoeur['books'][number] & { book: { deletedAt?: string | null; hiddenFromCatalogue?: boolean } };
        const list = data as Omit<CoupDeCoeur, 'books'> & { books: AdminListBook[] };
        const content: CoupDeCoeur = { ...list, books: visibleListEntries(list.books) };
        await printListPdf(content, layout, listPdfFileName(content.title));
    };

    /**
     * Une liste finalisée qui a changé depuis — la mise en page commune, une
     * fiche, la liste elle-même — ne s'imprime plus comme elle a été présentée.
     * Ni l'une ni l'autre n'est imprimée d'office : on choisit, en sachant ce
     * qui a changé. Sans version, ou sans changement (les deux PDF seraient
     * identiques), elle s'imprime directement, comme avant. Si l'historique ne
     * répond pas, la liste du jour s'imprime aussi : c'était le seul geste
     * jusqu'ici, il ne doit pas en dépendre.
     */
    const latestIfChanged = async () => {
        try {
            const res = await fetch(listVersionsUrl(coupDeCoeurId));
            if (!res.ok) return null;
            const body = (await res.json()) as ListVersionsResponse;
            const version = body.versions[0];
            return version && body.changedSinceLast ? { version, changes: body.changes } : null;
        } catch {
            return null;
        }
    };

    const handleClick = async (event: React.MouseEvent) => {
        // May sit inside a clickable table row — printing must not also open
        // the row's edit page.
        event.stopPropagation();
        event.preventDefault();
        if (isPrinting) return;
        if (!(await guardPrint())) return;

        setIsPrinting(true);
        const changed = await latestIfChanged();
        setIsPrinting(false);
        if (changed) setChoice(changed);
        else await run(printCurrent);
    };

    const choose = (print: () => Promise<void>) => {
        setChoice(null);
        void run(print);
    };

    return (
        <>
            {variant === 'icon' ? (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClick}
                    disabled={isPrinting}
                    title={FULL_TEXT}
                    aria-label={FULL_TEXT}
                    className={`h-8 w-8 p-0 text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-40 ${className}`}
                >
                    {isPrinting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                </Button>
            ) : (
                <Button
                    type="button"
                    variant="outline"
                    onClick={handleClick}
                    disabled={isPrinting}
                    title={FULL_TEXT}
                    className={`border-border bg-card text-foreground hover:bg-muted hover:text-white flex items-center gap-2 ${className}`}
                >
                    {isPrinting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                    {isPrinting ? 'Génération…' : FULL_TEXT}
                </Button>
            )}

            {/* Dans une ligne cliquable du tableau, un clic dans ces fenêtres — le fond
                compris — remonterait jusqu'à la ligne par l'arbre React (les portails
                le suivent) et ouvrirait la liste. Arrêté ici, pour les deux. */}
            <div hidden onClick={(e) => e.stopPropagation()}>
            <Dialog open={choice !== null} onOpenChange={(open) => !open && setChoice(null)}>
                <DialogContent className="max-w-lg bg-card border-border">
                    {choice && (
                        <>
                            <DialogHeader>
                                <DialogTitle className="text-foreground">Imprimer quelle version ?</DialogTitle>
                                <DialogDescription>
                                    Depuis la {listVersionLabel(choice.version).toLowerCase()} (finalisée le{' '}
                                    {parisDate(choice.version.createdAt)}), {changesSentence(choice.changes)}.
                                    {/* Sa note dit le plus souvent pourquoi elle compte (« Validée par
                                        la présidente ») : c'est elle qui fait choisir, plus que le numéro. */}
                                    {choice.version.note && (
                                        <span className="mt-2 block break-words italic">
                                            {listVersionLabel(choice.version)} : « {choice.version.note} »
                                        </span>
                                    )}
                                </DialogDescription>
                            </DialogHeader>
                            {/* Les deux impressions à égalité, sans bouton principal : aucune
                                n'est la bonne d'office. Annuler, en retrait, comme ailleurs. */}
                            <DialogFooter className="gap-2">
                                <Button type="button" variant="ghost" onClick={() => setChoice(null)}>
                                    Annuler
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => choose(() => printListVersion(coupDeCoeurId, choice.version))}
                                >
                                    Imprimer la {listVersionLabel(choice.version).toLowerCase()}
                                </Button>
                                <Button type="button" variant="outline" onClick={() => choose(printCurrent)}>
                                    Imprimer la liste actuelle
                                </Button>
                            </DialogFooter>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={!!error} onOpenChange={(open) => !open && setError(null)}>
                <DialogContent className="max-w-md bg-card border-border">
                    <DialogHeader>
                        <DialogTitle className="text-foreground">Liste de livres</DialogTitle>
                        <DialogDescription className="text-muted-foreground">{error}</DialogDescription>
                    </DialogHeader>
                    <div className="flex justify-end pt-1">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setError(null)}
                            className="border-border bg-card text-foreground hover:bg-muted hover:text-white"
                        >
                            Fermer
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
            </div>
        </>
    );
};
