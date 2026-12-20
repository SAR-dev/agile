"use client";

import { SummaryList } from "@/components/disclosure/summary-list";
import { InlineIssueSearch } from "@/components/issues/inline-issue-search";
import { StatusLozenge } from "@/components/ui/lozenge";
import { IssueChip } from "@/components/wiki/editor-nodes";
import type { LinkableIssue } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";
import type { RelatedIssue } from "@/lib/wiki/types";

/** Issues linked to a page: compact chips, plus an inline search for editors. The section header owns the title. */
export function PageRelatedIssues({
  workspaceId,
  issues,
  canAdd,
  adding,
  searchEnabled = true,
  onPick,
}: {
  workspaceId: string;
  issues: RelatedIssue[];
  canAdd: boolean;
  /** A link request is in flight. */
  adding: boolean;
  /** `false` while the section is folded, so a page nobody adds to never runs a search. */
  searchEnabled?: boolean;
  onPick: (issue: LinkableIssue) => void;
}) {
  const linkedKeys = new Set(issues.map((issue) => issue.key));
  return (
    <div className="flex flex-col gap-2">
      {issues.length > 0 ? (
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
      ) : null}
      {canAdd ? (
        // `inert` also blocks the keyboard, so a second pick cannot start while the first link request is in flight.
        <div aria-busy={adding || undefined} inert={adding || undefined} className={adding ? "opacity-60" : undefined}>
          <InlineIssueSearch
            workspaceId={workspaceId}
            enabled={searchEnabled}
            onPick={onPick}
            exclude={(candidate) => linkedKeys.has(formatIssueKey(candidate.projectKey, candidate.number))}
            maxHeightClassName="max-h-48"
          />
        </div>
      ) : null}
    </div>
  );
}
