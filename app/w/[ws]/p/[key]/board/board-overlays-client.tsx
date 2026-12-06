"use client";

import { toast } from "sonner";
import { CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";
import { CreateIssueDialog, type NewIssueDraft } from "@/components/issues/create-issue-dialog";
import { IssuePanel, type PanelIssue } from "@/components/issues/issue-panel";
import { Button } from "@/components/ui/button";
import type { StatusKey } from "@/components/ui/lozenge";
import { formatDate, formatDateTime } from "@/lib/mock/api";
import type { Issue, Person } from "@/lib/mock/types";

type Props = {
  createStatus: StatusKey | null;
  onCreate: (draft: NewIssueDraft) => void;
  onCloseCreate: () => void;
  selectedIssue: Issue | null;
  watching: boolean;
  currentUser: Person;
  onCloseIssue: () => void;
  onTitleChange: (title: string) => void;
  onFieldChange: (field: string, value: unknown) => void;
  onWatchToggle: (watching: boolean) => void;
};

function toPanel(issue: Issue, watching: boolean, currentUser: Person): PanelIssue {
  return {
    projectKey: issue.projectKey,
    number: issue.number,
    title: issue.title,
    description: issue.description,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    assigneeId: issue.assignee?.id,
    reporter: { id: issue.reporter.id, name: issue.reporter.name },
    sprintId: issue.sprintId,
    estimate: issue.points,
    labelIds: issue.labels,
    dueDate: issue.dueDate,
    blockedBy: issue.blocked ? 1 : 0,
    watching,
    watchers: [
      { id: currentUser.id, name: currentUser.name },
      { id: issue.reporter.id, name: issue.reporter.name },
    ],
    createdAt: formatDate(issue.createdAt),
    updatedAt: formatDateTime(issue.updatedAt),
  };
}

/** Create dialog and issue side panel share the board's local issue state. */
export function BoardOverlays({
  createStatus,
  onCreate,
  onCloseCreate,
  selectedIssue,
  watching,
  currentUser,
  onCloseIssue,
  onTitleChange,
  onFieldChange,
  onWatchToggle,
}: Props) {
  return (
    <>
      <CreateIssueDialog open={createStatus !== null} onOpenChange={(open) => (open ? undefined : onCloseCreate())} onCreate={onCreate} />
      {selectedIssue ? (
        <IssuePanel
          issue={toPanel(selectedIssue, watching, currentUser)}
          open
          onOpenChange={(open) => (open ? undefined : onCloseIssue())}
          onTitleChange={onTitleChange}
          onFieldChange={onFieldChange}
          onWatchToggle={onWatchToggle}
          onBlockedOpen={() => toast.info("This issue has an open blocker")}
        />
      ) : null}
    </>
  );
}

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
