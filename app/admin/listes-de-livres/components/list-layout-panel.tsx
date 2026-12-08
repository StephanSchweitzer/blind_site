'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import {
    DEFAULT_LIST_LAYOUT,
    LIST_LAYOUT_OPTIONS,
    LIST_LAYOUT_URL,
    layoutOptionLabel,
    sameListLayout,
    toListLayout,
    type ListLayout,
} from '@/lib/books/listLayout';

/** Les réglages, dans l'ordre où on lit une page : le texte, puis les blancs de haut en bas. */
const FIELDS: { field: keyof ListLayout; label: string }[] = [
    { field: 'bodySize', label: 'Taille du texte' },
    { field: 'lineSpacing', label: 'Interligne' },
    { field: 'spaceBetweenBooks', label: 'Espace entre deux livres' },
    { field: 'spaceBeforeGenre', label: 'Espace avant un genre' },
    { field: 'spaceAfterGenre', label: 'Espace sous un genre' },
    { field: 'genreSeparator', label: 'Entre deux genres' },
];

interface ListLayoutPanelProps {
    id: string;
    /** La mise en page enregistrée, commune à toutes les listes. */
    saved: ListLayout;
    /** Celle que montre l'aperçu, enregistrée ou non. */
    draft: ListLayout;
    onDraftChange: (layout: ListLayout) => void;
    onSaved: (layout: ListLayout) => void;
}

/**
 * « Mise en page » : le volet de l'aperçu PDF règle la présentation commune à
 * toutes les listes imprimées (lib/books/listLayout.ts). L'aperçu suit chaque
 * choix aussitôt, comme dans un traitement de texte ; rien ne change pour les
 * autres ni sur le site avant « Enregistrer la mise en page ».
 */
export function ListLayoutPanel({ id, saved, draft, onDraftChange, onSaved }: ListLayoutPanelProps) {
    const baseId = useId();
    const headingId = `${baseId}-titre`;
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const dirty = !sameListLayout(draft, saved);
    // Ouverts par le bouton de l'en-tête de l'éditeur, loin d'ici : le focus les
    // rejoint, pour qu'au clavier ou au lecteur d'écran on y arrive aussitôt.
    const sectionRef = useRef<HTMLElement>(null);
    useEffect(() => {
        sectionRef.current?.focus({ preventScroll: true });
    }, []);

    const change = (field: keyof ListLayout, raw: string) => {
        const value = field === 'genreSeparator' ? raw : Number(raw);
        const next = { ...draft, [field]: value } as ListLayout;
        // L'espace avant un genre compte celui qui suit la notice d'avant : jamais moins.
        if (next.spaceBeforeGenre < next.spaceBetweenBooks) next.spaceBeforeGenre = next.spaceBetweenBooks;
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
            onSaved(toListLayout(data));
            toast({ title: 'Mise en page enregistrée' });
        } catch (err) {
            setError(err instanceof Error ? err.message : "La mise en page n'a pas pu être enregistrée.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <section ref={sectionRef} tabIndex={-1} id={id} aria-labelledby={headingId} className="space-y-3 border-b border-border px-4 py-3 focus-visible:outline-none">
            <div>
                <h3 id={headingId} className="text-sm font-semibold text-foreground">
                    Mise en page de toutes les listes
                </h3>
                <p className="text-sm text-muted-foreground">
                    L&apos;aperçu suit vos choix. Une fois enregistrée, elle vaut pour l&apos;impression et le site.
                </p>
            </div>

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
                                            disabled={field === 'spaceBeforeGenre' && (option.value as number) < draft.spaceBetweenBooks}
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

            {error && (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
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
                <Button type="button" variant="save" size="sm" disabled={isSaving || !dirty} onClick={() => void save()}>
                    {isSaving && <Loader2 className="animate-spin" />}
                    Enregistrer la mise en page
                </Button>
            </div>
        </section>
    );
}
