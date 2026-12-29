"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveProjectAction, restoreProjectAction } from "@/app/actions/projects";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PROJECT_ICONS_CHANGED } from "@/lib/projects/icons";

/**
 * Project settings → Danger zone: archive the project behind a confirmation.
 * Split from project-settings-client.tsx to keep that file under the size ratchet.
 */
export function ArchiveProjectSection({
  workspaceId,
  projectKey,
  projectName,
  canArchive,
  archived = false,
}: {
  workspaceId: string;
  projectKey: string;
  projectName: string;
  canArchive: boolean;
  archived?: boolean;
}) {
  const t = useTranslations("projectSettings");
  const [pending, setPending] = React.useState(false);

  const restore = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await restoreProjectAction({ workspaceId, key: projectKey });
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success(t("projectRestored"));
        window.dispatchEvent(new Event(PROJECT_ICONS_CHANGED));
      }
    } finally {
      setPending(false);
    }
  };

  const archive = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await archiveProjectAction({ workspaceId, key: projectKey });
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success(t("projectArchived"));
        window.dispatchEvent(new Event(PROJECT_ICONS_CHANGED));
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="flex max-w-2xl flex-col gap-2 rounded-lg border border-destructive/40 bg-card p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <AlertTriangle className="size-4 text-destructive" /> {t("dangerZone")}
      </h2>
      <p className="text-xs text-muted-foreground">{t("archiveDescription")}</p>
      {archived && canArchive ? (
        <Button type="button" disabled={pending} className="w-fit" onClick={() => void restore()}>
          <RotateCcw className="mr-2 size-4" /> {t("restoreProject")}
        </Button>
      ) : !archived && canArchive ? (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="destructive" className="w-fit">
              {t("archiveProject")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("archiveTitle", { name: projectName })}</AlertDialogTitle>
              <AlertDialogDescription>{t("archiveBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={pending}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={archive}
              >
                {t("archive")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <p className="text-xs text-muted-foreground">{t("onlyOwnersArchive")}</p>
      )}
    </section>
  );
}
