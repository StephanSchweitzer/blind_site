import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth/guards';
import { revalidatePublic } from '@/lib/revalidate-public';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { parseListLayout, sameListLayout, storedLayoutText, toListLayout, type ListLayout } from '@/lib/books/listLayout';
import { getUserNameOnly } from '@/lib/users/displayName';

/**
 * La mise en page, et qui l'a enregistrée en dernier, quand : elle vaut pour
 * toutes les listes, celles d'hier comprises, et n'importe quel permanent peut
 * la changer — le volet le dit sous les réglages, pour que personne ne la
 * découvre changée sans savoir par qui. Pas de nom pour une mise en page
 * enregistrée avant décembre 2026 (pas d'updatedById), ni pour un compte supprimé.
 */
async function withSaver(
    row: { updatedById: number | null; updatedAt: Date } | null,
    layout: ListLayout,
): Promise<ListLayout & { savedBy: string | null; savedAt: string | null; finalizedVersions: boolean }> {
    // Des listes ont des versions finalisées : le volet rappelle, avant
    // d'enregistrer, qu'elles gardent leur mise en page d'origine.
    const finalizedVersions = (await prisma.bookListVersion.findFirst({ where: { deletedAt: null }, select: { id: true } })) !== null;
    if (!row) return { ...layout, savedBy: null, savedAt: null, finalizedVersions };
    const saver = row.updatedById
        ? await prisma.user.findUnique({ where: { id: row.updatedById }, select: { firstName: true, lastName: true, email: true } })
        : null;
    return {
        ...layout,
        savedBy: saver ? getUserNameOnly(saver) || saver.email || null : null,
        savedAt: row.updatedAt.toISOString(),
        finalizedVersions,
    };
}

/**
 * La mise en page commune des listes de livres (lib/books/listLayout.ts).
 * Lue par l'aperçu et l'impression du back-office ; la page publique la lit par
 * son cache (app/(public)/listes-de-livres/data.ts).
 */
export const GET = withAdmin(async () => {
    try {
        const row = await prisma.bookListLayout.findUnique({ where: { id: 1 } });
        return NextResponse.json(await withSaver(row, toListLayout(row)));
    } catch (error) {
        console.error('Lecture de la mise en page des listes impossible :', error);
        return NextResponse.json({ error: "La mise en page n'a pas pu être chargée." }, { status: 500 });
    }
});

export const PUT = withAdmin(async (req, { me }) => {
    try {
        const layout = parseListLayout(await req.json().catch(() => null));
        if (!layout) {
            return NextResponse.json({ error: 'Réglage de mise en page inconnu.' }, { status: 400 });
        }

        const current = await prisma.bookListLayout.findUnique({ where: { id: 1 } });
        if (sameListLayout(toListLayout(current), layout)) return NextResponse.json(await withSaver(current, layout));

        // Les textes restés ceux d'origine s'enregistrent null : s'ils changent un
        // jour dans le code, la liste suit.
        const data = {
            ...layout,
            noticeText: storedLayoutText('noticeText', layout.noticeText),
            contactText: storedLayoutText('contactText', layout.contactText),
            updatedById: me.id,
        };
        const row = await prisma.bookListLayout.upsert({
            where: { id: 1 },
            update: data,
            create: { id: 1, ...data },
        });

        // Le PDF du site se fabrique dans le navigateur à partir de la page
        // publique : elle doit porter la nouvelle mise en page. Seulement sur un
        // vrai changement — chaque invalidation se paie en écritures ISR.
        revalidatePublic(CACHE_TAGS.coupsDeCoeur, '/listes-de-livres');

        return NextResponse.json(await withSaver(row, toListLayout(row)));
    } catch (error) {
        console.error('Enregistrement de la mise en page des listes impossible :', error);
        return NextResponse.json({ error: "La mise en page n'a pas pu être enregistrée." }, { status: 500 });
    }
});
