"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveSpaceAction, restoreSpaceAction } from "@/app/actions/wiki-spaces";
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
import { SettingsSection } from "./settings-section";

type SpaceDangerZoneProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  archived: boolean;
  canManage: boolean;
};

export function SpaceDangerZone(props: SpaceDangerZoneProps) {
  const { workspaceSlug, workspaceId, spaceKey, canManage } = props;
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const terr = useTranslations("errors");
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);

  const archiveSpace = async () => {
    setArchiving(true);
    try {
      const result = await archiveSpaceAction({ workspaceId, spaceKey });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setArchiveOpen(false);
      toast.success(t("spaceArchived"));
      router.push(`/w/${workspaceSlug}/wiki`);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setArchiving(false);
    }
  };

  const restoreSpace = async () => {
    setRestoring(true);
    try {
      const result = await restoreSpaceAction({ workspaceId, spaceKey });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(t("spaceRestored"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <SettingsSection id="settings-danger" title={t("dangerZone")} tone="danger">
      {props.archived ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-sm font-medium">{t("archivedTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("archivedBody")}</p>
          </div>
          <Button disabled={!canManage || restoring} onClick={() => void restoreSpace()}>
            <RotateCcw className="size-4" aria-hidden="true" /> {restoring ? t("restoring") : t("restoreSpace")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-sm font-medium">{t("archiveTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("archiveBody")}</p>
          </div>
          <Button variant="destructive" disabled={!canManage} onClick={() => setArchiveOpen(true)}>
            {t("archiveSpace")}
          </Button>
        </div>
      )}

      <AlertDialog
        open={archiveOpen}
        onOpenChange={(open) => {
          if (!open && archiving) return;
          setArchiveOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveDialogTitle", { name: props.spaceName })}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveDialogBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={archiving}
              onClick={(event) => {
                event.preventDefault();
                void archiveSpace();
              }}
            >
              {archiving ? t("archiving") : t("archiveSpace")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
