"use client";

import { Plus } from "lucide-react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IssueKey, type IssueType, TypeDot } from "@/components/ui/issue-meta";
import { type StatusKey, StatusLozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { cn, formatIssueKey } from "@/lib/utils";
import type { IssuePerson } from "./pickers";

export type ChildIssue = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: StatusKey;
  type: IssueType;
  points?: number;
  assignee?: IssuePerson;
};

type ChildIssuesProps = {
  issues: ChildIssue[];
  onAdd?: () => void;
  onOpen?: (issue: ChildIssue) => void;
  className?: string;
};

/** Child issue list with a done/total progress bar and an "Add child" action. */
function ChildIssues({ issues, onAdd, onOpen, className }: ChildIssuesProps) {
  const done = issues.filter((issue) => issue.status === "done").length;
  // An empty section should say nothing and offer one action, not fill the page.
  if (issues.length === 0) {
    return (
      <section data-slot="child-issues" className={cn("flex flex-col gap-2", className)}>
        <div className="flex h-8 items-center gap-2 rounded-md border border-dashed border-border px-2 text-xs text-muted-foreground">
          <span className="flex-1">No child issues</span>
          <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
            <Plus className="size-3.5" /> Add
          </Button>
        </div>
      </section>
    );
  }
  return (
    <section data-slot="child-issues" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Child issues</h3>
        <span className="text-xs text-muted-foreground">
          {done}/{issues.length} done
        </span>
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
          <Plus className="size-4" /> Add child
        </Button>
      </div>
      <Progress value={done} max={Math.max(issues.length, 1)} aria-label={`${done} of ${issues.length} child issues done`} />
      <div className="flex flex-col">
        {issues.map((issue) => (
          <button
            key={issue.id}
            type="button"
            aria-label={`Open ${formatIssueKey(issue.projectKey, issue.number)}: ${issue.title}`}
            onClick={() => onOpen?.(issue)}
            className="flex h-8 items-center gap-2 rounded-md px-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <TypeDot type={issue.type} />
            <IssueKey projectKey={issue.projectKey} number={issue.number} />
            <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
            <StatusLozenge status={issue.status} />
            {issue.points !== undefined ? <span className="font-mono text-xs text-muted-foreground">{issue.points}</span> : null}
            {issue.assignee ? (
              <UserAvatar id={issue.assignee.id} name={issue.assignee.name} src={issue.assignee.avatarUrl} className="size-5" />
            ) : null}
          </button>
        ))}
      </div>
    </section>
  );
}

export { ChildIssues };
