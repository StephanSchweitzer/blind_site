'use client';

import { loadOnDemand } from '@/lib/load-on-demand';
import { printPdfBlob } from '@/lib/print-pdf';
import type { CoupDeCoeur } from '@/types/coups-de-coeur';
import { toListLayout, type ListLayout } from '@/lib/books/listLayout';
import { listVersionsUrl, type ListVersionSnapshot } from '@/lib/books/listVersions';

/**
 * Imprimer une liste de livres : la liste du jour (CoupDeCoeurPDFButton) comme
 * une version finalisée (ListVersionsDialog, et le choix de « Imprimer »)
 * passent par ici, pour sortir le même PDF de la même façon.
 */

/** Only used by the download fallback in printPdfBlob — see lib/print-pdf.ts. */
export const listPdfFileName = (title: string, versionNumber?: number) => {
    const slug = title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return `liste-de-livres-${slug || 'eca'}${versionNumber ? `-version-${versionNumber}` : ''}.pdf`;
};

export async function printListPdf(list: CoupDeCoeur, layout: ListLayout, fileName: string): Promise<void> {
    // The PDF library is heavy and only needed on print — load it on demand.
    const [{ pdf }, { CoupDeCoeurPDF }] = await loadOnDemand(() =>
        Promise.all([import('@react-pdf/renderer'), import('@/listes-de-livres/CoupDeCoeurPDF')]),
    );
    const blob = await pdf(<CoupDeCoeurPDF content={[list]} layout={layout} />).toBlob();
    // Straight to the print dialog — same reasoning as BillPDFButton /
    // MailingLabelButton: nothing is lost, « Enregistrer au format PDF »
    // is a destination inside the same dialog.
    await printPdfBlob(blob, fileName);
}

/** Une version finalisée, imprimée depuis sa copie : sa liste et sa mise en page d'alors. */
export async function printListVersion(listId: number, version: { id: number; number: number }): Promise<void> {
    const res = await fetch(`${listVersionsUrl(listId)}/${version.id}`);
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error || "Cette version n'a pas pu être chargée. Réessayez.");
    const snapshot = body as ListVersionSnapshot;
    // Par toListLayout : une version finalisée avant un réglage n'en a pas la
    // clé (listVersionSnapshot, snapshotLayout) et reprend sa valeur d'origine.
    await printListPdf(snapshot.list, toListLayout(snapshot.layout), listPdfFileName(snapshot.list.title, version.number));
}
