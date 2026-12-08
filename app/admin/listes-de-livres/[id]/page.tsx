'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/loading-skeleton';
import ListeDeLivresForm, { ListeDeLivresPayload, ListeDeLivresValues } from '../components/liste-de-livres-form';
import { groupListByGenre, isAlphabeticalOrder } from '@/lib/books/listGenres';
import { ListBook } from '../components/list-book';

interface LoadedList {
    id: number;
    title: string;
    description: string | null;
    audioPath: string | null;
    active: boolean;
    featuredTitle: string | null;
    createdAt: string;
    books: { book: ListBook; note: string | null; position: number | null; featured: boolean }[];
}

export default function ModifierListeDeLivresPage() {
    const router = useRouter();
    const { id } = useParams();
    const listId = Number(id);

    const [loaded, setLoaded] = useState<{ values: ListeDeLivresValues; createdAt: string } | null>(null);

    useEffect(() => {
        if (!Number.isInteger(listId)) return;
        let active = true;

        fetch(`/api/listes-de-livres/${listId}`)
            .then(async (res) => {
                if (!res.ok) throw new Error('LOAD_FAILED');
                return res.json() as Promise<LoadedList>;
            })
            .then((data) => {
                if (!active) return;
                setLoaded({
                    createdAt: data.createdAt,
                    values: {
                        title: data.title,
                        description: data.description ?? '',
                        audioPath: data.audioPath || null,
                        active: data.active,
                        // Dans l'ordre de la liste publiée — choisi, ou alphabétique.
                        books: groupListByGenre(data.books).flatMap(([, entries]) => entries.map((entry) => entry.book)),
                        notes: Object.fromEntries(
                            data.books.filter((entry) => entry.note).map((entry) => [entry.book.id, entry.note as string])
                        ),
                        customOrder: !isAlphabeticalOrder(data.books),
                        featured: new Set(data.books.filter((entry) => entry.featured).map((entry) => entry.book.id)),
                        featuredTitle: data.featuredTitle ?? '',
                    },
                });
            })
            .catch((err) => {
                console.error('Erreur lors du chargement de la liste de livres:', err);
                if (active) router.push('/admin/listes-de-livres');
            });

        return () => {
            active = false;
        };
    }, [listId, router]);

    if (!loaded) {
        return <LoadingSkeleton message="Chargement de la liste de livres..." variant="admin" />;
    }

    const update = async (payload: ListeDeLivresPayload) => {
        const res = await fetch(`/api/listes-de-livres/${listId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('Échec de la mise à jour de la liste de livres.');
    };

    const remove = async () => {
        const res = await fetch(`/api/listes-de-livres/${listId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Échec de la suppression de la liste de livres.');
    };

    return (
        <ListeDeLivresForm
            listId={listId}
            createdAt={loaded.createdAt}
            initialValues={loaded.values}
            onSave={update}
            onDelete={remove}
        />
    );
}
