'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Printer, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { toast } from '@/hooks/use-toast';
import { printListVersion } from '@/lib/books/printList';
import { parisDateTimeDisplay } from '@/lib/paris-day';
import {
    LIST_VERSION_NOTE_MAX_LENGTH,
    listVersionLabel,
    listVersionsUrl,
    type ListVersionSummary,
    type ListVersionsResponse,
} from '@/lib/books/listVersions';

/**
 * L'historique des versions finalisées d'une liste (lib/books/listVersions.ts),
 * relu à chaque changement de `revision` — la liste enregistrée de l'éditeur :
 * « modifiée depuis » suit alors chaque enregistrement et chaque note.
 */
export function useListVersions(listId: number | undefined, revision: unknown) {
    const [data, setData] = useState<ListVersionsResponse | null>(null);
    const [reloads, setReloads] = useState(0);
    // L'historique ne sert qu'à le consulter : sans lui, l'éditeur reste
    // utilisable. Mais la fenêtre des versions le dit, au lieu de charger sans fin.
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (listId === undefined) return;
        let current = true;
        fetch(listVersionsUrl(listId))
            .then((res) => {
                if (!res.ok) throw new Error('LOAD_FAILED');
                return res.json() as Promise<ListVersionsResponse>;
            })
            .then((body) => {
                if (!current) return;
                setData(body);
                setFailed(false);
            })
            .catch(() => {
                if (current) setFailed(true);
            });
        return () => {
            current = false;
        };
    }, [listId, revision, reloads]);

    const add = (version: ListVersionSummary) =>
        setData((prev) => ({ versions: [version, ...(prev?.versions ?? [])], changedSinceLast: false, changes: { list: false, layout: false } }));
    // Retirée tout de suite ; relu ensuite, pour que la version précédente
    // devienne la dernière et que « modifiée depuis » se compare à elle.
    const remove = (versionId: number) => {
        setData((prev) => prev && { ...prev, versions: prev.versions.filter((v) => v.id !== versionId) });
        setReloads((n) => n + 1);
    };
    // Relu à l'ouverture du menu « ⋯ » : la mise en page commune s'enregistre
    // depuis l'aperçu, sans toucher à la liste, et « Finaliser » doit le voir.
    const refresh = () => setReloads((n) => n + 1);
    return { data, failed, add, remove, refresh };
}

interface FinalizeListDialogProps {
    listId: number;
    /**
     * La liste a des modifications non enregistrées : elles seront enregistrées
     * avant de finaliser. `publicVisible` : la liste est (ou sera) visible sur le
     * site, et les enregistrer les y publie, ce qui se dit avant de le faire.
     */
    unsaved: { publicVisible: boolean } | null;
    /**
     * La mise en page réglée dans l'aperçu n'est pas enregistrée. La version
     * garde la mise en page enregistrée (buildListSnapshot) : la fenêtre le dit,
     * comme l'impression (décembre 2026 : 11 pt vus dans l'aperçu, une version
     * finalisée en 12, imprimée en 12).
     */
    unsavedLayout: boolean;
    /** Enregistre la liste ; rend null si c'est fait, sinon le message d'erreur. */
    saveFirst: () => Promise<string | null>;
    onClose: () => void;
    onFinalized: (version: ListVersionSummary) => void;
}

