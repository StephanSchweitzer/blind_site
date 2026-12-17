/**
 * Le gras et l'italique des présentations (lib/books/emphasis.ts), sur les cas
 * réels relevés dans le catalogue le 16 décembre 2026. Sans réseau ni base.
 *
 *   pnpm tsx scripts/emphasis.test.ts
 */
import { parseEmphasis, sliceEmphasis, stripEmphasis, toggleEmphasis } from '../lib/books/emphasis';

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `\n        attendu ${JSON.stringify(expected)}\n        obtenu  ${JSON.stringify(actual)}`}`);
}

const ZW = '​';
const untouched = [
    `courage inflexible. *${ZW}*${ZW}*${ZW}*${ZW}*${ZW}* " Quelle est la probabilité`,
    'les petits maux de tous les jours : * les questions que vous devez vous poser',
    'avant Jésus-Christ * * * Jean Yanne était',
    "Analphabète H* prend conscience à 19 ans d'avoir raté l'école.",
    "la seule et unique ! *** Félixe a toujours eu l'impression",
    'naissance, maladie chronique, traumatisme* précoce, accident grave',
    "nouvelles discriminations _ d'ordre ethnique et culturel _ à l'ancienne",
    'un *\nmot* coupé par un retour à la ligne',
    '** pas du gras **',
    '* pas de l’italique *',
    'deux étoiles vides ** et **',
];
for (const text of untouched) {
    check(`inchangé : ${text.slice(0, 40)}`, parseEmphasis(text), [{ text }]);
    check(`stripEmphasis ne touche pas : ${text.slice(0, 30)}`, stripEmphasis(text), text);
}

check('la mise en relief voulue (#10023)', parseEmphasis('Mon *tout* est cet ensemble'), [
    { text: 'Mon ' },
    { text: 'tout', italic: true },
    { text: ' est cet ensemble' },
]);
check('gras', parseEmphasis('Prix **Goncourt 2025**.'), [{ text: 'Prix ' }, { text: 'Goncourt 2025', bold: true }, { text: '.' }]);
check('gras et italique côte à côte', parseEmphasis('**Un** et *deux*'), [
    { text: 'Un', bold: true },
    { text: ' et ' },
    { text: 'deux', italic: true },
]);
check('chiffres seuls', parseEmphasis('le *2* mai'), [{ text: 'le ' }, { text: '2', italic: true }, { text: ' mai' }]);
check('strip', stripEmphasis('Prix **Goncourt** et *Renaudot*'), 'Prix Goncourt et Renaudot');

check(
    'extrait coupé dans le gras',
    sliceEmphasis(parseEmphasis('Un **très long titre** ici'), 8),
    [{ text: 'Un ' }, { text: 'très ', bold: true }],
);

check('G sur une sélection', toggleEmphasis('un mot ici', 3, 6, 'bold'), { value: 'un **mot** ici', start: 3, end: 10 });
check('G sur un mot + l’espace du double-clic', toggleEmphasis('un mot ici', 3, 7, 'bold'), { value: 'un **mot** ici', start: 3, end: 11 });
check('I sans sélection', toggleEmphasis('ab', 1, 1, 'italic'), { value: 'a**b', start: 2, end: 2 });
check('G retire (sélection marques comprises)', toggleEmphasis('un **mot** ici', 3, 10, 'bold'), { value: 'un mot ici', start: 3, end: 6 });
check('G retire (sélection dans les marques)', toggleEmphasis('un **mot** ici', 5, 8, 'bold'), { value: 'un mot ici', start: 3, end: 6 });
check('I retire', toggleEmphasis('un *mot* ici', 4, 7, 'italic'), { value: 'un mot ici', start: 3, end: 6 });
check('I dans un gras ne fait rien', toggleEmphasis('**mot**', 2, 5, 'italic'), { value: '**mot**', start: 2, end: 5 });
check('sur deux lignes', toggleEmphasis('un\ndeux', 0, 7, 'italic').value, '*un*\n*deux*');

if (failures) {
    console.log(`\n${failures} échec(s)`);
    process.exit(1);
}
console.log('\nTout passe.');
