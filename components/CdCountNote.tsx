import React from 'react';
import { Disc3 } from 'lucide-react';
import { multiCdCount, type PublicBook } from '@/lib/books/publicBook';

/**
 * « 2 CD » juste après la durée d'écoute, quand l'enregistrement ne tient pas sur un
 * seul disque : il coûte alors un CD de plus (lib/pricing.ts). Rien pour un seul
 * CD, ni quand l'audio n'a pas encore été pesé.
 */
export const CdCountNote: React.FC<{ book: PublicBook; className?: string }> = ({ book, className = 'ml-1' }) => {
    const cds = multiCdCount(book);
    if (!cds) return null;
    return (
        <span className={`${className} inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-200`}>
            <Disc3 aria-hidden="true" className="h-3.5 w-3.5" />
            <span><span className="sr-only">, enregistrement sur </span>{cds}{'\u00a0'}CD</span>
        </span>
    );
};
