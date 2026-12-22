"use client";

import { SprintActions } from "@/components/board/sprint-actions";
import { useHasUnsavedWork } from "@/lib/navigation/leave-guard";

type SprintOption = { id: string; name: string; state: "planned" | "active" | "completed" };

/** Backlog header actions: the same sprint cycle the board offers. */
export function BacklogActions({
  workspaceId,
  projectKey,
  sprints,
  incompleteCount,
}: {
  workspaceId: string;
  projectKey: string;
  sprints: SprintOption[];
  incompleteCount: number;
}) {
  // A sprint must not start or close under moves that have not been submitted.
  const locked = useHasUnsavedWork();
  return (
    <SprintActions locked={locked} workspaceId={workspaceId} projectKey={projectKey} sprints={sprints} incompleteCount={incompleteCount} />
  );
}
