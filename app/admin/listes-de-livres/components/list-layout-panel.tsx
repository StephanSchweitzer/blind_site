'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/hooks/use-toast';
import { parisDate } from '@/lib/paris-day';
import {
    DEFAULT_LIST_LAYOUT,
    LIST_LAYOUT_OPTIONS,
    LIST_LAYOUT_TEXT_FIELDS,
    LIST_LAYOUT_TEXT_MAX,
    LIST_LAYOUT_URL,
    layoutOptionLabel,
    layoutTextProblem,
    sameListLayout,
    toListLayout,
    type ListLayout,
    type ListLayoutPlacement,
    type ListLayoutSettings,
    type ListLayoutText,
} from '@/lib/books/listLayout';

/** Les réglages, dans l'ordre où on lit une page : le texte, puis les blancs de haut en bas. */
const FIELDS: { field: keyof ListLayoutSettings; label: string }[] = [
    { field: 'bodySize', label: 'Taille du texte' },
    { field: 'lineSpacing', label: 'Interligne' },
    { field: 'spaceBetweenBooks', label: 'Espace entre deux livres' },
    { field: 'spaceBeforeGenre', label: 'Espace avant un genre' },
    { field: 'spaceAfterGenre', label: 'Espace sous un genre' },
    { field: 'genreSeparator', label: 'Entre deux genres' },
    { field: 'descriptionAlign', label: 'Alignement des présentations' },
];

/** Les deux textes fixes de la liste imprimée, dans l'ordre où elle les imprime. */
// Sans phrase d'aide sous chaque champ : le titre et les cases disent où le texte
// s'imprime, et l'aperçu le montre. Seul un problème (texte vide, trop long) s'écrit dessous.
const TEXT_LABELS: Record<ListLayoutText, string> = {
    noticeText: 'Message de l’encadré',
    contactText: 'Pour adresser une demande',
};

/** Où s'imprime « Pour adresser une demande » : chaque case se coche ou se décoche librement, les deux comprises. */
const PLACEMENTS: { field: ListLayoutPlacement; label: string }[] = [
    { field: 'contactAtTop', label: 'En tête, dans l’encadré' },
    { field: 'contactAtEnd', label: 'À la fin de la liste' },
];

/** Qui a enregistré la mise en page en dernier, et quand (GET/PUT de LIST_LAYOUT_URL). */
export interface ListLayoutSaver {
    savedBy: string | null;
    savedAt: string | null;
    /** Des listes ont des versions finalisées, qui gardent leur mise en page (lib/books/listVersions.ts). */
    finalizedVersions: boolean;
}

export const layoutSaverOf = (data: unknown): ListLayoutSaver => {
    const body = (data ?? {}) as Partial<Record<keyof ListLayoutSaver, unknown>>;
    return {
        savedBy: typeof body.savedBy === 'string' ? body.savedBy : null,
        savedAt: typeof body.savedAt === 'string' ? body.savedAt : null,
        finalizedVersions: body.finalizedVersions === true,
    };
};

/**
 * « Enregistrée par Odile Martin, le 8 décembre 2026 » ; rien tant qu'elle n'a
 * jamais été enregistrée. Dite au bout de la barre « Mise en page de toutes les
 * listes » (PdfPreviewPane), pas dans les réglages : chaque ligne prise en tête
 * du volet est prise sur les pages qu'on règle.
 */
export const layoutSavedLine = ({ savedBy, savedAt }: ListLayoutSaver): string | null => {
    const day = savedAt && parisDate(savedAt, { day: 'numeric', month: 'long', year: 'numeric' });
    if (!day) return null;
    return savedBy ? `Enregistrée par ${savedBy}, le ${day}` : `Enregistrée le ${day}`;
};

interface ListLayoutPanelProps {
    id: string;
    /** L'id de la barre « Mise en page de toutes les listes » du volet, qui nomme ces réglages et les replie. */
    labelledBy: string;
    /** Ouverts depuis le bouton de l'en-tête, loin d'ici : le focus les rejoint. Pas depuis la barre, juste au-dessus. */
    focusOnOpen: boolean;
    /** La mise en page enregistrée, commune à toutes les listes. */
    saved: ListLayout;
    /** Celle que montre l'aperçu, enregistrée ou non. */
    draft: ListLayout;
    onDraftChange: (layout: ListLayout) => void;
    onSaved: (layout: ListLayout, saver: ListLayoutSaver) => void;
    /** Des listes ont des versions finalisées : dit avant d'enregistrer qu'elles ne changent pas. */
    finalizedVersions: boolean;
}

