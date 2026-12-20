"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { SummaryList } from "@/components/disclosure/summary-list";
import { Button } from "@/components/ui/button";
import type { StatusCategory } from "@/components/ui/lozenge";
import { cn, formatIssueKey } from "@/lib/utils";
import { IssueChip } from "./issue-chip";

export type IssueRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";
export type LinkedIssue = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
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
  onAdd?: () => void;
  onOpen?: (issue: LinkedIssue) => void;
  onRemove?: (issue: LinkedIssue, relation: IssueRelation) => void | Promise<void>;
  className?: string;
};

/** Linked issues grouped by relation, with a "Link issue" action. */
function LinkedIssues({ groups, onAdd, onOpen, onRemove, className }: LinkedIssuesProps) {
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
  // Empty means hidden: the page-level Add menu is the way to the first link.
  if (groups.length === 0) return null;
  return (
    <section data-slot="linked-issues" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{t("linkedIssues")}</h3>
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
          <Plus className="size-4" /> {t("linkIssue")}
        </Button>
      </div>
      {groups.map((group) => (
        <div key={group.relation} className="grid grid-cols-[84px_minmax(0,1fr)] gap-2 py-0.5 sm:grid-cols-[100px_minmax(0,1fr)]">
          <span className="pt-1 text-xs text-muted-foreground">{te(RELATION_KEYS[group.relation])}</span>
          <SummaryList
            items={group.issues}
            getKey={(issue) => issue.id}
            variant="more"
            // Show by exception: an open blocker stays visible even when the group is collapsed.
            keepVisible={(issue) => group.relation === "is blocked by" && issue.category !== "done"}
            renderItems={(visible) => (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {visible.map((issue) => (
                  <span key={issue.id} className="inline-flex max-w-full min-w-0 items-center gap-0.5">
                    <IssueChip
                      projectKey={issue.projectKey}
                      number={issue.number}
                      title={issue.title}
                      category={issue.category}
                      statusName={issue.statusName}
                      onClick={onOpen ? () => onOpen(issue) : undefined}
                    />
                    {onRemove ? (
                      <button
                        type="button"
                        disabled={removingId === issue.id}
                        aria-busy={removingId === issue.id || undefined}
                        aria-label={t("removeLinkTo", { key: formatIssueKey(issue.projectKey, issue.number) })}
                        onClick={() => void remove(issue, group.relation)}
                        className="flex min-h-6 min-w-6 items-center justify-center rounded text-muted-foreground outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>
            )}
          />
        </div>
      ))}
    </section>
  );
}

export { LinkedIssues, RELATION_KEYS };
