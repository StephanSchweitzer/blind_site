'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { foldForLabelMatch } from '@/lib/search-normalize';
import { cn } from '@/lib/utils';
import type { MentionCandidate, MentionPerson } from '@/lib/annonces/types';

/**
 * Le champ d'un commentaire d'annonce, avec sa liste « @ » : taper « @ » ouvre
 * sous le champ la liste des permanents (« Prénom Nom · #42 »), que la suite
 * du mot filtre ; flèches, Entrée et Échap, ou la souris. Choisir quelqu'un
 * écrit « @Prénom » dans le texte et le range dans `mentions` — c'est cette
 * liste, envoyée avec le texte, qui fait « vous mentionne » chez lui
 * (lib/annonces/annonces.ts, syncCommentMentions). Un « @Marie » tapé sans
 * choisir reste du texte : personne n'est cité.
 *
 * La liste n'est pas un Popover : le focus doit rester dans le champ pendant
 * qu'on tape. Le champ garde son rôle ; il pointe la ligne active par
 * `aria-activedescendant`, et une région `status` dit combien de lignes la
 * liste propose — comme la recherche du site public (SearchBar). Son aspect
 * reprend celui des listes de EntitySearchCombobox (lignes, survol, #id à
 * droite comme UserSearchCombobox).
 */

/** Lue une fois par page, au premier « @ » : quelques dizaines de permanents. */
let candidatesPromise: Promise<MentionCandidate[]> | null = null;

function loadCandidates(): Promise<MentionCandidate[]> {
    candidatesPromise ??= fetch('/api/annonces/mentionnables', { cache: 'no-store' })
        .then((res) => (res.ok ? (res.json() as Promise<MentionCandidate[]>) : []))
        .catch(() => [])
        .then((list) => {
            // Un échec ne reste pas en cache : le « @ » suivant réessaie.
            if (list.length === 0) candidatesPromise = null;
            return list;
        });
    return candidatesPromise;
}

/** Un « @ » en début de texte ou après un non-mot, suivi d'au plus deux mots, sans retour à la ligne. */
const TOKEN = /(?:^|[^\p{L}\p{N}])@([\p{L}\p{N}'’-]*(?: [\p{L}\p{N}'’-]*)?)$/u;

function tokenAt(text: string, caret: number): { start: number; query: string } | null {
    const before = text.slice(0, caret);
    const match = TOKEN.exec(before);
    if (!match) return null;
    return { start: caret - match[1].length - 1, query: match[1] };
}

/**
 * Chaque mot tapé doit commencer un mot du nom : « ma du » trouve Marie Dupont.
 * Un nombre cherche le numéro, comme les autres listes de personnes
 * (UserSearchCombobox) : « @5 » trouve #5, #51… Le texte inséré reste le
 * prénom — le numéro sert à trouver, pas à écrire.
 */
