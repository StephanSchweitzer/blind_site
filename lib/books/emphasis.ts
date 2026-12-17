/**
 * Le gras et l'italique d'une présentation de livre (décembre 2026, demandé
 * par l'ECA) : `**mots**` en gras, `*mots*` en italique, tapés dans la fiche
 * du livre (boutons G et I, ou Ctrl+B / Ctrl+I). La présentation est celle du
 * catalogue, une seule par livre : le site (fiche, liste publique), le PDF de la
 * liste et le comparateur des doublons montrent la mise en forme ; l'annonce
 * parlée et tout extrait en texte brut lisent le texte sans les marques
 * (stripEmphasis).
 *
 * Pourquoi des marques dans le texte plutôt qu'un éditeur riche : la colonne
 * reste du texte (recherche, doublons, versions finalisées inchangés), et des
 * astérisques se lisent tels quels dans un champ de saisie.
 *
 * Des règles strictes, parce que le catalogue en contenait déjà (relevé du
 * 16 décembre 2026, 9 631 présentations) : 8 avec « * » — des séparateurs
 * (« *** », « * * * », des étoiles séparées d'espaces de largeur nulle), une
 * puce (« : * les questions »), un renvoi (« H* », « traumatisme* ») et une
 * seule mise en relief voulue (« Mon *tout* est… »). Pour qu'aucun ne change :
 * - la marque ouvrante colle au mot qui suit, la fermante au mot qui précède ;
 * - entre les deux, au moins une lettre ou un chiffre ;
 * - jamais par-dessus un retour à la ligne ;
 * - ni imbrication, ni gras-italique (le PDF n'a pas de police pour lui) ;
 * - tout le reste — une étoile seule, « *** » — s'imprime tel quel.
 * Le soulignement « _ » n'est pas une marque : 12 présentations l'emploient
 * comme tiret (« discriminations _ d'ordre ethnique _ »).
 *
 * Sans import serveur : la fiche du livre, le site et le PDF l'utilisent.
 */

export interface EmphasisSegment {
    text: string;
    bold?: true;
    italic?: true;
}

// Gras d'abord : « **mot** » n'est pas un italique entouré d'étoiles.
const MARKS = /\*\*(?=[^\s*])([^\n]+?)(?<=[^\s*])\*\*|(?<!\*)\*(?=[^\s*])([^\n*]+?)(?<=[^\s*])\*(?!\*)/gu;
const HAS_WORD = /[\p{L}\p{N}]/u;

/** Le texte en morceaux : du texte simple, du gras, de l'italique. Deux morceaux simples voisins n'en font qu'un. */
export function parseEmphasis(text: string): EmphasisSegment[] {
    const out: EmphasisSegment[] = [];
    const plain = (t: string) => {
        if (!t) return;
        const last = out[out.length - 1];
        if (last && !last.bold && !last.italic) last.text += t;
        else out.push({ text: t });
    };
    let at = 0;
    for (const match of text.matchAll(MARKS)) {
        const [whole, bold, italic] = match;
        const inner = bold ?? italic;
        if (!HAS_WORD.test(inner)) continue;
        plain(text.slice(at, match.index));
        out.push(bold !== undefined ? { text: bold, bold: true } : { text: italic, italic: true });
        at = match.index + whole.length;
    }
    plain(text.slice(at));
    return out;
}

/** Le texte sans ses marques, tel qu'on le lit à voix haute ou en extrait. */
export const stripEmphasis = (text: string) =>
    parseEmphasis(text)
        .map((segment) => segment.text)
        .join('');

/** Les `length` premiers caractères du texte sans marques, mise en forme gardée : un extrait ne finit jamais sur une marque seule. */
export function sliceEmphasis(segments: EmphasisSegment[], length: number): EmphasisSegment[] {
    const out: EmphasisSegment[] = [];
    let left = length;
    for (const segment of segments) {
        if (left <= 0) break;
        const text = segment.text.slice(0, left);
        out.push({ ...segment, text });
        left -= text.length;
    }
    return out;
}

export type EmphasisMark = 'bold' | 'italic';

const MARK: Record<EmphasisMark, string> = { bold: '**', italic: '*' };

/**
 * Ce que font les boutons G et I sur le champ de saisie : la sélection entourée
 * de la marque, ligne par ligne (une marque ne passe pas un retour à la ligne),
 * les espaces du bord laissées dehors (un double-clic prend parfois l'espace qui
 * suit le mot, et « ** mot ** » ne serait pas du gras). Déjà entourée, la
 * sélection perd sa marque. Sans sélection, la paire de marques, le curseur au
 * milieu. Rend le texte et la sélection à poser ensuite.
 */
export function toggleEmphasis(
    value: string,
    start: number,
    end: number,
    kind: EmphasisMark,
): { value: string; start: number; end: number } {
    const mark = MARK[kind];
    if (start === end) {
        return { value: value.slice(0, start) + mark + mark + value.slice(end), start: start + mark.length, end: start + mark.length };
    }
    // Retirer : la sélection est déjà entre deux marques, dedans ou juste autour.
    const selected = value.slice(start, end);
    const wrapped = (s: string) => s.length > 2 * mark.length && s.startsWith(mark) && s.endsWith(mark) && (kind === 'bold' || !s.startsWith('**'));
    if (wrapped(selected)) {
        const inner = selected.slice(mark.length, -mark.length);
        return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
    }
    const before = value.slice(Math.max(0, start - mark.length), start);
    const after = value.slice(end, end + mark.length);
    const outerBold = kind === 'italic' && (value.slice(start - 2, start) === '**' || value.slice(end, end + 2) === '**');
    // Pas d'italique dans un gras : le PDF n'a pas de police gras-italique, et
    // « ***mot*** » s'afficherait en gras entre deux étoiles. Rien ne change.
    if (outerBold) return { value, start, end };
    if (before === mark && after === mark) {
        return {
            value: value.slice(0, start - mark.length) + selected + value.slice(end + mark.length),
            start: start - mark.length,
            end: end - mark.length,
        };
    }
    // Entourer, ligne par ligne, chaque morceau sans ses espaces de bord.
    const lines = selected.split('\n').map((line) => {
        const m = /^(\s*)(.*?)(\s*)$/.exec(line)!;
        return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : line;
    });
    const next = lines.join('\n');
    return { value: value.slice(0, start) + next + value.slice(end), start, end: start + next.length };
}
