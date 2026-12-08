"use client";

import { RefreshCw } from "lucide-react";
import * as React from "react";
import { getIssueViewAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { IssueViewData } from "@/lib/issues/view-data";
import { IssueView } from "./issue-view";

type IssueSheetProps = {
  workspaceId: string;
  /** `ENG-42`; null closes the sheet. */
  issueKey: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The board, backlog and issues list open an issue here. It loads the same
 * `getIssueViewData` the full page uses and renders the same `IssueView`, so the
 * sheet is never a poorer copy of the page.
 */
export function IssueSheet({ workspaceId, issueKey, open, onOpenChange }: IssueSheetProps) {
  const [data, setData] = React.useState<IssueViewData | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger
  React.useEffect(() => {
    if (!open || !issueKey) return;
    let cancelled = false;
    setFailed(false);
    setData(null);
    getIssueViewAction({ workspaceId, key: issueKey })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setFailed(true);
          return;
        }
        setData(result.data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, issueKey, workspaceId, attempt]);

  return (
    <Sheet open={open && Boolean(issueKey)} onOpenChange={onOpenChange}>
      <SheetContent data-slot="issue-sheet" className="w-full overflow-y-auto p-0 sm:max-w-[60%]">
        <SheetHeader className="border-b border-border px-5 py-3 pr-14">
          <SheetTitle className="font-mono text-sm">{issueKey ?? "Issue"}</SheetTitle>
          <SheetDescription className="sr-only">Issue details</SheetDescription>
        </SheetHeader>
        {!issueKey ? null : failed ? (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <p className="text-sm text-muted-foreground">That issue could not be loaded.</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => setAttempt((count) => count + 1)}>
              <RefreshCw className="size-4" /> Try again
            </Button>
          </div>
        ) : data ? (
          <div className="px-5 pt-4 pb-8 pr-14">
            <IssueView {...data} />
          </div>
        ) : (
          <div aria-busy="true" className="flex flex-col gap-3 px-5 pt-4">
            <span className="sr-only">Loading issue…</span>
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-40 w-full rounded-lg border border-border" />
            <Skeleton className="h-28 w-full rounded-lg border border-border" />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