function matches(candidate: MentionCandidate, query: string): boolean {
    if (/^\d+$/.test(query)) return String(candidate.id).startsWith(query);
    const words = foldForLabelMatch(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return true;
    const nameWords = foldForLabelMatch(candidate.name).split(/[\s'’-]+/);
    return words.every((word) => nameWords.some((nameWord) => nameWord.startsWith(word)));
}

type Props = Omit<React.ComponentProps<typeof Textarea>, 'value' | 'onChange'> & {
    value: string;
    onValueChange: (value: string) => void;
    mentions: MentionPerson[];
    onMentionsChange: (mentions: MentionPerson[]) => void;
};

export function MentionTextarea({ value, onValueChange, mentions, onMentionsChange, onKeyDown, onBlur, ...props }: Props) {
    const listId = useId();
    const fieldRef = useRef<HTMLTextAreaElement>(null);
    const [candidates, setCandidates] = useState<MentionCandidate[] | null>(null);
    const [token, setToken] = useState<{ start: number; query: string } | null>(null);
    const [activeIndex, setActiveIndex] = useState(0);
    // Le « @ » dont on a fermé la liste (Échap) : elle ne se rouvre pas tant qu'on tape ce mot.
    const [dismissedAt, setDismissedAt] = useState<number | null>(null);

    const options = useMemo(
        () => {
            if (!token || !candidates) return [];
            const found = candidates.filter((candidate) => matches(candidate, token.query));
            // Un numéro se lit dans l'ordre des numéros : « @1 » met #1 en tête, pas #111.
            return /^\d+$/.test(token.query) ? found.sort((a, b) => a.id - b.id) : found;
        },
        [token, candidates],
    );
    const open = token !== null && token.start !== dismissedAt && options.length > 0;
    const active = Math.min(activeIndex, options.length - 1);
    const optionId = (index: number) => `${listId}-${index}`;
    const listRef = useRef<HTMLUListElement>(null);

    // La ligne active reste visible quand les flèches la font sortir de la liste
    // (max-h-60), comme dans EntitySearchCombobox.
    useEffect(() => {
        if (!open) return;
        listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [open, active]);

    /** Relit le mot sous le curseur après chaque frappe ou déplacement. */
    const track = (text: string, caret: number | null) => {
        const next = caret === null ? null : tokenAt(text, caret);
        setToken(next);
        setActiveIndex(0);
        if (!next) setDismissedAt(null);
        if (next && candidates === null) void loadCandidates().then(setCandidates);
    };

    const pick = (candidate: MentionCandidate) => {
        if (!token) return;
        const caret = token.start + 1 + token.query.length;
        const inserted = `@${candidate.label} `;
        const text = value.slice(0, token.start) + inserted + value.slice(caret);
        onValueChange(text);
        if (!mentions.some((mention) => mention.id === candidate.id)) {
            onMentionsChange([...mentions, { id: candidate.id, firstName: candidate.firstName, lastName: candidate.lastName }]);
        }
        setToken(null);
        setDismissedAt(null);
        const at = token.start + inserted.length;
        // Après le rendu qui pose le nouveau texte (et remettrait le curseur au
        // bout) — et seulement si rien n'a été tapé entre-temps : sinon le curseur
        // reculerait derrière ce qui vient d'être écrit.
        setTimeout(() => {
            const field = fieldRef.current;
            if (field && field.value === text) field.setSelectionRange(at, at);
        }, 0);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (open) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setActiveIndex((active + step + options.length) % options.length);
                return;
            }
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                pick(options[active]);
                return;
            }
            if (event.key === 'Escape') {
                // Ferme la liste, pas la fenêtre qui contiendrait le champ.
                event.preventDefault();
                event.stopPropagation();
                setDismissedAt(token!.start);
                return;
            }
        }
        onKeyDown?.(event);
    };

    const status = open
        ? `${options.length} permanent${options.length > 1 ? 's' : ''} — flèches pour choisir, Entrée pour citer, Échap pour fermer`
        : '';

    return (
        <div className="relative">
            <Textarea
                {...props}
                ref={fieldRef}
                value={value}
                onChange={(event) => {
                    onValueChange(event.target.value);
                    track(event.target.value, event.target.selectionStart);
                }}
                onSelect={(event) => {
                    const field = event.currentTarget;
                    if (field.selectionStart !== field.selectionEnd) setToken(null);
                    else if (token && field.selectionStart !== token.start + 1 + token.query.length) track(field.value, field.selectionStart);
                }}
                onKeyDown={handleKeyDown}
                onBlur={(event) => {
                    setToken(null);
                    setDismissedAt(null);
                    onBlur?.(event);
                }}
                aria-autocomplete="list"
                aria-controls={open ? listId : undefined}
                aria-activedescendant={open ? optionId(active) : undefined}
            />
            {open && (
                <ul
                    ref={listRef}
                    id={listId}
                    role="listbox"
                    aria-label="Permanents à citer"
                    className="absolute left-0 top-full z-50 mt-1 max-h-60 w-[min(400px,calc(100vw-2rem))] overflow-y-auto rounded-md border border-border bg-card py-1 shadow-md"
                >
                    {options.map((candidate, index) => (
                        <li
                            key={candidate.id}
                            id={optionId(index)}
                            data-index={index}
                            role="option"
                            aria-selected={index === active}
                            // mousedown : le champ ne perd pas le focus, le curseur reste où il était.
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => pick(candidate)}
                            onMouseEnter={() => setActiveIndex(index)}
                            className={cn(
                                'flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-foreground transition-colors',
                                index === active ? 'bg-muted' : 'hover:bg-muted',
                            )}
                        >
                            <span className="min-w-0 flex-1 font-medium">{candidate.name}</span>
                            <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">#{candidate.id}</span>
                        </li>
                    ))}
                </ul>
            )}
            <p role="status" aria-live="polite" className="sr-only">{status}</p>
        </div>
    );
}
