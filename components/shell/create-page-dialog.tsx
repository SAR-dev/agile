"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createPageAction } from "@/app/actions/wiki-pages";
import { listSpacesAction } from "@/app/actions/wiki-spaces";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = { workspaceId: string; workspaceSlug: string; open: boolean; onOpenChange: (open: boolean) => void };

/** New wiki page from anywhere: pick a space you can edit, name the page, land in the editor. */
export function CreatePageDialog({ workspaceId, workspaceSlug, open, onOpenChange }: Props) {
  const router = useRouter();
  const t = useTranslations("createMenu");
  const terr = useTranslations("errors");
  const [spaces, setSpaces] = React.useState<{ key: string; name: string }[] | null>(null);
  const [spaceKey, setSpaceKey] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    void listSpacesAction({ workspaceId })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) return void toast.error(result.error.message);
        const editable = result.data.filter((space) => space.access === "edit" || space.access === "admin");
        setSpaces(editable);
        setSpaceKey(editable[0]?.key ?? "");
      })
      .catch(() => {
        if (!cancelled) toast.error(terr("unexpected"));
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, terr]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = title.trim();
    if (!name || !spaceKey || busy) return;
    setBusy(true);
    try {
      const result = await createPageAction({ workspaceId, spaceKey, title: name, parentId: null });
      if (!result.ok) return void toast.error(result.error.fields?.title ?? result.error.message);
      onOpenChange(false);
      router.push(`/w/${workspaceSlug}/wiki/${spaceKey}/${result.data.id}/edit`);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("pageTitle")}</DialogTitle>
            <DialogDescription>{spaces?.length === 0 ? t("noSpaces") : t("pageDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-page-space">{t("space")}</Label>
            <select
              id="create-page-space"
              value={spaceKey}
              disabled={busy || !spaces?.length}
              onChange={(event) => setSpaceKey(event.target.value)}
              className="h-8 rounded-lg border border-border bg-card px-2 text-sm"
            >
              {(spaces ?? []).map((space) => (
                <option key={space.key} value={space.key}>
                  {space.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-page-title">{t("titleLabel")}</Label>
            <Input id="create-page-title" autoFocus maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={busy || !title.trim() || !spaceKey}>
              {t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
