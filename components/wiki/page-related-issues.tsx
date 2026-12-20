"use client";

import { CircleDot, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { SummaryList } from "@/components/disclosure/summary-list";
import { Button } from "@/components/ui/button";
import { StatusLozenge } from "@/components/ui/lozenge";
import { IssueChip } from "@/components/wiki/editor-nodes";
import { PageMetaRow } from "@/components/wiki/page-meta-row";
import type { RelatedIssue } from "@/lib/wiki/types";

/** Issues linked to a page: a count and the first three as compact chips. Hidden while there are none. */
export function PageRelatedIssues({
  issues,
  canAdd,
  adding,
  onAdd,
}: {
  issues: RelatedIssue[];
  canAdd: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  const t = useTranslations("wikiPage");
  if (issues.length === 0) return null;
  return (
    <PageMetaRow
      icon={CircleDot}
      title={t("relatedIssues")}
      count={issues.length}
      action={
        canAdd ? (
          <Button size="sm" variant="ghost" disabled={adding} onClick={onAdd} className="pointer-coarse:h-11">
            <Plus className="size-4" /> {t("addRelatedIssue")}
          </Button>
        ) : null
      }
    >
      <SummaryList
        items={issues}
        getKey={(issue) => issue.key}
        variant="more"
        renderItems={(visible) => (
          <ul className="flex flex-wrap items-center gap-1.5">
            {visible.map((issue) => (
              <li
                key={issue.key}
                className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pr-1 pl-2"
              >
                <IssueChip issueKey={issue.key} />
                <span className="max-w-[16rem] min-w-0 truncate text-xs">{issue.title}</span>
                <StatusLozenge category={issue.category} label={issue.statusName} />
              </li>
            ))}
          </ul>
        )}
      />
    </PageMetaRow>
  );
}
