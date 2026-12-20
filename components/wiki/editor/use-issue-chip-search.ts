"use client";

import * as React from "react";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import { chipStatusFromCategory } from "./issue-node-base";
import type { SearchIssues } from "./issue-suggest";

/** The `#` chip search, scoped to one workspace and shared by every editor surface. */
export function useIssueChipSearch(workspaceId: string): SearchIssues {
  return React.useCallback(
    async (query: string) => {
      const result = await searchLinkableIssuesAction({ workspaceId, query });
      if (!result.ok) return [];
      return result.data.map((issue) => ({
        projectKey: issue.projectKey,
        number: issue.number,
        title: issue.title,
        status: chipStatusFromCategory(issue.category),
      }));
    },
    [workspaceId],
  );
}
