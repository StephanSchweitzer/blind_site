'use client';

import React, { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Pencil, Plus, StickyNote } from 'lucide-react';
import { IntentLink } from '@/components/admin/IntentLink';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { ApiErrorMessage } from '@/admin/ApiErrorMessage';
import { TEXT_LINK } from '@/components/ui/admin/text-link';
import { FORM_START_ATTR } from '@/components/ui/form-skeleton';
import { readUserError, toUserFacingError, type UserFacingError } from '@/lib/user-error';
import { cn } from '@/lib/utils';

/**
 * Le haut d'une demande ou d'une attribution ouverte : sa note, puis la note du
 * dossier lié — côte à côte sur un écran large, l'une sous l'autre sur un
 * téléphone, toujours dans cet ordre. Les annonces qui citent ce dossier n'y
 * sont pas mêlées : elles s'affichent au-dessus, à part, en bleu
 * (LinkedAnnouncements) — la feuille rose reste la consigne propre au dossier.
 *
 * La note était le dernier champ du formulaire, juste au-dessus du bouton
 * d'enregistrement : on changeait une date et l'on enregistrait sans jamais
 * descendre jusqu'à elle. Sur des attributions traitées vite, une consigne
 * manquée est une vraie erreur. Elle est donc ici, en premier, en post-it —
 * que les permanents connaissent et réclamaient.
 *
 * Et elle s'enregistre comme un post-it : seule, par son propre bouton
 * (PATCH …/note, lib/record-note.ts). Ce qui a l'air d'un post-it doit se
 * comporter comme un post-it ; et une consigne urgente ne doit pas attendre
 * que le reste du formulaire soit accepté. Ses boutons n'apparaissent que
 * pendant qu'on l'écrit, dans la feuille même : on ne peut pas les prendre pour
 * ceux du formulaire. « Mettre à jour » enregistre quand même une note restée
 * ouverte (`flushRef`) — sans quoi la fenêtre, en se fermant, la perdrait.
 *
 * Elle ne va pas sur le tableau de bord et ne se « termine » pas : une note
 * dure autant que le dossier.
 *
 * Pas de rouge, pas d'icône d'alerte : la place suffit, et ce qui crie partout
 * ne se remarque plus nulle part.
 */

/** Ce que le formulaire appelle avant d'enregistrer : la note ouverte est enregistrée d'abord. */
export interface NoteFlush {
    /** false si la note n'a pas pu être enregistrée (l'erreur s'affiche dans sa feuille). */
    flush: () => Promise<boolean>;
}

/** Où FormLoadingGate place le focus à l'ouverture. */
const START_HERE = { [FORM_START_ATTR]: '', tabIndex: -1 };

