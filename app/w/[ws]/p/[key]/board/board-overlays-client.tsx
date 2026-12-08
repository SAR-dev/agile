"use client";

import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssueSheet } from "@/components/issues/issue-sheet";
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
