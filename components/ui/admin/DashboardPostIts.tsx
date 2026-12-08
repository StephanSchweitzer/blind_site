'use client';

import { useId, useState, useSyncExternalStore } from 'react';
import { ChevronDown } from 'lucide-react';
import { PostItBoard } from '@/admin/PostItBoard';
import { AideLink } from '@/components/ui/admin/AideLink';
import { cn } from '@/lib/utils';
import type { PostItItem } from '@/lib/post-its/types';

const SHOWN_KEY = 'eca.dashboard.postIts.shown';
const countFormat = new Intl.NumberFormat('fr-FR');

/*
 * Masqué ou affiché, retenu par navigateur comme le bandeau « À traiter »
 * (DashboardTodoBand) — une commodité dont rien ne dépend. Lu par
 * useSyncExternalStore plutôt qu'un setState dans un effet
 * (react-hooks/set-state-in-effect) ; le serveur rend toujours « affiché ».
 * Un stockage bloqué retombe sur une valeur en mémoire : le bouton marche
 * encore, il ne s'en souvient simplement pas d'une visite à l'autre.
 */
const listeners = new Set<() => void>();
let inMemory: boolean | null = null;

function subscribe(onChange: () => void) {
    listeners.add(onChange);
    window.addEventListener('storage', onChange);
    return () => {
        listeners.delete(onChange);
        window.removeEventListener('storage', onChange);
    };
}

function readShown(): boolean {
    try {
        const stored = window.localStorage.getItem(SHOWN_KEY);
        if (stored !== null) return stored !== '0';
    } catch {
        /* stockage indisponible : la valeur en mémoire */
    }
    return inMemory ?? true;
}

function writeShown(shown: boolean) {
    inMemory = shown;
    try {
        window.localStorage.setItem(SHOWN_KEY, shown ? '1' : '0');
    } catch {
        /* stockage indisponible : rien à retenir */
    }
    listeners.forEach((listener) => listener());
}

/**
 * La section « Post-its » du tableau de bord, que chacun peut masquer : une
 * flèche à côté du titre, comme celle du bandeau « À traiter ».
 *
 * Affichée par défaut — elle l'était avant le bouton, et un post-it est fait
 * pour être vu. Masquée, le titre garde le nombre de post-its ouverts
 * (« Post-its · 3 ») : un titre seul se lirait pareil chaque jour et ne
 * donnerait aucune raison de rouvrir.
 *
 * Le bouton est DANS le h2 (le motif « disclosure » des titres) : la section
 * reste dans le plan des titres, ce qu'un <summary> aurait aplati. Le tableau
 * est masqué par `hidden`, pas démonté : un post-it en cours d'écriture
 * survit au repli, et le nombre affiché suit celui que le tableau recharge.
 */
export function DashboardPostIts({ initialItems, initialTotal }: { initialItems: PostItItem[]; initialTotal: number }) {
    const boardId = useId();
    const shown = useSyncExternalStore(subscribe, readShown, () => true);
    const [total, setTotal] = useState(initialTotal);

    return (
        <section className="mb-10" aria-labelledby="dashboard-post-its">
            <div className={cn('flex flex-wrap items-center justify-between gap-2 px-1', shown && 'mb-4')}>
                <h2 id="dashboard-post-its" className="text-lg font-semibold text-foreground">
                    <button
                        type="button"
                        aria-expanded={shown}
                        aria-controls={boardId}
                        onClick={() => writeShown(!shown)}
                        className="-mx-2 inline-flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Post-its
                        {!shown && total > 0 && (
                            <span className="font-normal text-muted-foreground">
                                · <span className="tabular-nums">{countFormat.format(total)}</span>
                            </span>
                        )}
                        <ChevronDown
                            className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform', shown && 'rotate-180')}
                            aria-hidden="true"
                        />
                    </button>
                </h2>
                <AideLink section="page-principale" anchor="post-its" />
            </div>
            <div id={boardId} hidden={!shown}>
                <PostItBoard initialItems={initialItems} initialTotal={initialTotal} mode="dashboard" onTotalChange={setTotal} />
            </div>
        </section>
    );
}