export function FilePostIts({
    note,
    saveUrl,
    onSaved,
    onDraftDirtyChange,
    flushRef,
    disabled = false,
    linkedNote,
}: {
    /** La note enregistrée. */
    note: string;
    /** PATCH { notes } — /api/orders/[id]/note ou /api/assignments/[id]/note. */
    saveUrl: string;
    onSaved: (note: string) => void;
    /** Une note modifiée et pas encore enregistrée — pour la question en fermant la fenêtre. */
    onDraftDirtyChange?: (dirty: boolean) => void;
    flushRef?: React.Ref<NoteFlush>;
    /** Dossier en lecture seule (demande supprimée) : la note se lit, ne se modifie pas. */
    disabled?: boolean;
    /** La note du dossier lié — « Note de la demande » sur une attribution, et l'inverse. */
    linkedNote?: { title: string; text: string; href: string; linkLabel: string } | null;
}) {
    const ids = { heading: useId(), field: useId(), add: useId(), tab: useId() };
    const [editing, setEditing] = useState(false);
    // Le coin replié, cliqué, plie la feuille jusqu'à n'en laisser qu'un onglet
    // « Note » ; l'onglet la déplie. Un clin d'œil pour qui clique partout, pas
    // un réglage : rien n'est enregistré, et le dossier rouvert montre de
    // nouveau sa note en entier — une consigne repliée puis oubliée serait
    // justement l'erreur que la note est là pour éviter.
    const [folded, setFolded] = useState(false);
    const [unfolding, setUnfolding] = useState(false);
    const [draft, setDraft] = useState(note);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<UserFacingError | null>(null);

    const hasNote = note.trim() !== '';
    const hasLinkedNote = !!linkedNote && linkedNote.text.trim() !== '';
    const dirty = editing && draft !== note;

    useEffect(() => {
        onDraftDirtyChange?.(dirty);
    }, [dirty, onDraftDirtyChange]);

    // Enregistrée ou abandonnée, la feuille repasse en lecture et le bouton qui
    // avait le focus disparaît : le focus revient sur la note (ou sur « Ajouter
    // une note » si elle est vide), pas au fond de la page.
    // Pliée, la feuille disparaît avec le focus qu'elle avait reçu au clic :
    // il passe sur l'onglet ; dépliée, il revient sur elle.
    const refocus = useRef(false);
    useEffect(() => {
        if (editing || !refocus.current) return;
        refocus.current = false;
        if (folded) {
            // Plier ne se fait qu'à la souris : pas d'anneau de clavier sur
            // l'onglet pour un geste qui n'en venait pas.
            document.getElementById(ids.tab)?.focus({ focusVisible: false } as FocusOptions);
            return;
        }
        const heading = document.getElementById(ids.heading);
        (heading?.closest<HTMLElement>('section') ?? document.getElementById(ids.add))?.focus();
    }, [editing, folded, ids.heading, ids.add, ids.tab]);

    const fold = useCallback(() => {
        refocus.current = true;
        setFolded(true);
    }, []);
    const unfold = () => {
        refocus.current = true;
        setUnfolding(true);
        setFolded(false);
    };
    const unfolded = useCallback(() => setUnfolding(false), []);

    // Ce que `flush` lit : les valeurs du moment, pas celles du dernier rendu.
    // Le formulaire l'appelle juste après un `await` (« Rouvrir », puis son
    // propre envoi) : l'état React n'a pas encore suivi, et la note partait
    // deux fois.
    const live = useRef({ editing: false, draft: note, saved: note });
    const inflight = useRef<Promise<boolean> | null>(null);
    useEffect(() => {
        live.current.saved = note;
    }, [note]);

    // Échec pendant l'envoi du formulaire : l'erreur est dans la feuille, en
    // haut, loin du bouton cliqué. Une fois le champ réactivé (saving
    // retombé), il reprend le focus et revient à l'écran.
    const reveal = useRef(false);
    useEffect(() => {
        if (saving || !error || !reveal.current) return;
        reveal.current = false;
        const field = document.getElementById(ids.field);
        field?.scrollIntoView({ block: 'center' });
        field?.focus({ preventScroll: true });
    }, [saving, error, ids.field]);

    const startEditing = () => {
        live.current = { editing: true, draft: note, saved: note };
        setFolded(false);
        setDraft(note);
        setError(null);
        setEditing(true);
    };

    const changeDraft = (value: string) => {
        live.current.draft = value;
        setDraft(value);
    };

    const cancel = () => {
        refocus.current = true;
        live.current.editing = false;
        setEditing(false);
        setError(null);
    };

    /**
     * Un seul envoi à la fois : un second appel pendant le premier reçoit la
     * même promesse. `fromButton` : lancé par « Enregistrer la note » — le focus
     * revient alors sur la note ; lancé par l'envoi du formulaire, il reste là
     * où il est, sauf en cas d'échec : le champ de la note reprend le focus,
     * ce qui le ramène à l'écran avec son erreur.
     */
    const save = useCallback((fromButton: boolean): Promise<boolean> => {
        if (inflight.current) return inflight.current;
        const text = live.current.draft;
        const run = (async () => {
            setSaving(true);
            setError(null);
            try {
                const res = await fetch(saveUrl, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ notes: text }),
                });
                if (!res.ok) throw await readUserError(res);
                const saved = ((await res.json()) as { notes: string | null }).notes ?? '';
                onSaved(saved);
                live.current = { editing: false, draft: saved, saved };
                refocus.current = fromButton;
                setEditing(false);
                toast({ title: 'Note enregistrée' });
                return true;
            } catch (err) {
                reveal.current = !fromButton;
                setError(toUserFacingError(err));
                return false;
            } finally {
                setSaving(false);
                inflight.current = null;
            }
        })();
        inflight.current = run;
        return run;
    }, [saveUrl, onSaved]);

    useImperativeHandle(flushRef, () => ({
        flush: () => {
            // Un enregistrement lancé par le bouton de la note, encore en cours :
            // le formulaire l'attend, et un échec doit alors aussi ramener la
            // note à l'écran.
            if (inflight.current) {
                reveal.current = true;
                return inflight.current;
            }
            const { editing: open, draft: text, saved } = live.current;
            return open && text !== saved ? save(false) : Promise.resolve(true);
        },
    }), [save]);

    // Le curseur à la fin, une fois, à l'ouverture : on ajoute à une note bien
    // plus souvent qu'on ne la réécrit, et autoFocus le pose au début.
    const focusAtEnd = useCallback((el: HTMLTextAreaElement | null) => {
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
    }, []);

    // En écriture, la feuille prend toute la largeur, au-dessus des autres.
    const ownNote = editing ? (
        <PostItPaper aria-labelledby={ids.heading} className="pt-4">
            <h3 id={ids.heading} className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <StickyNote className="h-4 w-4 text-pink-700 dark:text-pink-400" aria-hidden="true" />
                <label htmlFor={ids.field}>Note</label>
            </h3>
            <Textarea
                id={ids.field}
                ref={focusAtEnd}
                value={draft}
                onChange={(e) => changeDraft(e.target.value)}
                disabled={disabled || saving}
                className="mt-2 bg-card border-border text-foreground min-h-[100px]"
            />
            {error && (
                <div role="alert" className="mt-2 rounded-md border border-red-500 bg-red-100 px-4 py-3 text-sm text-red-900 dark:bg-red-900/30 dark:text-red-200">
                    <ApiErrorMessage error={error} action="Enregistrer la note" />
                </div>
            )}
            <div className="mt-3 flex flex-wrap justify-end gap-2 pb-2">
                <Button type="button" size="sm" variant="outline" onClick={cancel} disabled={saving} className="bg-card">
                    Annuler
                </Button>
                <Button type="button" size="sm" onClick={() => void save(true)} disabled={disabled || saving}>
                    {saving ? 'Enregistrement…' : 'Enregistrer la note'}
                </Button>
            </div>
        </PostItPaper>
    ) : hasNote && !folded ? (
        <PostItPaper
            aria-labelledby={ids.heading}
            {...START_HERE}
            className="pt-4"
            onFold={fold}
            unfoldOnMount={unfolding}
            onUnfolded={unfolded}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id={ids.heading} className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <StickyNote className="h-4 w-4 text-pink-700 dark:text-pink-400" aria-hidden="true" />
                    Note
                </h3>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={startEditing}
                    disabled={disabled}
                    aria-label="Modifier la note"
                    className="gap-1.5"
                >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Modifier
                </Button>
            </div>
            {/* Toujours en entier : couper la note, c'est risquer de cacher
                justement la phrase qui comptait. */}
            <p className="mt-2 whitespace-pre-wrap break-words pb-2 text-base text-foreground">{note}</p>
        </PostItPaper>
    ) : null;

    return (
        <div className="space-y-3">
            {!editing && !hasNote && (
                <Button
                    id={ids.add}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={startEditing}
                    disabled={disabled}
                    className="gap-1.5 bg-card"
                >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Ajouter une note
                </Button>
            )}
            {!editing && hasNote && folded && <FoldedNoteTab id={ids.tab} onUnfold={unfold} />}
            {editing && ownNote}
            {/* Les feuilles à la suite, de gauche à droite : une seule prend toute
                la largeur, deux se la partagent, trois tiennent côte à côte sur un
                écran large, et sur un téléphone elles s'empilent — auto-fit, que
                ne permettait aucune classe déjà compilée (voir PostItPaper).
                Vide (ni note, ni note liée), la grille ne prend
                aucune place. */}
            <div className="grid gap-3 empty:hidden" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))' }}>
                {!editing && ownNote}
                {hasLinkedNote && <LinkedNote {...linkedNote} startHere={!hasNote} />}
            </div>
        </div>
    );
}

