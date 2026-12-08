import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAdmin } from '@/lib/auth/guards';
import { revalidatePublic } from '@/lib/revalidate-public';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { parseListLayout, sameListLayout, toListLayout } from '@/lib/books/listLayout';

/**
 * La mise en page commune des listes de livres (lib/books/listLayout.ts).
 * Lue par l'aperçu et l'impression du back-office ; la page publique la lit par
 * son cache (app/(public)/listes-de-livres/data.ts).
 */
export const GET = withAdmin(async () => {
    try {
        const row = await prisma.bookListLayout.findUnique({ where: { id: 1 } });
        return NextResponse.json(toListLayout(row));
    } catch (error) {
        console.error('Lecture de la mise en page des listes impossible :', error);
        return NextResponse.json({ error: "La mise en page n'a pas pu être chargée." }, { status: 500 });
    }
});

export const PUT = withAdmin(async (req) => {
    try {
        const layout = parseListLayout(await req.json().catch(() => null));
        if (!layout) {
            return NextResponse.json({ error: 'Réglage de mise en page inconnu.' }, { status: 400 });
        }

        const before = toListLayout(await prisma.bookListLayout.findUnique({ where: { id: 1 } }));
        if (sameListLayout(before, layout)) return NextResponse.json(layout);

        const row = await prisma.bookListLayout.upsert({
            where: { id: 1 },
            update: layout,
            create: { id: 1, ...layout },
        });

        // Le PDF du site se fabrique dans le navigateur à partir de la page
        // publique : elle doit porter la nouvelle mise en page. Seulement sur un
        // vrai changement — chaque invalidation se paie en écritures ISR.
        revalidatePublic(CACHE_TAGS.coupsDeCoeur, '/listes-de-livres');

        return NextResponse.json(toListLayout(row));
    } catch (error) {
        console.error('Enregistrement de la mise en page des listes impossible :', error);
        return NextResponse.json({ error: "La mise en page n'a pas pu être enregistrée." }, { status: 500 });
    }
});