/** « Finaliser la liste… » : garde une copie de la liste enregistrée et de sa mise en page. */
export function FinalizeListDialog({ listId, unsaved, unsavedLayout, saveFirst, onClose, onFinalized }: FinalizeListDialogProps) {
    const [draft, setDraft] = useState('');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Figé à l'ouverture : l'enregistrement rend la liste « propre » en plein
    // envoi, et le bouton ne doit pas changer de nom sous le curseur.
    const [mustSave] = useState(unsaved);
    const [layoutLeftOut] = useState(unsavedLayout);
    const discard = useDiscardGuard({
        dirty: !pending && draft.trim() !== '',
        description: 'La liste n’a pas été finalisée. En fermant, la note saisie sera perdue.',
    });

    const submit = async () => {
        setPending(true);
        setError(null);
        try {
            if (mustSave) {
                // Échec : rien n'est finalisé. Le message s'affiche aussi en tête
                // de l'éditeur, comme après « Enregistrer ».
                const saveError = await saveFirst();
                if (saveError) throw new Error(saveError);
            }
            const res = await fetch(listVersionsUrl(listId), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ note: draft.trim() || null }),
            });
            const body = await res.json().catch(() => null);
            if (!res.ok) {
                const reason = body?.error || "La liste n'a pas pu être finalisée. Réessayez.";
                // Enregistrée sans être finalisée : le dire, sinon on croirait
                // les modifications perdues avec la version.
                throw new Error(mustSave ? `Vos modifications ont été enregistrées. ${reason}` : reason);
            }
            onFinalized(body as ListVersionSummary);
        } catch (err) {
            setError(err instanceof Error ? err.message : "La liste n'a pas pu être finalisée.");
            setPending(false);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => discard.onOpenChange(open, (open) => { if (!open && !pending) onClose(); })}>
            <DialogContent className="max-w-lg bg-card border-border">
                <DialogHeader>
                    <DialogTitle className="text-foreground">Finaliser cette liste ?</DialogTitle>
                    <DialogDescription>
                        Une copie de la liste et de sa mise en page est gardée dans l&apos;historique. Vous pourrez
                        toujours la modifier ensuite.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-1.5">
                    <label htmlFor="list-version-note" className="text-sm font-medium text-foreground">
                        Note <span className="font-normal text-muted-foreground">(facultative)</span>
                    </label>
                    <Textarea
                        id="list-version-note"
                        autoFocus
                        value={draft}
                        maxLength={LIST_VERSION_NOTE_MAX_LENGTH}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder="Par exemple : Validée par la présidente"
                        className="min-h-[90px] bg-field border-border text-foreground placeholder:text-muted-foreground"
                    />
                    <p className="text-right text-sm text-muted-foreground">
                        {draft.length} / {LIST_VERSION_NOTE_MAX_LENGTH}
                    </p>
                </div>
                {mustSave && (
                    <p className="text-sm text-muted-foreground">
                        {mustSave.publicVisible
                            ? 'Vos modifications seront enregistrées avant de finaliser, et apparaîtront sur le site public.'
                            : 'Vos modifications seront enregistrées avant de finaliser.'}
                    </p>
                )}
                {/* Les mots de l'avertissement d'impression (CoupDeCoeurPDFButton) :
                    la mise en page de l'aperçu n'entre pas dans la version. */}
                {layoutLeftOut && (
                    <p className="text-sm text-muted-foreground">
                        {/* Espaces insécables dans les guillemets : un « seul en fin de ligne. */}
                        {'Vous avez réglé la mise en page dans l’aperçu sans cliquer sur « Enregistrer la mise en page ». ' +
                            'La version gardera la mise en page enregistrée, pas celle de l’aperçu. Pour garder celle de l’aperçu, ' +
                            'annulez, cliquez sur « Enregistrer la mise en page » dans l’aperçu, puis finalisez.'}
                    </p>
                )}
                {error && (
                    <Alert variant="destructive">
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                )}
                <DialogFooter className="gap-2">
                    <Button type="button" variant="outline" onClick={() => discard.requestClose(onClose)} disabled={pending}>
                        Annuler
                    </Button>
                    <Button type="button" variant="save" disabled={pending} onClick={() => void submit()}>
                        {pending && <Loader2 className="animate-spin" />}
                        {mustSave
                            ? 'Enregistrer et finaliser'
                            : layoutLeftOut
                                ? 'Finaliser sans la nouvelle mise en page'
                                : 'Finaliser'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

interface ListVersionsDialogProps {
    listId: number;
    /** null : pas encore chargées. */
    versions: ListVersionSummary[] | null;
    onClose: () => void;
    /** L'historique n'a pas pu être chargé. */
    failed: boolean;
    /** Une version vient d'être supprimée (masquée). */
    onDeleted: (versionId: number) => void;
}

/**
 * Les versions finalisées. Chacune s'imprime depuis sa copie, avec la mise en
 * page d'alors : ni la liste ni la mise en page d'aujourd'hui n'entrent dans le
 * PDF. « Supprimer » ne fait que la masquer (voir la route DELETE) : une
 * version finalisée par erreur sort de l'historique, son numéro reste pris.
 */
export function ListVersionsDialog({ listId, versions, failed, onClose, onDeleted }: ListVersionsDialogProps) {
    const confirm = useConfirm();
    const [printing, setPrinting] = useState<number | null>(null);
    const [deleting, setDeleting] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const busy = printing !== null || deleting !== null;

    const remove = async (version: ListVersionSummary) => {
        if (busy) return;
        const ok = await confirm({
            title: `Supprimer la ${listVersionLabel(version).toLowerCase()} ?`,
            // Sa note en tête, pour ne pas supprimer la mauvaise ; dans le texte
            // plutôt que le titre, où 300 caractères n'auraient pas leur place.
            description:
                (version.note ? `« ${version.note} »\n\n` : '') +
                'Elle n’apparaîtra plus dans les versions finalisées. Son numéro ne sera pas réutilisé.',
            confirmLabel: 'Supprimer',
            destructive: true,
        });
        if (!ok) return;
        setDeleting(version.id);
        setError(null);
        try {
            const res = await fetch(`${listVersionsUrl(listId)}/${version.id}`, { method: 'DELETE' });
            const body = await res.json().catch(() => null);
            if (!res.ok) throw new Error(body?.error || "Cette version n'a pas pu être supprimée. Réessayez.");
            onDeleted(version.id);
            toast({ title: `${listVersionLabel(version)} supprimée` });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur inattendue');
        } finally {
            setDeleting(null);
        }
    };

    const print = async (version: ListVersionSummary) => {
        if (busy) return;
        setPrinting(version.id);
        setError(null);
        try {
            await printListVersion(listId, version);
        } catch (err) {
            console.error('List version print failed:', err);
            setError(err instanceof Error ? err.message : 'Erreur inattendue');
        } finally {
            setPrinting(null);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-lg bg-card border-border">
                <DialogHeader>
                    <DialogTitle className="text-foreground">Versions finalisées</DialogTitle>
                    <DialogDescription>
                        Chaque version s&apos;imprime telle qu&apos;elle était le jour où elle a été finalisée, avec sa
                        mise en page.
                    </DialogDescription>
                </DialogHeader>
                {versions === null && failed ? (
                    <Alert variant="destructive">
                        <AlertDescription>Les versions finalisées n&apos;ont pas pu être chargées. Fermez cette fenêtre et réessayez.</AlertDescription>
                    </Alert>
                ) : versions === null ? (
                    <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
                    </div>
                ) : versions.length === 0 ? (
                    <p className="py-3 text-sm text-muted-foreground">Aucune version finalisée.</p>
                ) : (
                    <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
                        {versions.map((version) => {
                            const label = listVersionLabel(version);
                            return (
                                <li key={version.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium text-foreground">{label}</div>
                                        <div className="text-sm text-muted-foreground">
                                            {parisDateTimeDisplay(version.createdAt)}
                                            {version.finalizedBy && `, par ${version.finalizedBy}`}
                                        </div>
                                        {version.note && (
                                            <p className="mt-1 break-words text-sm italic text-muted-foreground">{version.note}</p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={busy}
                                            onClick={() => void print(version)}
                                            className="flex items-center gap-2"
                                        >
                                            {printing === version.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                                            {printing === version.id ? 'Génération…' : 'Imprimer cette version'}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={busy}
                                            onClick={() => void remove(version)}
                                            title={`Supprimer la ${label.toLowerCase()}`}
                                            aria-label={`Supprimer la ${label.toLowerCase()}`}
                                            className="h-8 w-8 p-0 text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                        >
                                            {deleting === version.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                        </Button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {error && (
                    <Alert variant="destructive">
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                )}
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose}>
                        Fermer
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
