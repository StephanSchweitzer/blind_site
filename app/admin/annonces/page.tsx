// app/admin/annonces/page.tsx
import { redirect } from 'next/navigation';
import { Megaphone } from 'lucide-react';
import { IntentLink } from '@/components/admin/IntentLink';
import { AdminCard } from '@/components/ui/admin';
import { AideLink } from '@/components/ui/admin/AideLink';
import { AnnouncementBoard } from '@/admin/AnnouncementBoard';
import { getCurrentUser } from '@/lib/auth/guards';
import { listCurrentAnnouncements, listPastAnnouncements } from '@/lib/annonces/annonces';
import { ANNOUNCEMENT_STATE_LABELS, type AnnouncementState } from '@/lib/annonces/types';
import { parsePageParam } from '@/lib/pagination';
import { cn } from '@/lib/utils';

export const metadata = { title: 'Annonces' };

export const dynamic = 'force-dynamic';

interface PageProps {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

/** Les passées se lisent par 24 : trois colonnes pleines, comme le tableau de bord. */
const PAST_PAGE_SIZE = 24;

const STATES: AnnouncementState[] = ['en-cours', 'vues', 'passees'];

/**
 * Toutes les annonces, en trois onglets : « En cours » (celles que vous n'avez
 * pas encore vues, comme sur le tableau de bord), « Vues » (vues par vous,
 * encore affichées pour les autres — « Remettre en cours » les ramène) et
 * « Passées » (retirées ou arrivées au bout de leur dernier jour, les mêmes
 * pour tous), page par page.
 */
export default async function AnnoncesPage({ searchParams }: PageProps) {
    const me = await getCurrentUser();
    if (!me) redirect('/auth/signin');
    const params = await searchParams;
    const etat: AnnouncementState = STATES.includes(params.etat as AnnouncementState) ? (params.etat as AnnouncementState) : 'en-cours';
    const page = parsePageParam(typeof params.page === 'string' ? params.page : null);

    const list = etat === 'passees'
        ? await listPastAnnouncements(me, page, PAST_PAGE_SIZE)
        : await listCurrentAnnouncements(me, etat);
    const totalPages = Math.max(1, Math.ceil(list.total / PAST_PAGE_SIZE));
    if (etat === 'passees' && page > totalPages) redirect(`/admin/annonces?etat=passees&page=${totalPages}`);

    const hrefOf = (state: AnnouncementState) => (state === 'en-cours' ? '/admin/annonces' : `/admin/annonces?etat=${state}`);

    return (
        <AdminCard className="p-6 md:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="flex items-center gap-3 text-2xl font-semibold text-foreground">
                    <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-md bg-pink-100 dark:bg-pink-900/40">
                        <Megaphone className="h-5 w-5 text-pink-800 dark:text-pink-300" />
                    </span>
                    Annonces
                </h1>
                <AideLink section="page-principale" anchor="annonces" />
            </div>

            <nav aria-label="Annonces en cours, vues ou passées" className="flex gap-1 border-b border-border">
                {STATES.map((state) => (
                    <IntentLink
                        key={state}
                        href={hrefOf(state)}
                        aria-current={etat === state ? 'page' : undefined}
                        className={cn(
                            '-mb-px border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            etat === state
                                ? 'border-pink-600 text-foreground dark:border-pink-500'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {ANNOUNCEMENT_STATE_LABELS[state]}
                    </IntentLink>
                ))}
            </nav>

            <AnnouncementBoard
                key={`${etat}-${page}`}
                initialItems={list.items}
                initialTotal={list.total}
                mode={etat}
                page={page}
                limit={PAST_PAGE_SIZE}
                headingLevel="h2"
            />

            {etat === 'passees' && totalPages > 1 && (
                <nav aria-label="Pages des annonces passées" className="flex flex-wrap items-center justify-center gap-4 text-sm">
                    {page > 1 ? (
                        <IntentLink href={`/admin/annonces?etat=passees&page=${page - 1}`} className="underline underline-offset-2">
                            Page précédente
                        </IntentLink>
                    ) : <span aria-hidden="true" />}
                    <span className="text-muted-foreground">Page {page} sur {totalPages}</span>
                    {page < totalPages ? (
                        <IntentLink href={`/admin/annonces?etat=passees&page=${page + 1}`} className="underline underline-offset-2">
                            Page suivante
                        </IntentLink>
                    ) : <span aria-hidden="true" />}
                </nav>
            )}
        </AdminCard>
    );
}
