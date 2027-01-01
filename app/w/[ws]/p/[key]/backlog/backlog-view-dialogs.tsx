"use client";

import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type SaveViewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (name: string) => void;
  saving: boolean;
  onSave: () => void;
};

/** Names and saves the current filter combination as a view. */
export function SaveViewDialog({ open, onOpenChange, name, onNameChange, saving, onSave }: SaveViewDialogProps) {
  const tb = useTranslations("boardPage");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
          className="flex flex-col gap-3"
        >
          <DialogHeader>
            <DialogTitle>{tb("saveViewTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{tb("saveViewDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="backlog-view-name">{tb("viewName")}</Label>
            <Input
              id="backlog-view-name"
              autoFocus
              value={name}
              maxLength={80}
              disabled={saving}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={saving || !name.trim()} aria-busy={saving || undefined}>
              {tb("saveViewTitle")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type DeleteViewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deleting: boolean;
  onDelete: () => void;
};

/** Confirms deleting a saved view. */
export function DeleteViewDialog({ open, onOpenChange, deleting, onDelete }: DeleteViewDialogProps) {
  const tb = useTranslations("boardPage");
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tb("deleteViewTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{tb("deleteViewBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{tb("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={deleting}
            aria-busy={deleting || undefined}
            onClick={(event) => {
              event.preventDefault();
              onDelete();
            }}
          >
            {tb("deleteViewTitle")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Asked before navigating away from moves that have not been submitted. */
export function LeaveMovesDialog({
  open,
  count,
  onStay,
  onLeave,
}: {
  open: boolean;
  count: number;
  onStay: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations("backlog");
  const tb = useTranslations("boardPage");
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onStay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tb("leaveTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("leaveBody", { count })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onStay}>{t("stay")}</AlertDialogCancel>
          <AlertDialogAction onClick={onLeave}>{tb("leave")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
