'use client';

import { useCallback, useId, useState, useSyncExternalStore } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnnouncementBoard } from '@/admin/AnnouncementBoard';
import { AideLink } from '@/components/ui/admin/AideLink';
import { sectionAccent } from '@/components/admin/section-icons';
import { cn } from '@/lib/utils';
import { mentionPhrase, newMentionsOf, type AnnouncementItem } from '@/lib/annonces/types';

const ACCENT = sectionAccent('Annonces');

/**
 * Les annonces dont un nouveau commentaire vous cite — des annonces, pas des
 * commentaires, pour que « Annonces · 3, dont 1 qui vous mentionne » compte la
 * même chose des deux côtés de la virgule. « Vu » sur l'annonce l'éteint.
 */
const mentionedIn = (items: AnnouncementItem[]): number => items.filter((item) => newMentionsOf(item) > 0).length;

// La clé d'avant le renommage : qui avait masqué les post-its retrouve les annonces masquées.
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
 * La section « Annonces » du tableau de bord, que chacun peut masquer : une
 * flèche à côté du titre, comme celle du bandeau « À traiter ».
 *
 * Affichée par défaut — elle l'était avant le bouton, et une annonce est faite
 * pour être vue. Masquée, le titre garde le nombre d'annonces que vous n'avez
 * pas encore vues (« Annonces · 3 ») : un titre seul se lirait pareil chaque
 * jour et ne donnerait aucune raison de rouvrir. Si un nouveau commentaire vous
 * cite, il le dit aussi (« Annonces · 3, dont 1 qui vous mentionne ») : c'est
 * le seul endroit du tableau de bord où une mention peut rester cachée. Pas de
 * toast à l'arrivée sur la page — l'annonce est déjà là, dépliée. Masquer la
 * section ne marque rien comme vu : seul le bouton « Vu » le fait.
 *
 * Le bouton est DANS le h2 (le motif « disclosure » des titres) : la section
 * reste dans le plan des titres, ce qu'un <summary> aurait aplati. Le tableau
 * est masqué par `hidden`, pas démonté : une annonce en cours d'écriture
 * survit au repli, et le nombre affiché suit celui que le tableau recharge.
 */
export function DashboardAnnouncements({ initialItems, initialTotal }: { initialItems: AnnouncementItem[]; initialTotal: number }) {
    const boardId = useId();
    const shown = useSyncExternalStore(subscribe, readShown, () => true);
    const [total, setTotal] = useState(initialTotal);
    const [mentioned, setMentioned] = useState(() => mentionedIn(initialItems));
    const onItemsChange = useCallback((items: AnnouncementItem[], count: number) => {
        setTotal(count);
        setMentioned(mentionedIn(items));
    }, []);

    return (
        <section className="mb-10" aria-labelledby="dashboard-annonces">
            <div className={cn('flex flex-wrap items-center justify-between gap-2 px-1', shown && 'mb-4')}>
                <h2 id="dashboard-annonces" className="text-lg font-semibold text-foreground">
                    <button
                        type="button"
                        aria-expanded={shown}
                        aria-controls={boardId}
                        onClick={() => writeShown(!shown)}
                        className="-mx-2 inline-flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Annonces
                        {!shown && total > 0 && (
                            <span className="font-normal text-muted-foreground">
                                · <span className="tabular-nums">{countFormat.format(total)}</span>
                                {mentioned > 0 && (
                                    <span className={cn('font-semibold', ACCENT.text)}>{mentionPhrase(mentioned, total)}</span>
                                )}
                            </span>
                        )}
                        <ChevronDown
                            className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform', shown && 'rotate-180')}
                            aria-hidden="true"
                        />
                    </button>
                </h2>
                <AideLink section="page-principale" anchor="annonces" />
            </div>
            <div id={boardId} hidden={!shown}>
                <AnnouncementBoard initialItems={initialItems} initialTotal={initialTotal} mode="dashboard" onItemsChange={onItemsChange} />
            </div>
        </section>
    );
}
