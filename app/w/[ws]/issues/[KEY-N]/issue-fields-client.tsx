"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FieldRow } from "@/components/issues/field-row";
import {
  AssigneePicker,
  DueDatePicker,
  EstimatePicker,
  LabelsPicker,
  ParentPicker,
  PriorityPicker,
  SprintPicker,
  StatusPicker,
  TypePicker,
} from "@/components/issues/pickers";
import { WatcherAvatars } from "@/components/issues/watch-button";
import { UserAvatar } from "@/components/ui/avatar";
import { formatDate } from "@/lib/mock/api";
import type { Issue, Person, Sprint } from "@/lib/mock/types";

type Props = {
  issue: Issue;
  people: Person[];
  sprints: Sprint[];
  labels: { id: string; name: string }[];
  related: Issue[];
};

/** Right-hand editable field column shared by the full issue page and panel. */
export function IssueFieldsClient({ issue, people, sprints, labels, related }: Props) {
  const [draft, setDraft] = useState<Issue>(issue);
  const change = (field: string, value: unknown) => {
    setDraft((prev) => ({ ...prev, [field]: value }) as Issue);
    toast.success(`Updated ${field}`);
  };

  return (
    <aside data-slot="issue-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
      <h2 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground">Details</h2>
      <FieldRow label="Status">
        <StatusPicker value={draft.status} onValueChange={(value) => change("status", value)} />
      </FieldRow>
      <FieldRow label="Assignee">
        <AssigneePicker
          users={people}
          value={draft.assignee?.id ?? ""}
          onValueChange={(value) =>
            change(
              "assignee",
              people.find((person) => person.id === value),
            )
          }
        />
      </FieldRow>
      <FieldRow label="Reporter" inset>
        <span className="flex min-w-0 items-center gap-1.5 text-sm">
          <UserAvatar id={draft.reporter.id} name={draft.reporter.name} className="size-5" />
          <span className="truncate">{draft.reporter.name}</span>
        </span>
      </FieldRow>
      <FieldRow label="Priority">
        <PriorityPicker value={draft.priority} onValueChange={(value) => change("priority", value)} />
      </FieldRow>
      <FieldRow label="Type">
        <TypePicker value={draft.type} onValueChange={(value) => change("type", value)} />
      </FieldRow>
      <FieldRow label="Sprint">
        <SprintPicker
          sprints={sprints.map((sprint) => ({ id: sprint.id, name: sprint.name, state: sprint.state }))}
          value={draft.sprintId ?? ""}
          onValueChange={(value) => change("sprintId", value)}
        />
      </FieldRow>
      <FieldRow label="Estimate">
        <EstimatePicker value={draft.points} onValueChange={(value) => change("points", value)} />
      </FieldRow>
      <FieldRow label="Labels">
        <LabelsPicker labels={labels} value={draft.labels} onValueChange={(value) => change("labels", value)} />
      </FieldRow>
      <FieldRow label="Due date">
        <DueDatePicker value={draft.dueDate ?? ""} onValueChange={(value) => change("dueDate", value)} />
      </FieldRow>
      <FieldRow label="Parent">
        <ParentPicker
          parents={related
            .slice(0, 3)
            .map((item) => ({ id: item.id, projectKey: item.projectKey, number: item.number, title: item.title }))}
          value=""
          onValueChange={(value) => change("parent", value)}
        />
      </FieldRow>
      <FieldRow label="Watchers" inset>
        <WatcherAvatars watchers={people.slice(0, 3)} />
        <span className="text-xs text-muted-foreground">{people.length}</span>
      </FieldRow>
      <FieldRow label="Created" inset>
        <span className="text-xs text-muted-foreground">{formatDate(draft.createdAt)}</span>
      </FieldRow>
      <FieldRow label="Updated" inset>
        <span className="text-xs text-muted-foreground">{formatDate(draft.updatedAt)}</span>
      </FieldRow>
      <FieldRow label="Resolved" inset>
        <span className="text-xs text-muted-foreground">{draft.status === "done" ? formatDate(draft.updatedAt) : "—"}</span>
      </FieldRow>
    </aside>
  );
}
