"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StatusKey } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { IssueChip } from "./issue-chip";

export type IssueRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";
export type LinkedIssue = { id: string; projectKey: string; number: number; title: string; status: StatusKey };
export type LinkGroup = { relation: IssueRelation; issues: LinkedIssue[] };

type LinkedIssuesProps = {
  groups: LinkGroup[];
  onAdd?: () => void;
  onOpen?: (issue: LinkedIssue) => void;
  className?: string;
};

/** Linked issues grouped by relation, with a "Link issue" action. */
function LinkedIssues({ groups, onAdd, onOpen, className }: LinkedIssuesProps) {
  return (
    <section data-slot="linked-issues" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Linked issues</h3>
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
          <Plus className="size-4" /> Link issue
        </Button>
      </div>
      {groups.length === 0 ? <p className="text-sm text-muted-foreground">No linked issues.</p> : null}
      {groups.map((group) => (
        <div key={group.relation} className="grid grid-cols-[100px_minmax(0,1fr)] gap-2 py-0.5">
          <span className="pt-1 text-xs text-muted-foreground">{group.relation}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {group.issues.map((issue) => (
              <IssueChip
                key={issue.id}
                projectKey={issue.projectKey}
                number={issue.number}
                title={issue.title}
                status={issue.status}
                onClick={onOpen ? () => onOpen(issue) : undefined}
              />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export { LinkedIssues };
