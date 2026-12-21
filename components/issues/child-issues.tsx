"use client";

import { useTranslations } from "next-intl";
import { SummaryList } from "@/components/disclosure/summary-list";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { IssuePerson } from "./pickers/types";

export type ChildIssue = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  type: string;
  typeName: string;
  typeColor: string;
  points?: number;
  assignee?: IssuePerson;
};

type ChildIssuesProps = {
  issues: ChildIssue[];
  onOpen?: (issue: ChildIssue) => void;
  className?: string;
};

/** Child issue list with a done/total progress bar. The section header owns the title and the create form. */
function ChildIssues({ issues, onOpen, className }: ChildIssuesProps) {
  const t = useTranslations("issues");
  const done = issues.filter((issue) => issue.category === "done").length;
  // Empty means hidden: the section's inline create row is the way to the first child.
  if (issues.length === 0) return null;
  return (
    <div data-slot="child-issues" className={cn("flex flex-col gap-2", className)}>
      <Progress value={done} max={Math.max(issues.length, 1)} aria-label={t("childProgressAria", { done, total: issues.length })} />
      <SummaryList
        items={issues}
        getKey={(issue) => issue.id}
        renderItem={(issue) => (
          <button
            type="button"
            onClick={() => onOpen?.(issue)}
            className="flex flex-wrap w-full items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 rounded-md px-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
            <IssueKey projectKey={issue.projectKey} number={issue.number} className="mr-auto sm:mr-0" />
            <span className="order-last line-clamp-2 basis-full break-words pl-4 sm:pl-0 sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate text-sm">
              {issue.title}
            </span>
            <StatusLozenge category={issue.category} label={issue.statusName} />
            {issue.points !== undefined ? <span className="font-mono text-xs text-muted-foreground">{issue.points}</span> : null}
            {issue.assignee ? (
              <UserAvatar id={issue.assignee.id} name={issue.assignee.name} src={issue.assignee.avatarUrl} className="size-5" />
            ) : null}
          </button>
        )}
      />
    </div>
  );
}

export { ChildIssues };
