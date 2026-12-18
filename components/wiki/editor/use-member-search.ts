"use client";

import * as React from "react";
import { searchMembersAction } from "@/app/actions/workspaces";
import type { SearchMembers } from "./mention-suggest";

/** The `@` picker search, scoped to one workspace and shared by every editor surface. */
export function useMemberSearch(workspaceId: string): SearchMembers {
  return React.useCallback(
    async (query: string) => {
      const result = await searchMembersAction({ workspaceId, query });
      if (!result.ok) return [];
      return result.data.map((member) => ({ userId: member.id, name: member.name }));
    },
    [workspaceId],
  );
}