/**
 * « Mise en page » : le volet de l'aperçu PDF règle la présentation commune à
 * toutes les listes imprimées (lib/books/listLayout.ts). L'aperçu suit chaque
 * choix aussitôt, comme dans un traitement de texte ; rien ne change pour les
 * autres ni sur le site avant « Enregistrer la mise en page ».
 */
export function ListLayoutPanel({ id, labelledBy, focusOnOpen, saved, draft, onDraftChange, onSaved, finalizedVersions }: ListLayoutPanelProps) {
    const baseId = useId();
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Les textes, repliés d'office : ouverts, ils prenaient la moitié du volet, et
    // les pages qu'on règle passaient sous le pli. On les change rarement.
    const [textsOpen, setTextsOpen] = useState(false);
    const textsId = `${baseId}-textes`;
    const dirty = !sameListLayout(draft, saved);
    const textProblems = Object.fromEntries(
        LIST_LAYOUT_TEXT_FIELDS.map((field) => [field, layoutTextProblem(field, draft[field])]),
    ) as Record<ListLayoutText, string | null>;
    const blocked = LIST_LAYOUT_TEXT_FIELDS.some((field) => textProblems[field]);
    // Ouverts par le bouton de l'en-tête de l'éditeur, loin d'ici : le focus les
    // rejoint, pour qu'au clavier ou au lecteur d'écran on y arrive aussitôt.
    // Ouverts par la barre du volet, il y reste : on peut la rouvrir ou la
    // refermer sans chercher où l'on est. Lu à l'ouverture seulement.
    const sectionRef = useRef<HTMLElement>(null);
    const focusAtMount = useRef(focusOnOpen);
    useEffect(() => {
        if (focusAtMount.current) sectionRef.current?.focus({ preventScroll: true });
    }, []);

    const changeText = (field: ListLayoutText, text: string) => {
        setError(null);
        onDraftChange({ ...draft, [field]: text });
    };

    const change = (field: keyof ListLayoutSettings, raw: string) => {
        const value = field === 'genreSeparator' || field === 'descriptionAlign' ? raw : Number(raw);
        // Chaque réglage est libre : l'espace avant un genre peut descendre sous celui
        // entre deux livres (CoupDeCoeurPDF, lastGap). Il en était empêché jusqu'en
        // décembre 2026, et ses petites valeurs restaient grisées sans qu'on sache pourquoi.
        const next = { ...draft, [field]: value } as ListLayout;
        setError(null);
        onDraftChange(next);
    };

    const save = async () => {
        setIsSaving(true);
        setError(null);
        try {
            const res = await fetch(LIST_LAYOUT_URL, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(draft),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) throw new Error(data?.error || "La mise en page n'a pas pu être enregistrée.");
            onSaved(toListLayout(data), layoutSaverOf(data));
            toast({ title: 'Mise en page enregistrée' });
        } catch (err) {
            setError(err instanceof Error ? err.message : "La mise en page n'a pas pu être enregistrée.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <section ref={sectionRef} tabIndex={-1} id={id} aria-labelledby={labelledBy} className="space-y-3 border-b border-border px-4 pb-3 focus-visible:outline-none">
            {/* Le titre est la barre du volet, juste au-dessus (PdfPreviewPane), avec
                qui a enregistré en dernier. Pas de phrase d'explication en tête : elle
                prenait deux lignes aux pages qu'on règle, et le mode d'emploi la dit. */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 2xl:grid-cols-3">
                {FIELDS.map(({ field, label }) => {
                    const fieldId = `${baseId}-${field}`;
                    return (
                        <div key={field} className="min-w-0 space-y-1.5">
                            <label htmlFor={fieldId} className="block text-sm font-medium text-foreground">
                                {label}
                            </label>
                            <Select value={String(draft[field])} onValueChange={(value) => change(field, value)} disabled={isSaving}>
                                <SelectTrigger id={fieldId} className="bg-field border-border text-foreground">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-card border-border">
                                    {LIST_LAYOUT_OPTIONS[field].map((option) => (
                                        <SelectItem
                                            key={String(option.value)}
                                            value={String(option.value)}
                                            className="text-foreground"
                                        >
                                            {layoutOptionLabel(field, option as never)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    );
                })}
            </div>

            {/* Sous les menus, écrite comme les cases du contact : cochée, l'origine.
                Pas de phrase d'aide : l'aperçu montre aussitôt ce qu'elle change. */}
            <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-sm text-foreground">
                <Checkbox
                    checked={draft.splitLongDescriptions}
                    onCheckedChange={(checked) => {
                        setError(null);
                        onDraftChange({ ...draft, splitLongDescriptions: checked === true });
                    }}
                    disabled={isSaving}
                    className="border-border"
                />
                Couper les présentations longues entre deux pages
            </label>

            {textsOpen && (
                <div id={textsId} className="grid gap-x-4 gap-y-3 2xl:grid-cols-2">
                    {LIST_LAYOUT_TEXT_FIELDS.map((field) => {
                        const fieldId = `${baseId}-${field}`;
                        const problem = textProblems[field];
                        return (
                            <div key={field} className="min-w-0 space-y-1.5">
                                <label htmlFor={fieldId} className="block text-sm font-medium text-foreground">
                                    {TEXT_LABELS[field]}
                                </label>
                                <Textarea
                                    id={fieldId}
                                    value={draft[field]}
                                    onChange={(event) => changeText(field, event.target.value)}
                                    maxLength={LIST_LAYOUT_TEXT_MAX[field]}
                                    rows={3}
                                    disabled={isSaving}
                                    aria-invalid={problem ? true : undefined}
                                    aria-describedby={problem ? `${fieldId}-probleme` : undefined}
                                    className="bg-field border-border text-foreground"
                                />
                                {problem && (
                                    <p id={`${fieldId}-probleme`} className="text-sm text-destructive">
                                        {problem}
                                    </p>
                                )}
                                {field === 'contactText' && (
                                    // Côte à côte sous le champ, sur une seule ligne : chaque ligne prise ici
                                    // l'est sur les pages qu'on règle. Chaque case garde sa marge de clic.
                                    <fieldset className="flex flex-wrap gap-x-6 gap-y-1 pt-1">
                                        <legend className="sr-only">Où imprimer ce texte</legend>
                                        {PLACEMENTS.map(({ field: placement, label }) => (
                                            <label key={placement} className="flex cursor-pointer items-center gap-2.5 py-1 text-sm text-foreground">
                                                <Checkbox
                                                    checked={draft[placement]}
                                                    onCheckedChange={(checked) => {
                                                        setError(null);
                                                        onDraftChange({ ...draft, [placement]: checked === true });
                                                    }}
                                                    disabled={isSaving}
                                                    className="border-border"
                                                />
                                                {label}
                                            </label>
                                        ))}
                                    </fieldset>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {error && (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            {/* Au moment de changer la mise en page de toutes les listes, celles
                déjà présentées : leurs versions finalisées n'en bougent pas. Dit
                seulement quand il y a un changement à enregistrer, et des versions. */}
            {dirty && finalizedVersions && (
                <p className="text-right text-sm text-muted-foreground">
                    Les versions finalisées gardent leur mise en page d&apos;origine.
                </p>
            )}

            {/* Le dépli des textes ouvre la rangée des boutons, à gauche, où il y avait
                de la place : sur sa ligne à lui, il prenait une ligne aux pages qu'on
                règle. Nommé court pour tenir à côté des boutons (« et de fin de liste »
                le faisait passer à la ligne) : les deux textes sont dans l'encadré, et
                l'aide sous le second dit qu'il finit aussi la liste. Les textes dépliés s'ouvrent au-dessus, avant les boutons qui les
                enregistrent. */}
            <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                    type="button"
                    aria-expanded={textsOpen}
                    aria-controls={textsId}
                    onClick={() => setTextsOpen((open) => !open)}
                    className="-ml-1.5 mr-auto flex items-center gap-2 rounded-md px-1.5 py-1 text-sm font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${textsOpen ? 'rotate-90' : ''}`} />
                    Textes de l&apos;encadré
                </button>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isSaving || sameListLayout(draft, DEFAULT_LIST_LAYOUT)}
                    onClick={() => {
                        setError(null);
                        onDraftChange(DEFAULT_LIST_LAYOUT);
                    }}
                >
                    Valeurs d&apos;origine
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSaving || !dirty}
                    onClick={() => {
                        setError(null);
                        onDraftChange(saved);
                    }}
                >
                    Annuler les changements
                </Button>
                <Button type="button" variant="save" size="sm" disabled={isSaving || !dirty || blocked} onClick={() => void save()}>
                    {isSaving && <Loader2 className="animate-spin" />}
                    Enregistrer la mise en page
                </Button>
            </div>
        </section>
    );
}
