import CoupsDeCoeurClient from './CoupsDeCoeurClient';
import { getActiveListTitles, getCoupsDeCoeurPage, getListLayout, COUPS_DE_COEUR_PAGE_SIZE } from './data';
import { DEFAULT_LIST_LAYOUT } from '@/lib/books/listLayout';
import { publicPageMetadata } from '@/lib/seo';
import { getSiteContact } from '../contact/data';
import { degradeOnReadError } from '@/lib/isr-read-error';

export const metadata = publicPageMetadata({
    title: 'Listes de livres',
    description: 'Découvrez les listes de livres et recommandations de lecture sélectionnées par les ECA.',
    path: '/listes-de-livres',
});

// Statique, comme le catalogue et les dernières infos : sans `searchParams`,
// la page part du cache et les liens du menu la préchargent en entier — plus
// d'écran « Chargement… » en y arrivant. `?page=N` est lu dans le navigateur
// (CoupsDeCoeurClient). L'invalidation par le tag `coups-de-coeur` la
// régénère après chaque modification ; ce délai n'est qu'un filet.
export const revalidate = 86400;

export default async function CoupsDeCoeurPage() {
    const [{ items, total }, contact, listTitles, layout] = await Promise.all([
        getCoupsDeCoeurPage(1, COUPS_DE_COEUR_PAGE_SIZE),
        getSiteContact().catch((error) => {
            console.error('Coordonnées des listes de livres indisponibles :', error);
            if (!degradeOnReadError()) throw error;
            return null;
        }),
        getActiveListTitles().catch((error) => {
            console.error('Titres des listes de livres indisponibles :', error);
            if (!degradeOnReadError()) throw error;
            return [];
        }),
        getListLayout().catch((error) => {
            console.error('Mise en page des listes de livres indisponible :', error);
            if (!degradeOnReadError()) throw error;
            return DEFAULT_LIST_LAYOUT;
        }),
    ]);

    return (
        <CoupsDeCoeurClient
            initialContent={items}
            initialTotal={total}
            listTitles={listTitles.map(({ title }) => title)}
            contact={contact && { phones: contact.phones, email: contact.email }}
            layout={layout}
        />
    );
}
