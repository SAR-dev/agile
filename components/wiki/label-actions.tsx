"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deletePageLabelAction, renamePageLabelAction } from "@/app/actions/wiki-pages";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { labelProblem, MAX_LABEL_LENGTH, normalizeLabel } from "@/lib/wiki/label-format";

/** Rename or delete one label across the pages of a space (space admins, from the labels view). */
export function LabelActions({ workspaceId, spaceKey, label }: { workspaceId: string; spaceKey: string; label: string }) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(label);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const rename = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = normalizeLabel(draft);
    const problem = labelProblem(next);
    if (problem) {
      setError(problem === "tooLong" ? t("labelTooLong", { max: MAX_LABEL_LENGTH }) : t("labelInvalid"));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const result = await renamePageLabelAction({ workspaceId, spaceKey, from: label, to: next });
      if (!result.ok) {
        setError(result.error?.message ?? terr("unexpected"));
        return;
      }
      toast.success(t("labelRenamed", { from: label, to: next }));
      setRenameOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await deletePageLabelAction({ workspaceId, spaceKey, label });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("unexpected"));
        return;
      }
      toast.success(t("labelDeleted", { label }));
      setDeleteOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t("labelActions", { label })}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem
            onSelect={() => {
              setDraft(label);
              setError(null);
              setRenameOpen(true);
            }}
          >
            <Pencil className="size-4" /> {t("renameLabel")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
            <Trash2 className="size-4" /> {t("deleteLabel")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renameOpen} onOpenChange={(open) => (busy ? undefined : setRenameOpen(open))}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={rename} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("renameLabel")}</DialogTitle>
              <DialogDescription>{t("renameLabelDescription", { label })}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-label">{t("newLabel")}</Label>
              <Input
                id="rename-label"
                autoFocus
                maxLength={MAX_LABEL_LENGTH}
                value={draft}
                disabled={busy}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "rename-label-error" : undefined}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError(null);
                }}
              />
              <p id="rename-label-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                {error ?? ""}
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setRenameOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={busy || !draft.trim()}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={(open) => (busy ? undefined : setDeleteOpen(open))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteLabelTitle", { label })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteLabelBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                void remove();
              }}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
