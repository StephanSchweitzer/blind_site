// app/api/annonces/mentionnables/route.ts
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/auth/guards';
import { listMentionCandidates } from '@/lib/annonces/annonces';

/**
 * GET /api/annonces/mentionnables
 *   La liste « @ » des commentaires d'annonce : les permanents, vous excepté,
 *   avec leur numéro et le libellé qu'insère un clic (lib/annonces/annonces.ts,
 *   listMentionCandidates). Lue une fois, au premier « @ » tapé : quelques
 *   dizaines de lignes, filtrées ensuite dans le navigateur.
 */
export const GET = withAdmin(async (_req, { me }) => {
    return NextResponse.json(await listMentionCandidates(me));
});
