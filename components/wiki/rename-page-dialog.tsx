"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { renamePageAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type RenamePageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  initialTitle: string;
};

/** Renames a page in place (tree or page header) without opening the editor. */
export function RenamePageDialog({ open, onOpenChange, workspaceId, spaceKey, pageId, initialTitle }: RenamePageDialogProps) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const [title, setTitle] = React.useState(initialTitle);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Start from the current title every time the dialog opens.
  React.useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setError(null);
    }
  }, [open, initialTitle]);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const result = await renamePageAction({ workspaceId, spaceKey, pageId, title: trimmed });
      if (!result.ok) {
        setError(result.error?.message ?? terr("unexpected"));
        return;
      }
      toast.success(t("renamedPage"));
      onOpenChange(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={save} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("renamePage")}</DialogTitle>
            <DialogDescription>{t("renamePageDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rename-page-title">{t("pageTitle")}</Label>
            <Input
              id="rename-page-title"
              autoFocus
              maxLength={255}
              value={title}
              disabled={saving}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "rename-page-error" : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                setError(null);
              }}
            />
            <p id="rename-page-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
              {error ?? ""}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving || !title.trim()}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
