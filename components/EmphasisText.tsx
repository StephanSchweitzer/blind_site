import { Fragment } from 'react';
import type { EmphasisSegment } from '@/lib/books/emphasis';

/**
 * Une présentation de livre avec son gras et son italique (lib/books/emphasis.ts),
 * en <strong> / <em> : la mise en relief se voit, et un lecteur d'écran peut la
 * signaler. Construit en éléments, jamais en HTML injecté — le texte vient de la
 * saisie. Les retours à la ligne restent au parent (whitespace-pre-wrap).
 */
export function EmphasisText({ segments }: { segments: EmphasisSegment[] }) {
    return (
        <>
            {segments.map((segment, i) =>
                segment.bold ? (
                    <strong key={i}>{segment.text}</strong>
                ) : segment.italic ? (
                    <em key={i}>{segment.text}</em>
                ) : (
                    <Fragment key={i}>{segment.text}</Fragment>
                ),
            )}
        </>
    );
}
