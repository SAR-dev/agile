"use client";

import * as React from "react";
import { pageLinkSearchAction } from "@/app/actions/wiki-pages";
import type { LinkablePage } from "@/lib/wiki/page-links";

/** Page search behind the picker and the `[[` shortcut; the caller owns workspace scoping. */
export type SearchPages = (query: string) => Promise<LinkablePage[]>;

/** Searches pages the caller may link to, scoped to one workspace. */
export function usePageSearch(workspaceId: string): SearchPages {
  return React.useCallback(
    async (query: string) => {
      const result = await pageLinkSearchAction({ workspaceId, query });
      return result.ok ? result.data : [];
    },
    [workspaceId],
  );
}
