"use client";

import { toast } from "sonner";
import { CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { Button } from "@/components/ui/button";

/** Backlog header actions: create/start sprints and complete the active one. */
export function BacklogActions({ activeSprintName, incompleteCount }: { activeSprintName: string | null; incompleteCount: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StartSprintDialog
        trigger={
          <Button type="button" variant="secondary">
            Create sprint
          </Button>
        }
        onStart={({ name }) => toast.success(`${name} created`)}
      />
      {activeSprintName ? (
        <CompleteSprintDialog
          sprintName={activeSprintName}
          incompleteCount={incompleteCount}
          onComplete={(destination) => toast.success(`Unfinished issues moved to ${destination.replace("_", " ")}.`)}
        />
      ) : null}
    </div>
  );
}
