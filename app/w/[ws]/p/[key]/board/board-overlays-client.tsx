"use client";

import { toast } from "sonner";
import { CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssuePanel } from "@/components/issues/issue-panel";
import { Button } from "@/components/ui/button";
import type { StatusKey } from "@/components/ui/lozenge";
import type { IssueDetail } from "@/lib/issues/service";

type Props = {
  workspaceId: string;
  projectKey: string;
  createStatus: StatusKey | null;
  onCloseCreate: () => void;
  detail: IssueDetail | null;
  onCloseIssue: () => void;
};

/** Create dialog and issue side panel share the board's selected-issue URL state. */
export function BoardOverlays({ workspaceId, projectKey, createStatus, onCloseCreate, detail, onCloseIssue }: Props) {
  return (
    <>
      <CreateIssueDialog
        workspaceId={workspaceId}
        projectKey={projectKey}
        open={createStatus !== null}
        onOpenChange={(open) => {
          if (!open) onCloseCreate();
        }}
        trigger={<button type="button" className="sr-only" aria-label="Create issue" />}
      />
      {detail ? <IssuePanel issue={detail} workspaceId={workspaceId} onClose={onCloseIssue} /> : null}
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
