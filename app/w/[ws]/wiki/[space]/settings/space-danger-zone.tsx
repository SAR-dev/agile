"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveSpaceAction, restoreSpaceAction } from "@/app/actions/wiki-spaces";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { SECTION_TITLE } from "./space-settings-shared";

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
    <section className="flex flex-col gap-3">
      <h2 className={SECTION_TITLE}>{t("dangerZone")}</h2>
      {props.archived ? (
        <Alert>
          <RotateCcw className="size-4" aria-hidden="true" />
          <AlertTitle>{t("archivedTitle")}</AlertTitle>
          <AlertDescription>
            {t("archivedBody")}
            <Button size="sm" className="mt-2" disabled={!canManage || restoring} onClick={() => void restoreSpace()}>
              {restoring ? t("restoring") : t("restoreSpace")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Alert variant="destructive">
          <AlertTitle>{t("archiveTitle")}</AlertTitle>
          <AlertDescription>
            {t("archiveBody")}
            <Button variant="destructive" size="sm" className="mt-2" disabled={!canManage} onClick={() => setArchiveOpen(true)}>
              {t("archiveSpace")}
            </Button>
          </AlertDescription>
        </Alert>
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
    </section>
  );
}
