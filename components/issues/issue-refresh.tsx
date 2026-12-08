"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

/**
 * The side sheet keeps its own copy of the issue (`getIssueViewAction`), so
 * `router.refresh()` alone leaves it stale. The sheet provides its own reload here;
 * on the full page there is no provider and only the router refresh runs.
 */
export const IssueRefreshContext = React.createContext<(() => void) | null>(null);

/** Refresh the issue view (sheet data, when inside a sheet) and the page behind it. */
export function useIssueRefresh() {
  const router = useRouter();
  const reload = React.useContext(IssueRefreshContext);
  return React.useCallback(() => {
    reload?.();
    router.refresh();
  }, [reload, router]);
}
