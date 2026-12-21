"use client";

import { useParams, useRouter } from "next/navigation";
import { SummaryList } from "@/components/disclosure/summary-list";
import { InlineIssueSearch } from "@/components/issues/inline-issue-search";
import { IssueChip } from "@/components/issues/issue-chip";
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
  const router = useRouter();
  const { ws } = useParams<{ ws: string }>();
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
                <li key={issue.key} className="inline-flex max-w-full min-w-0">
                  <IssueChip
                    projectKey={issue.key.slice(0, issue.key.lastIndexOf("-"))}
                    number={Number(issue.key.slice(issue.key.lastIndexOf("-") + 1))}
                    title={issue.title}
                    category={issue.category}
                    statusName={issue.statusName}
                    onClick={() => router.push(`/w/${ws}/issues/${issue.key}`)}
                  />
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
            collapseResults
          />
        </div>
      ) : null}
    </div>
  );
}
