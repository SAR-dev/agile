"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { createSprintAction, deleteSprintAction, startSprintAction, updateSprintAction } from "@/app/actions/sprints";
import { type SprintFormData, StartSprintDialog } from "@/components/board/start-sprint-dialog";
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

type SprintRow = {
  id: string;
  name: string;
  state: "planned" | "active" | "completed";
  startDate: string | null;
  endDate: string | null;
  goal: string | null;
};

/** Plans a sprint; it starts as `planned` and is started from its row. */
export function CreateSprintButton({ workspaceId, projectKey }: { workspaceId: string; projectKey: string }) {
  const router = useRouter();
  const t = useTranslations("sprints");
  const create = async (data: SprintFormData) => {
    const result = await createSprintAction({ workspaceId, projectKey, ...data });
    if (!result.ok) {
      if (!result.error.fields) toast.error(result.error.message);
      return { ok: false, fields: result.error.fields };
    }
    toast.success(t("planned", { name: result.data.name }));
    router.refresh();
    return { ok: true };
  };
  return (
    <StartSprintDialog
      title={t("createSprint")}
      trigger={
        <Button type="button">
          <Plus className="size-4" /> {t("createSprint")}
        </Button>
      }
      onStart={(data) => create(data)}
    />
  );
}

/** Row actions: start, edit and delete a planned sprint; open the board for an active one. */
export function SprintRowActions({ workspaceId, projectKey, sprint }: { workspaceId: string; projectKey: string; sprint: SprintRow }) {
  const router = useRouter();
  const t = useTranslations("sprints");
  const terr = useTranslations("errors");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (
    promise: Promise<{ ok: boolean; error?: { message: string; fields?: Record<string, string> } }>,
    success: string,
    /** Field errors are usually shown inline; row actions without a form must toast them. */
    options?: { toastFields?: boolean },
  ): Promise<{ ok: boolean; fields?: Record<string, string> }> => {
    if (busy) return { ok: false };
    setBusy(true);
    try {
      const result = await promise;
      if (!result.ok) {
        if (options?.toastFields || !result.error?.fields) toast.error(result.error?.message ?? terr("internal"));
        return { ok: false, fields: result.error?.fields };
      }
      toast.success(success);
      router.refresh();
      return { ok: true };
    } catch {
      toast.error(terr("unexpected"));
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  // Active and completed sprints are navigated to, not edited from this row.
  if (sprint.state !== "planned") return null;

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={() =>
          void run(startSprintAction({ workspaceId, projectKey, sprintId: sprint.id }), t("started", { name: sprint.name }), {
            toastFields: true,
          })
        }
      >
        {t("start")}
      </Button>
      <StartSprintDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title={t("editSprint")}
        submitLabel={t("saveChanges")}
        defaultName={sprint.name}
        defaultStartDate={sprint.startDate ?? undefined}
        defaultEndDate={sprint.endDate ?? undefined}
        defaultGoal={sprint.goal ?? undefined}
        trigger={
          <Button type="button" variant="ghost" size="sm" disabled={busy}>
            {t("edit")}
          </Button>
        }
        onStart={(data) => run(updateSprintAction({ workspaceId, projectKey, sprintId: sprint.id, ...data }), t("updated"))}
      />
      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && busy) return;
          setDeleteOpen(open);
        }}
      >
        <AlertDialogTrigger asChild>
          <Button type="button" variant="ghost" size="sm" disabled={busy}>
            {t("delete")}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle", { name: sprint.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={(event) => {
                event.preventDefault();
                void run(deleteSprintAction({ workspaceId, projectKey, sprintId: sprint.id }), t("deleted")).then((result) => {
                  if (result.ok) setDeleteOpen(false);
                });
              }}
            >
              {t("deleteSprint")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
