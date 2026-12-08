"use client";

import { SprintActions } from "@/components/board/sprint-actions";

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
  return <SprintActions workspaceId={workspaceId} projectKey={projectKey} sprints={sprints} incompleteCount={incompleteCount} />;
}
