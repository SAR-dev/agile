"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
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
  const create = async (data: SprintFormData) => {
    const result = await createSprintAction({ workspaceId, projectKey, ...data });
    if (!result.ok) return toast.error(result.error.message);
    toast.success(`${result.data.name} planned`);
    router.refresh();
  };
  return (
    <StartSprintDialog
      title="Create sprint"
      trigger={
        <Button type="button">
          <Plus className="size-4" /> Create sprint
        </Button>
      }
      onStart={(data) => void create(data)}
    />
  );
}

/** Row actions: start, edit and delete a planned sprint; open the board for an active one. */
export function SprintRowActions({ workspaceId, projectKey, sprint }: { workspaceId: string; projectKey: string; sprint: SprintRow }) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (promise: Promise<{ ok: boolean; error?: { message: string } }>, success: string) => {
    setBusy(true);
    const result = await promise;
    setBusy(false);
    if (!result.ok) return toast.error(result.error?.message ?? "Something went wrong");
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
        onClick={() => void run(startSprintAction({ workspaceId, projectKey, sprintId: sprint.id }), `${sprint.name} started`)}
      >
        Start
      </Button>
      <StartSprintDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit sprint"
        submitLabel="Save changes"
        defaultName={sprint.name}
        defaultStartDate={sprint.startDate ?? undefined}
        defaultEndDate={sprint.endDate ?? undefined}
        defaultGoal={sprint.goal ?? undefined}
        trigger={
          <Button type="button" variant="ghost" size="sm" disabled={busy}>
            Edit
          </Button>
        }
        onStart={(data) => void run(updateSprintAction({ workspaceId, projectKey, sprintId: sprint.id, ...data }), "Sprint updated")}
      />
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="ghost" size="sm" disabled={busy}>
            Delete
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {sprint.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Only a sprint that has not started can be deleted. Its issues stay where they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void run(deleteSprintAction({ workspaceId, projectKey, sprintId: sprint.id }), "Sprint deleted")}
            >
              Delete sprint
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
