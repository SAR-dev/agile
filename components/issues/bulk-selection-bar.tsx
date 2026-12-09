"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { setIssueStatusAction, updateIssueAction } from "@/app/actions/issues";
import { BulkActionBar } from "@/components/issues/bulk-action-bar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatIssueKey } from "@/lib/utils";

type SelectedIssue = { id: string; projectKey: string; number: number };
type Person = { id: string; name: string };
type Status = "todo" | "in_progress" | "done";

const STATUSES: { value: Status; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

/** Multi-select toolbar: applies status and assignee changes to every selected issue. */
export function BulkSelectionBar({
  workspaceId,
  projectKey,
  selected,
  people,
  onClear,
}: {
  workspaceId: string;
  projectKey: string;
  selected: SelectedIssue[];
  people: Person[];
  onClear: () => void;
}) {
  const router = useRouter();
  const [statusOpen, setStatusOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const finish = (label: string, failures: number) => {
    if (failures > 0) toast.error(`${failures} of ${selected.length} issues could not be updated`);
    else toast.success(label);
    setStatusOpen(false);
    setAssignOpen(false);
    onClear();
    router.refresh();
  };

  const applyStatus = async (status: Status) => {
    setBusy(true);
    let failures = 0;
    for (const issue of selected) {
      const result = await setIssueStatusAction({
        workspaceId,
        projectKey,
        issueId: issue.id,
        id: issue.id,
        key: formatIssueKey(issue.projectKey, issue.number),
        status,
      });
      if (!result.ok) failures += 1;
    }
    setBusy(false);
    finish(`Status changed on ${selected.length - failures} issues`, failures);
  };

  const applyAssignee = async (assigneeId: string | null) => {
    setBusy(true);
    let failures = 0;
    for (const issue of selected) {
      const result = await updateIssueAction({
        workspaceId,
        key: formatIssueKey(issue.projectKey, issue.number),
        assigneeId,
      });
      if (!result.ok) failures += 1;
    }
    setBusy(false);
    finish(`Assignee changed on ${selected.length - failures} issues`, failures);
  };

  const matches = people.filter((person) => person.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 20);

  return (
    <>
      <BulkActionBar
        selectedCount={selected.length}
        onClear={onClear}
        onStatus={() => setStatusOpen(true)}
        onAssign={() => setAssignOpen(true)}
      />

      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Change status</DialogTitle>
            <DialogDescription>Applies to {selected.length} selected issues.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            {STATUSES.map((status) => (
              <Button key={status.value} type="button" variant="secondary" disabled={busy} onClick={() => void applyStatus(status.value)}>
                {status.label}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Change assignee</DialogTitle>
            <DialogDescription>Applies to {selected.length} selected issues.</DialogDescription>
          </DialogHeader>
          <Input aria-label="Search people" placeholder="Search people" value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => void applyAssignee(null)}>
              Unassigned
            </Button>
            {matches.map((person) => (
              <Button key={person.id} type="button" variant="secondary" disabled={busy} onClick={() => void applyAssignee(person.id)}>
                {person.name}
              </Button>
            ))}
          </div>
          <DialogFooter />
        </DialogContent>
      </Dialog>
    </>
  );
}
