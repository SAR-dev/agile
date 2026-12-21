"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { SummaryList } from "@/components/disclosure/summary-list";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { cn, formatIssueKey } from "@/lib/utils";

export type IssueRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";
export type LinkedIssue = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  type?: string;
  typeName?: string;
  typeColor?: string;
};
export type LinkGroup = { relation: IssueRelation; issues: LinkedIssue[] };

const RELATION_KEYS: Record<
  IssueRelation,
  | "issueRelation.blocks"
  | "issueRelation.isBlockedBy"
  | "issueRelation.relatesTo"
  | "issueRelation.duplicates"
  | "issueRelation.isDuplicatedBy"
> = {
  blocks: "issueRelation.blocks",
  "is blocked by": "issueRelation.isBlockedBy",
  "relates to": "issueRelation.relatesTo",
  duplicates: "issueRelation.duplicates",
  "is duplicated by": "issueRelation.isDuplicatedBy",
};

type LinkedIssuesProps = {
  groups: LinkGroup[];
  onOpen?: (issue: LinkedIssue) => void;
  onRemove?: (issue: LinkedIssue, relation: IssueRelation) => void | Promise<void>;
  className?: string;
};

/** Linked issues grouped by relation. The section header owns the title and the link form. */
function LinkedIssues({ groups, onOpen, onRemove, className }: LinkedIssuesProps) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const [removingId, setRemovingId] = React.useState<string | null>(null);

  const remove = async (issue: LinkedIssue, relation: IssueRelation) => {
    if (removingId) return;
    setRemovingId(issue.id);
    try {
      await onRemove?.(issue, relation);
    } finally {
      setRemovingId(null);
    }
  };
  // Empty means hidden: the section's inline link form is the way to the first link.
  if (groups.length === 0) return null;
  return (
    <div data-slot="linked-issues" className={cn("flex flex-col gap-2", className)}>
      {groups.map((group) => (
        <div key={group.relation} className="flex min-w-0 flex-col">
          <span className="px-1 text-[11px] font-medium text-muted-foreground">{te(RELATION_KEYS[group.relation])}</span>
          <SummaryList
            items={group.issues}
            getKey={(issue) => issue.id}
            // Show by exception: an open blocker stays visible even when the group is collapsed.
            keepVisible={(issue) => group.relation === "is blocked by" && issue.category !== "done"}
            renderItem={(issue) => (
              <div className="flex items-start gap-1 sm:items-center">
                <button
                  type="button"
                  disabled={!onOpen}
                  onClick={() => onOpen?.(issue)}
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1 py-1.5 text-left outline-none enabled:hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/30 sm:h-8 sm:flex-nowrap sm:py-0"
                >
                  <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                  <IssueKey projectKey={issue.projectKey} number={issue.number} className="mr-auto sm:mr-0" />
                  <span className="order-last line-clamp-2 basis-full pl-4 text-sm break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate sm:pl-0">
                    {issue.title}
                  </span>
                  <StatusLozenge category={issue.category} label={issue.statusName} />
                </button>
                {onRemove ? (
                  <button
                    type="button"
                    disabled={removingId === issue.id}
                    aria-busy={removingId === issue.id || undefined}
                    aria-label={t("removeLinkTo", { key: formatIssueKey(issue.projectKey, issue.number) })}
                    onClick={() => void remove(issue, group.relation)}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
            )}
          />
        </div>
      ))}
    </div>
  );
}

export { LinkedIssues, RELATION_KEYS };
