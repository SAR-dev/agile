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
    if (!result.ok) return toast.error(result.error.message);
    toast.success(t("planned", { name: result.data.name }));
    router.refresh();
  };
  return (
    <StartSprintDialog
      title={t("createSprint")}
      trigger={
        <Button type="button">
          <Plus className="size-4" /> {t("createSprint")}
        </Button>
      }
      onStart={(data) => void create(data)}
    />
  );
}

/** Row actions: start, edit and delete a planned sprint; open the board for an active one. */
export function SprintRowActions({ workspaceId, projectKey, sprint }: { workspaceId: string; projectKey: string; sprint: SprintRow }) {
  const router = useRouter();
  const t = useTranslations("sprints");
  const terr = useTranslations("errors");
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (promise: Promise<{ ok: boolean; error?: { message: string } }>, success: string) => {
    setBusy(true);
    const result = await promise;
    setBusy(false);
    if (!result.ok) return toast.error(result.error?.message ?? terr("internal"));
    toast.success(success);
    router.refresh();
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
        onClick={() => void run(startSprintAction({ workspaceId, projectKey, sprintId: sprint.id }), t("started", { name: sprint.name }))}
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
        onStart={(data) => void run(updateSprintAction({ workspaceId, projectKey, sprintId: sprint.id, ...data }), t("updated"))}
      />
      <AlertDialog>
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
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void run(deleteSprintAction({ workspaceId, projectKey, sprintId: sprint.id }), t("deleted"))}>
              {t("deleteSprint")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
