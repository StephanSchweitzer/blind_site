'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useWarnIfUnsavedChanges } from '@/components/userWarnIfUnsavedChanges';

/**
 * Fermer une fenêtre d'édition avec une saisie en cours.
 *
 * Les fenêtres se ferment par ✕, par Échap et par un clic à côté — Radix
 * rapporte les trois par le même `onOpenChange`, si bien qu'un clic égaré
 * jetait sans un mot une demande à moitié remplie. Quelques fenêtres
 * demandaient, la plupart non, chacune avec sa propre boîte : un permanent ne
 * pouvait pas savoir à l'avance laquelle le protégerait. Toutes passent
 * désormais par ici, avec la même question.
 *
 *     const discard = useDiscardGuard({ description: '…' });
 *     <Dialog open={open} onOpenChange={(o) => discard.onOpenChange(o, setOpen)}>
 *         <MonFormulaire dirtyRef={discard.dirtyRef} onCancel={() => discard.requestClose(close)} />
 *
 * La question ne se pose QUE s'il y a quelque chose à perdre : une fenêtre
 * ouverte puis refermée sans rien toucher, ou fermée juste après
 * l'enregistrement, se ferme d'elle-même. Un avertissement qui sort pour rien
 * apprend à cliquer « Abandonner » sans lire.
 *
 * Deux façons de dire qu'il y a quelque chose à perdre :
 *  - `dirtyRef`, que le formulaire tient à jour (`useDirtyTracking`). Une ref
 *    plutôt qu'un état : elle change à chaque frappe, mais ne se lit qu'au
 *    moment de fermer — la remonter dans l'état re-rendrait toute la fenêtre à
 *    chaque caractère pour une question que personne ne pose encore ;
 *  - `dirty`, quand l'hôte le sait déjà sous forme d'état (le paiement, dont
 *    l'impression en a besoin ; le panneau des disponibilités).
 *
 * Les fermetures voulues par le code (après un enregistrement, une
 * suppression) ne passent pas par `onOpenChange` et ne demandent rien.
 *
 * Quitter la page, fenêtre ouverte, perd la saisie tout autant : Précédent, le
 * bouton arrière de la souris, recharger, fermer l'onglet. Le même « il y a
 * quelque chose à perdre » arme donc aussi la garde de la page
 * (useWarnIfUnsavedChanges) — ici pour `dirty`, dans `useDirtyTracking` pour
 * `dirtyRef`.
 */

/** La question, identique partout ; seule la phrase d'explication change. */
const DISCARD_PROMPT = {
    title: 'Abandonner les modifications ?',
    confirmLabel: 'Abandonner',
    cancelLabel: 'Continuer la saisie',
    destructive: true,
} as const;

const DEFAULT_DESCRIPTION =
    'Les modifications n’ont pas été enregistrées. En fermant, elles seront perdues.';

