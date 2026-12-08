"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StatusKey } from "@/components/ui/lozenge";
import { cn, formatIssueKey } from "@/lib/utils";
import { IssueChip } from "./issue-chip";

export type IssueRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";
export type LinkedIssue = { id: string; projectKey: string; number: number; title: string; status: StatusKey };
export type LinkGroup = { relation: IssueRelation; issues: LinkedIssue[] };

type LinkedIssuesProps = {
  groups: LinkGroup[];
  onAdd?: () => void;
  onOpen?: (issue: LinkedIssue) => void;
  onRemove?: (issue: LinkedIssue, relation: IssueRelation) => void;
  className?: string;
};

/** Linked issues grouped by relation, with a "Link issue" action. */
function LinkedIssues({ groups, onAdd, onOpen, onRemove, className }: LinkedIssuesProps) {
  // An empty section should say nothing and offer one action, not fill the page.
  if (groups.length === 0) {
    return (
      <section data-slot="linked-issues" className={cn("flex flex-col gap-2", className)}>
        <div className="flex h-8 items-center gap-2 rounded-md border border-dashed border-border px-2 text-xs text-muted-foreground">
          <span className="flex-1">No linked issues</span>
          <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
            <Plus className="size-3.5" /> Link
          </Button>
        </div>
      </section>
    );
  }
  return (
    <section data-slot="linked-issues" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Linked issues</h3>
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
          <Plus className="size-4" /> Link issue
        </Button>
      </div>
      {groups.map((group) => (
        <div key={group.relation} className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-0.5">
          <span className="pt-1 text-xs text-muted-foreground">{group.relation}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {group.issues.map((issue) => (
              <span key={issue.id} className="inline-flex items-center gap-0.5">
                <IssueChip
                  projectKey={issue.projectKey}
                  number={issue.number}
                  title={issue.title}
                  status={issue.status}
                  onClick={onOpen ? () => onOpen(issue) : undefined}
                />
                {onRemove ? (
                  <button
                    type="button"
                    aria-label={`Remove link to ${formatIssueKey(issue.projectKey, issue.number)}`}
                    onClick={() => onRemove(issue, group.relation)}
                    className="flex size-5 items-center justify-center rounded text-muted-foreground outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring/30"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export { LinkedIssues };
