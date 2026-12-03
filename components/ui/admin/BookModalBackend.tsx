// BookModalBackend.tsx
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { AddBookFormBackend } from '@/admin/BookFormBackendBase';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';

interface BookModalBackendProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    onBookAdded?: (bookId: number) => void;
}

export function BookModalBackend({ isOpen, onOpenChange, onBookAdded }: BookModalBackendProps) {
    const discard = useDiscardGuard({
        description: 'Ce livre n’a pas encore été créé. En fermant, tout ce qui a été saisi sera perdu.',
    });

    const handleSuccess = (bookId: number) => {
        console.log('Book added successfully, closing modal');
        if (onBookAdded) {
            console.log('Calling onBookAdded callback with bookId:', bookId);
            onBookAdded(bookId);
        }
        onOpenChange(false);
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open) => discard.onOpenChange(open, onOpenChange)}>
            <DialogContent className="max-w-4xl max-h-[85dvh] flex flex-col overflow-hidden bg-card border-border">

                <DialogHeader className="flex-shrink-0">
                    <DialogTitle className="text-foreground">Ajouter un livre</DialogTitle>
                </DialogHeader>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-1">
                    <AddBookFormBackend onSuccess={handleSuccess} dirtyRef={discard.dirtyRef} />
                </div>
            </DialogContent>
        </Dialog>
    );
}