export function useDiscardGuard({
    description = DEFAULT_DESCRIPTION,
    dirty = false,
    leaveDescription,
    keptOnSamePath,
}: {
    /** Ce qui serait perdu, dans les mots de la fenêtre. */
    description?: ReactNode;
    /** L'hôte sait déjà, sous forme d'état, qu'il y a une saisie en cours. */
    dirty?: boolean;
    /** Ce qui serait perdu en quittant la page ; à défaut, la phrase générale de useWarnIfUnsavedChanges. */
    leaveDescription?: string;
    /** La saisie survit aux pages, à la recherche et aux onglets du même chemin (useWarnIfUnsavedChanges). */
    keptOnSamePath?: boolean;
} = {}) {
    const confirm = useConfirm();
    const dirtyRef = useRef(false);
    useWarnIfUnsavedChanges({
        unsaved: dirty,
        prompt: leaveDescription ? { description: leaveDescription } : undefined,
        keptOnSamePath,
    });

    /** `true` quand on peut fermer : rien à perdre, ou « Abandonner ». */
    const confirmDiscard = useCallback(async (): Promise<boolean> => {
        if (!dirty && !dirtyRef.current) return true;
        if (!(await confirm({ ...DISCARD_PROMPT, description }))) return false;
        dirtyRef.current = false;
        return true;
    }, [confirm, description, dirty]);

    /**
     * Rien à perdre : on ferme dans le même tour, comme avant la garde. Les
     * fenêtres qui nettoient l'adresse en fermant (`replaceState` puis
     * `router.refresh()`) ne doivent pas voir ce nettoyage glisser d'un tour.
     */
    const closeOrAsk = useCallback(
        (close: () => void) => {
            if (!dirty && !dirtyRef.current) {
                close();
                return;
            }
            void confirmDiscard().then((ok) => {
                if (ok) close();
            });
        },
        [confirmDiscard, dirty],
    );

    /**
     * À appeler depuis le `onOpenChange` d'une fenêtre, au moment de
     * l'événement — `onOpenChange={(open) => discard.onOpenChange(open, setOpen)}`.
     * Pas de fonction fabriquée pendant le rendu : la règle react-hooks/refs
     * refuse qu'une fonction qui touche une ref soit appelée à ce moment-là.
     * Chaque ouverture repart propre.
     */
    const onOpenChange = useCallback(
        (open: boolean, setOpen: (open: boolean) => void) => {
            if (open) {
                dirtyRef.current = false;
                setOpen(true);
                return;
            }
            closeOrAsk(() => setOpen(false));
        },
        [closeOrAsk],
    );

    /** Pour un bouton « Annuler » : même question, puis `close()`. */
    const requestClose = closeOrAsk;

    /** Un formulaire neuf va se monter : rien de l'ouverture précédente ne compte. */
    const markClean = useCallback(() => {
        dirtyRef.current = false;
    }, []);

    return { dirtyRef, confirmDiscard, onOpenChange, requestClose, markClean };
}

/**
 * Côté formulaire : « modifié » veut dire « différent de ce qui a été chargé »,
 * pas « quelqu'un a touché une touche » — taper un caractère puis l'effacer
 * laisse le formulaire propre, et la fenêtre se ferme sans rien demander.
 *
 *     const { markSaved } = useDirtyTracking(formData, dirtyRef);
 *     // après un enregistrement réussi :
 *     markSaved();
 *
 * `current` : tout ce que le formulaire peut changer, sérialisable. La valeur
 * du premier rendu sert de référence ; `rebase(valeur)` la remplace quand le
 * formulaire est réensemencé (une fiche arrivée après coup), `markSaved()`
 * quand ce qui est affiché vient d'être enregistré.
 */
export function useDirtyTracking(current: unknown, dirtyRef?: RefObject<boolean>) {
    const snapshot = JSON.stringify(current);
    const [baseline, setBaseline] = useState(snapshot);
    const dirty = snapshot !== baseline;
    // Quitter la page perdrait la saisie autant que fermer la fenêtre.
    useWarnIfUnsavedChanges({ unsaved: dirty });

    useEffect(() => {
        if (dirtyRef) dirtyRef.current = dirty;
    }, [dirtyRef, dirty]);

    // Démonté — enregistré, supprimé, fenêtre fermée —, le formulaire n'a plus
    // rien à perdre : la ref ne doit pas faire poser la question à la fiche
    // suivante pendant son chargement, avant que son propre formulaire existe.
    useEffect(() => {
        if (!dirtyRef) return;
        return () => {
            dirtyRef.current = false;
        };
    }, [dirtyRef]);

    const markSaved = useCallback(() => {
        if (dirtyRef) dirtyRef.current = false;
        setBaseline(snapshot);
    }, [dirtyRef, snapshot]);

    const rebase = useCallback((value: unknown) => setBaseline(JSON.stringify(value)), []);

    return { dirty, markSaved, rebase };
}
