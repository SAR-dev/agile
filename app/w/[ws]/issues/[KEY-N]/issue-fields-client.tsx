"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addIssueLabelAction, removeIssueLabelAction, setIssueStatusAction, updateIssueAction } from "@/app/actions/issues";
import { FieldRow } from "@/components/issues/field-row";
import {
  AssigneePicker,
  DueDatePicker,
  EstimatePicker,
  type IssuePerson,
  type LabelOption,
  LabelsPicker,
  type ParentOption,
  ParentPicker,
  PriorityPicker,
  type SprintOption,
  SprintPicker,
  StatusPicker,
  TypePicker,
  toIssueType,
  toPriority,
  toStatus,
} from "@/components/issues/pickers";
import { WatcherAvatars } from "@/components/issues/watch-button";
import { UserAvatar } from "@/components/ui/avatar";
import type { ActionResult } from "@/lib/action-result";
import { formatDate } from "@/lib/format/date";
import type { IssueDetail } from "@/lib/issues/service";
import { formatIssueKey } from "@/lib/utils";

type Props = {
  workspaceId: string;
  issue: IssueDetail;
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  parents: ParentOption[];
};

/** Right-hand editable field column shared by the full issue page and panel. */
export function IssueFieldsClient({ workspaceId, issue, people, sprints, labels, parents }: Props) {
  const router = useRouter();
  const key = formatIssueKey(issue.projectKey, issue.number);
  const labelIds = issue.labels.map((label) => label.id);
  const parentId = parents.find((parent) => formatIssueKey(parent.projectKey, parent.number) === issue.parentKey)?.id ?? "";
  const sprintId = sprints.find((sprint) => sprint.name === issue.sprintName)?.id ?? "";
  const createdAt = issue.events.find((event) => event.type === "created")?.createdAt;
  const done = (result: ActionResult<unknown>, message: string) => {
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(message);
    router.refresh();
  };
  const change = (field: string, value: unknown) => {
    void updateIssueAction({ workspaceId, key, [field]: value }).then((result) => done(result, "Field updated"));
  };
  const changeLabels = (next: string[]) => {
    const removed = labelIds.filter((id) => !next.includes(id));
    const added = next.filter((id) => !labelIds.includes(id));
    void Promise.all([
      ...removed.map((labelId) => removeIssueLabelAction({ workspaceId, key, labelId })),
      ...added.map((labelId) => addIssueLabelAction({ workspaceId, key, labelId })),
    ]).then((results) => {
      const failed = results.find((result) => !result.ok);
      if (failed && !failed.ok) {
        toast.error(failed.error.message);
        return;
      }
      toast.success("Labels updated");
      router.refresh();
    });
  };

  return (
    <aside data-slot="issue-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
      <h2 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground">Details</h2>
      <FieldRow label="Status">
        <StatusPicker
          value={toStatus(issue.status)}
          onValueChange={(value) =>
            void setIssueStatusAction({ workspaceId, key, status: value }).then((result) => done(result, "Status updated"))
          }
        />
      </FieldRow>
      <FieldRow label="Assignee">
        <AssigneePicker users={people} value={issue.assignee?.id ?? ""} onValueChange={(value) => change("assigneeId", value || null)} />
      </FieldRow>
      <FieldRow label="Reporter" inset>
        <span className="flex min-w-0 items-center gap-1.5 text-sm">
          <UserAvatar id={issue.reporter.id} name={issue.reporter.name} className="size-5" />
          <span className="truncate">{issue.reporter.name}</span>
        </span>
      </FieldRow>
      <FieldRow label="Priority">
        <PriorityPicker value={toPriority(issue.priority)} onValueChange={(value) => change("priority", value)} />
      </FieldRow>
      <FieldRow label="Type">
        <TypePicker value={toIssueType(issue.type)} onValueChange={(value) => change("type", value)} />
      </FieldRow>
      <FieldRow label="Sprint">
        <SprintPicker sprints={sprints} value={sprintId} onValueChange={(value) => change("sprintId", value || null)} />
      </FieldRow>
      <FieldRow label="Estimate">
        <EstimatePicker value={issue.points ?? 0} onValueChange={(value) => change("estimate", value)} />
      </FieldRow>
      <FieldRow label="Labels">
        <LabelsPicker labels={labels} value={labelIds} onValueChange={changeLabels} />
      </FieldRow>
      <FieldRow label="Due date">
        <DueDatePicker value={issue.dueDate ?? ""} onValueChange={(value) => change("dueDate", value || null)} />
      </FieldRow>
      <FieldRow label="Parent">
        <ParentPicker parents={parents} value={parentId} onValueChange={(value) => change("parentId", value || null)} />
      </FieldRow>
      <FieldRow label="Watchers" inset>
        <WatcherAvatars watchers={issue.watchers} />
        <span className="text-xs text-muted-foreground">{issue.watchers.length}</span>
      </FieldRow>
      <FieldRow label="Created" inset>
        <span className="text-xs text-muted-foreground">{createdAt ? formatDate(createdAt) : "—"}</span>
      </FieldRow>
      <FieldRow label="Updated" inset>
        <span className="text-xs text-muted-foreground">{formatDate(issue.updatedAt)}</span>
      </FieldRow>
      <FieldRow label="Resolved" inset>
        <span className="text-xs text-muted-foreground">{issue.status === "done" ? formatDate(issue.updatedAt) : "—"}</span>
      </FieldRow>
    </aside>
  );
}
