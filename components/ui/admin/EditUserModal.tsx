import React, { useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { EditUserFormBackend } from '@/admin/EditUserFormBackend';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { CopyableId } from '@/admin/CopyableId';
import { UserActivityHistory } from '@/components/ui/admin/UserActivityHistory';
import { UserFormData, UserType } from '@/types';
import { Button } from '@/components/ui/button';
import { IntentLink } from '@/components/admin/IntentLink';
import { FolderOpen } from 'lucide-react';
import { FormLoadingGate } from '@/components/ui/form-skeleton';

/** What the edit form needs at mount, from one GET /api/user/[id]. */
export interface LoadedUser {
    data: UserFormData;
    /** The users tab this person's memberType sorts into (see getUsers() in app/admin/users/[type]/page.tsx). */
    userType: UserType;
}

function userTypeForMemberType(memberType: string): UserType {
    if (memberType === 'auditeur' || memberType === 'ecouteur') return 'auditeurs';
    if (memberType === 'lecteur') return 'lecteurs';
    if (memberType === 'bienfaiteur') return 'bienfaiteurs';
    return 'permanents';
}

export async function loadUserForEdit(userId: string, signal: AbortSignal): Promise<LoadedUser> {
    const response = await fetch(`/api/user/${userId}?mode=full&include=addresses`, { signal });
    if (!response.ok) throw new Error(`GET /api/user/${userId}: ${response.status}`);
    const userData = await response.json();

    return {
        userType: userTypeForMemberType(userData.memberType || 'lecteur'),
        data: {
            email: userData.email || '',
            memberType: userData.memberType || 'auditeur',
            accessLevel: userData.accessLevel || 'member',
            firstName: userData.firstName || '',
            lastName: userData.lastName || '',
            civilityId: userData.civilityId ?? null,
            civilityOther: userData.civilityOther || '',
            homePhone: userData.homePhone || '',
            cellPhone: userData.cellPhone || '',
            gestconteNotes: userData.gestconteNotes || '',
            gestconteId: userData.gestconteId,
            nonProfitAffiliation: userData.nonProfitAffiliation || '',
            preferredDeliveryMethod: userData.preferredDeliveryMethod || '',
            paymentThreshold: userData.paymentThreshold?.toString() || '21.00',
            currentBalance: userData.currentBalance?.toString() || '0.00',
            preferredMediaFormatId: userData.preferredMediaFormatId ?? null,
            isAvailable: userData.isAvailable ?? true,
            availabilityNotes: userData.availabilityNotes || '',
            languages: (userData.languages ?? []).map((l: { language: string }) => l.language),
            saveType: userData.saveType || '',
            maxConcurrentAssignments: userData.maxConcurrentAssignments,
            notes: userData.notes || '',
            addresses: userData.addresses || [],
        },
    };
}

interface EditUserModalProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    userId: string;
    /** Null while the person loads: the modal shows its skeleton, the form isn't mounted. */
    user: LoadedUser | null;
    error?: string | null;
    onUserDeleted?: (userId: number) => void;
    currentUserAccessLevel?: string;
    /** The tab the modal was opened from; defaults to the one the person's memberType sorts into. */
    userType?: UserType;
    /**
     * Opened from this person's own dossier: « Voir le dossier » would lead
     * back to the page underneath, and its header already states the
     * cotisation — the fiche shows neither.
     */
    fromDossier?: boolean;
}

export function EditUserModal({
                                  isOpen,
                                  onOpenChange,
                                  userId,
                                  user,
                                  error,
                                  onUserDeleted,
                                  currentUserAccessLevel,
                                  userType,
                                  fromDossier = false,
                              }: EditUserModalProps) {
    // « Changer le statut », en tête de la fiche, s'enregistre à part : son
    // brouillon compte aussi avant de fermer.
    const [activityDirty, setActivityDirty] = useState(false);
    const discard = useDiscardGuard({
        dirty: activityDirty,
        description: 'Les modifications apportées à cette fiche n’ont pas été enregistrées. En fermant, elles seront perdues.',
    });

    const handleSuccess = (userId: number, isDeleted?: boolean) => {
        if (isDeleted) onUserDeleted?.(userId);
        onOpenChange(false);
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open) => discard.onOpenChange(open, onOpenChange)}>
            <DialogContent className="max-w-4xl max-h-[90dvh] overflow-y-auto bg-card border-border">
                <DialogHeader>
                    <div className="flex items-center justify-between gap-4 pr-8">
                        <DialogTitle className="text-foreground flex flex-wrap items-center gap-2">
                            Modifier la personne
                            {userId && <CopyableId id={userId} label="de la personne" />}
                        </DialogTitle>
                        {userId && !fromDossier && (
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="border-border bg-card text-foreground hover:bg-muted hover:text-white"
                            >
                                <IntentLink href={`/admin/users/dossier/${userId}`} target="_blank" rel="noopener noreferrer">
                                    <FolderOpen className="h-4 w-4 mr-2" />
                                    Voir le dossier
                                </IntentLink>
                            </Button>
                        )}
                    </div>
                </DialogHeader>
                <div className="px-1">
                    <FormLoadingGate loading={!user} error={error} fields={8}>
                        {user && (
                            <>
                                {/* Le statut d'abord : c'est là qu'il se change, et
                                    sous les boutons Enregistrer / Supprimer on ne le
                                    trouvait qu'en faisant défiler toute la fiche.
                                    Une seule ligne, cotisation comprise, l'historique
                                    replié. Ouverte depuis le dossier, la fiche n'en a
                                    pas besoin : l'en-tête du dossier porte déjà le
                                    statut (qui s'y change) et la cotisation. */}
                                {!fromDossier && (
                                    <UserActivityHistory
                                        userId={userId}
                                        memberType={user.data.memberType}
                                        showCotisation
                                        onDirtyChange={setActivityDirty}
                                    />
                                )}
                                <EditUserFormBackend
                                    userId={userId}
                                    initialData={user.data}
                                    onSuccess={handleSuccess}
                                    currentUserAccessLevel={currentUserAccessLevel}
                                    userType={userType ?? user.userType}
                                    dirtyRef={discard.dirtyRef}
                                />
                            </>
                        )}
                    </FormLoadingGate>
                </div>
            </DialogContent>
        </Dialog>
    );
}