function LinkedNote({
    title,
    text,
    href,
    linkLabel,
    startHere,
}: {
    title: string;
    text: string;
    href: string;
    linkLabel: string;
    startHere: boolean;
}) {
    const headingId = useId();
    const textRef = useRef<HTMLParagraphElement>(null);
    const [open, setOpen] = useState(false);
    // Repliée sur trois lignes ; « Voir plus » seulement si elle est
    // vraiment coupée — mesuré, car la largeur de la fenêtre en décide, pas le
    // nombre de caractères.
    const [cut, setCut] = useState(false);
    useEffect(() => {
        const el = textRef.current;
        if (!el || open) return;
        const observer = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 1));
        observer.observe(el);
        return () => observer.disconnect();
    }, [open, text]);

    // Plus discrète que la note du dossier — bord en pointillés, sans scotch,
    // texte plus petit, repliée si elle est longue : c'est le contexte, pas la
    // consigne.
    return (
        <section
            aria-labelledby={headingId}
            {...(startHere ? START_HERE : {})}
            className="rounded-lg border border-dashed border-pink-600 px-4 py-3 outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:border-pink-500"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id={headingId} className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <StickyNote className="h-4 w-4 text-pink-700 dark:text-pink-400" aria-hidden="true" />
                    {title}
                </h3>
                <IntentLink
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-sm font-medium whitespace-nowrap ${TEXT_LINK}`}
                >
                    {linkLabel}
                </IntentLink>
            </div>
            <p ref={textRef} className={`mt-2 whitespace-pre-wrap break-words text-sm text-foreground ${open ? '' : 'line-clamp-3'}`}>
                {text}
            </p>
            {(cut || open) && (
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    className="mt-1 text-sm font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                    {open ? 'Voir moins' : 'Voir plus'}
                </button>
            )}
        </section>
    );
}

/**
 * La feuille d'un post-it posé sur un dossier : le rose de la section et un
 * coin replié en bas — pour qu'on la reconnaisse du premier coup d'œil comme
 * le papier qu'elle imite. Rien n'est penché : un texte incliné se lit moins
 * bien, et ceux qui réclamaient des post-its sont aussi ceux qui lisent de plus
 * près. Depuis que le tableau de bord a des annonces (2026-12-16), la feuille
 * rose pleine ne sert plus qu'aux notes des dossiers ; une annonce n'en a que le
 * bord (AnnouncementBoard).
 *
 * Il y avait aussi un bout de scotch à cheval sur le bord du haut ; il a été
 * retiré (2026-12-16) : opaque sur la bordure, il se lisait comme un trou
 * dans le cadre plutôt que comme du scotch, et ne portait rien.
 *
 * Le décor est aria-hidden. Le coin est dessiné par clip-path, en ligne :
 * aucune classe de forme n'existait, et une classe nouvelle sous `next dev`
 * n'a pas de règle CSS avant le redémarrage du serveur.
 */
function PostItPaper({
    as: Tag = 'section',
    className,
    children,
    onFold,
    unfoldOnMount = false,
    onUnfolded,
    ...rest
}: {
    as?: 'section' | 'article';
    className?: string;
    children: React.ReactNode;
    /** Rend le coin replié cliquable : la feuille se plie, puis onFold. */
    onFold?: () => void;
    /** La feuille arrive en se dépliant (depuis l'onglet), puis onUnfolded. */
    unfoldOnMount?: boolean;
    onUnfolded?: () => void;
} & Omit<React.HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
    const paperRef = useRef<HTMLElement>(null);
    const flapRef = useRef<HTMLSpanElement>(null);
    const cornerRef = useRef<HTMLSpanElement>(null);
    const moving = useRef(false);
    const foldable = !!onFold || unfoldOnMount;

    const play = useCallback((direction: 'fold' | 'unfold'): Promise<boolean> => {
        const [paper, flap, corner] = [paperRef.current, flapRef.current, cornerRef.current];
        if (!paper || !flap || !corner || window.matchMedia(REDUCED_MOTION_QUERY).matches) {
            return Promise.resolve(true);
        }
        moving.current = true;
        corner.style.visibility = 'hidden';
        const { paperFrames, flapFrames } = foldFrames(paper.offsetWidth, paper.offsetHeight);
        if (direction === 'unfold') {
            paperFrames.reverse();
            flapFrames.reverse();
        }
        const timing: KeyframeAnimationOptions = {
            duration: 480,
            easing: direction === 'fold' ? 'ease-in' : 'ease-out',
            fill: 'forwards',
        };
        const animations = [paper.animate(paperFrames, timing), flap.animate(flapFrames, timing)];
        return Promise.all(animations.map((a) => a.finished)).then(
            () => {
                // Dépliée, la feuille rend la main à son coin dessiné : une
                // découpe figée ne suivrait plus la largeur de la fenêtre.
                if (direction === 'unfold') {
                    animations.forEach((a) => a.cancel());
                    corner.style.visibility = '';
                }
                moving.current = false;
                return true;
            },
            // Annulée (la fenêtre se ferme en plein pli) : rien à finir, mais
            // une feuille restée là doit pouvoir se plier encore.
            () => {
                moving.current = false;
                corner.style.visibility = '';
                return false;
            },
        );
    }, []);

    const fold = () => {
        if (moving.current) return;
        void play('fold').then((done) => done && onFold?.());
    };

    // Avant la première peinture : sans quoi la feuille entière clignerait
    // une image avant de se replier pour se déplier.
    // `moving` : le second passage du mode strict trouve le dépli déjà lancé.
    useLayoutEffect(() => {
        if (!unfoldOnMount || moving.current) return;
        void play('unfold').then((done) => done && onUnfolded?.());
    }, [play, unfoldOnMount, onUnfolded]);

    return (
        <Tag
            {...rest}
            ref={paperRef}
            className={cn(
                'relative rounded-lg border border-pink-600 bg-pink-50 px-4 py-3 text-foreground shadow-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:border-pink-500 dark:bg-pink-900/20',
                className,
            )}
        >
            {children}
            <PaperCorner size={16} cornerRef={cornerRef} />
            {foldable && (
                <>
                    {/* Le revers qui grandit pendant le pli — opaque, comme le
                        papier : le texte passe dessous. Replié à rien au repos. */}
                    <span
                        ref={flapRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute bg-card"
                        style={{ inset: -1, clipPath: 'polygon(0 0, 0 0, 0 0)' }}
                    >
                        <span className="absolute inset-0 bg-pink-50 dark:bg-pink-900/20" />
                        <span
                            className="absolute inset-0 text-pink-700 opacity-40 dark:text-pink-400"
                            style={{ background: 'currentColor' }}
                        />
                    </span>
                    {/* La prise : un peu plus large que le coin, qu'on vise mal
                        à 16 px, sans mordre sur la dernière ligne (20 px de
                        marge sous le texte). Ni bouton ni tabulation — c'est la
                        surprise de qui clique partout, pas une commande. */}
                    {onFold && (
                        <span
                            aria-hidden="true"
                            onClick={fold}
                            className="absolute"
                            style={{ right: 0, bottom: 0, width: 20, height: 20, cursor: 'pointer' }}
                        />
                    )}
                </>
            )}
        </Tag>
    );
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Le coin dessiné au repos, en bord de feuille : 16 px, plus le bord de 1 px. */
const RESTING_FOLD_PX = 18;
const FOLD_STEPS = 24;

/**
 * Les images du pli, de la feuille au repos jusqu'à plus rien : une pliure à
 * 45°, x + y = c, qui remonte du coin bas-droit vers le coin haut-gauche. La
 * feuille garde ce qui est au-dessus de la pliure ; le revers est le coin
 * coupé, retourné sur elle — (x, y) → (c − y, c − x). Au départ, c'est
 * exactement le coin dessiné (PaperCorner), d'où le pli part sans saut.
 *
 * En pixels, d'après la taille de la feuille : une découpe en pourcentages
 * plierait de travers une feuille plus large que haute. Chaque polygone a
 * toujours le même nombre de sommets, dans le même ordre, pour que le
 * navigateur glisse de l'un à l'autre sans les mêler.
 */
function foldFrames(w: number, h: number) {
    const start = w + h - RESTING_FOLD_PX;
    const paperFrames: Keyframe[] = [];
    const flapFrames: Keyframe[] = [];
    for (let i = 0; i <= FOLD_STEPS; i++) {
        const c = start * (1 - i / FOLD_STEPS);
        const top: Pt = [Math.min(c, w), 0];
        const left: Pt = [0, Math.min(c, h)];
        const right: Pt = c > w ? [w, c - w] : top;
        const bottom: Pt = c > h ? [c - h, h] : left;
        paperFrames.push({ clipPath: polygon([[0, 0], top, right, bottom, left]) });

        const bottomCut: Pt = [Math.max(c - h, 0), h];
        const leftUp: Pt = c < h ? [0, h] : bottomCut;
        const leftCut: Pt = c < h ? [0, c] : bottomCut;
        const rightCut: Pt = c > w ? [w, c - w] : [c, 0];
        const rightUp: Pt = c > w ? rightCut : [w, 0];
        const cut: Pt[] = [[w, h], bottomCut, leftUp, leftCut, rightCut, rightUp];
        flapFrames.push({ clipPath: polygon(cut.map(([x, y]) => [c - y, c - x])) });
    }
    return { paperFrames, flapFrames };
}

type Pt = readonly [number, number];

function polygon(points: readonly Pt[]): string {
    return `polygon(${points.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
}

/**
 * Le coin replié : le fond de la fenêtre là où la feuille manque, le revers de
 * la feuille juste à côté. En style plutôt qu'en classe de taille, pour servir
 * à la feuille comme à l'onglet.
 */
function PaperCorner({ size, cornerRef }: { size: number; cornerRef?: React.Ref<HTMLSpanElement> }) {
    return (
        <span
            ref={cornerRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0"
            style={{ width: size, height: size }}
        >
            <span className="absolute inset-0 bg-card" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />
            <span
                className="absolute inset-0 text-pink-700 opacity-40 dark:text-pink-400"
                style={{ background: 'currentColor', clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
            />
        </span>
    );
}

/**
 * Ce qui reste d'une note pliée : un bout de la même feuille rose, avec son
 * coin, qui la déplie. Un vrai bouton, celui-là — une note cachée doit pouvoir
 * revenir au clavier comme à la souris.
 */
function FoldedNoteTab({ id, onUnfold }: { id: string; onUnfold: () => void }) {
    const ref = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el || window.matchMedia(REDUCED_MOTION_QUERY).matches) return;
        el.animate([{ opacity: 0, transform: 'scale(0.85)' }, { opacity: 1, transform: 'none' }], {
            duration: 180,
            easing: 'ease-out',
        });
    }, []);
    return (
        <button
            ref={ref}
            id={id}
            type="button"
            onClick={onUnfold}
            aria-label="Déplier la note"
            title="Déplier la note"
            className="relative inline-flex items-center gap-2 rounded-lg border border-pink-600 bg-pink-50 px-3 py-1.5 text-sm font-semibold text-foreground shadow-sm outline-none ring-offset-background hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:border-pink-500 dark:bg-pink-900/20"
            style={{ paddingRight: '1.5rem', transformOrigin: 'top left' }}
        >
            <StickyNote className="h-4 w-4 text-pink-700 dark:text-pink-400" aria-hidden="true" />
            Note
            <PaperCorner size={10} />
        </button>
    );
}
