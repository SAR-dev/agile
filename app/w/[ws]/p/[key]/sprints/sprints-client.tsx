"use client";

import { MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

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

/** Row actions: Start stays visible for a planned sprint; everything else is in the row menu. */
export function SprintRowActions({
  workspaceId,
  workspaceSlug,
  projectKey,
  sprint,
}: {
  workspaceId: string;
  workspaceSlug: string;
  projectKey: string;
  sprint: SprintRow;
}) {
  const router = useRouter();
  const t = useTranslations("sprints");
  const nav = useTranslations("nav");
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

  const planned = sprint.state === "planned";
  const sprintBase = `/w/${workspaceSlug}/p/${projectKey}`;

  return (
    <div className="flex items-center justify-end gap-1">
      {planned ? (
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
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" disabled={busy} aria-label={t("actionsFor", { name: sprint.name })}>
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {sprint.state !== "completed" ? (
            <DropdownMenuItem asChild>
              <Link href={`${sprintBase}/${planned ? "backlog" : "board"}`}>{planned ? t("plan") : nav("board")}</Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild>
            <Link href={`${sprintBase}/sprints/${sprint.id}`}>{t("report")}</Link>
          </DropdownMenuItem>
          {planned ? (
            <>
              <DropdownMenuItem onSelect={() => setEditOpen(true)}>{t("edit")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDeleteOpen(true)}>{t("delete")}</DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {editOpen ? (
        <StartSprintDialog
          open
          onOpenChange={setEditOpen}
          trigger={null}
          title={t("editSprint")}
          submitLabel={t("saveChanges")}
          defaultName={sprint.name}
          defaultStartDate={sprint.startDate ?? undefined}
          defaultEndDate={sprint.endDate ?? undefined}
          defaultGoal={sprint.goal ?? undefined}
          onStart={(data) => run(updateSprintAction({ workspaceId, projectKey, sprintId: sprint.id, ...data }), t("updated"))}
        />
      ) : null}
      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && busy) return;
          setDeleteOpen(open);
        }}
      >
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
