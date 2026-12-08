"use client";

import { toast } from "sonner";
import { CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssueSheet } from "@/components/issues/issue-sheet";
import { Button } from "@/components/ui/button";
import type { StatusKey } from "@/components/ui/lozenge";

type Props = {
  workspaceId: string;
  projectKey: string;
  createStatus: StatusKey | null;
  onCloseCreate: () => void;
  selectedKey: string | null;
  onCloseIssue: () => void;
};

/** Create dialog and issue sheet share the board's selected-issue URL state. */
export function BoardOverlays({ workspaceId, projectKey, createStatus, onCloseCreate, selectedKey, onCloseIssue }: Props) {
  return (
    <>
      <CreateIssueDialog
        workspaceId={workspaceId}
        projectKey={projectKey}
        defaultStatus={createStatus ?? undefined}
        open={createStatus !== null}
        onOpenChange={(open) => {
          if (!open) onCloseCreate();
        }}
        trigger={<button type="button" className="sr-only" aria-label="Create issue" />}
      />
      <IssueSheet
        workspaceId={workspaceId}
        issueKey={selectedKey}
        open={selectedKey !== null}
        onOpenChange={(open) => {
          if (!open) onCloseIssue();
        }}
      />
    </>
  );
}

// Phase 8: sprint completion is toast-only until the sprint service lands.
export function CompleteSprintButton({
  sprintName,
  incompleteCount,
  disabled,
}: {
  sprintName: string;
  incompleteCount: number;
  disabled?: boolean;
}) {
  return (
    <CompleteSprintDialog
      sprintName={sprintName}
      incompleteCount={incompleteCount}
      trigger={
        <Button type="button" variant="secondary" disabled={disabled}>
          Complete sprint
        </Button>
      }
      onComplete={(destination) => toast.success(`Sprint completed. Unfinished issues moved to ${destination.replace("_", " ")}.`)}
    />
  );
}
