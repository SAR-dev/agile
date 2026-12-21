"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { getIssueViewAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { IssueViewData } from "@/lib/issues/view-data";
import { IssueRefreshContext } from "./issue-refresh";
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
  const t = useTranslations("issues");
  const tc = useTranslations("common");
  const [data, setData] = React.useState<IssueViewData | null>(null);
  const [failed, setFailed] = React.useState<"unavailable" | "error" | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  // Bumped for every request; a response only applies if it is still the latest one
  // and the sheet is still showing the same issue.
  const requestRef = React.useRef(0);
  const issueKeyRef = React.useRef(issueKey);
  issueKeyRef.current = issueKey;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger
  React.useEffect(() => {
    if (!open || !issueKey) return;
    const request = ++requestRef.current;
    setFailed(null);
    setData(null);
    getIssueViewAction({ workspaceId, key: issueKey })
      .then((result) => {
        if (request !== requestRef.current) return;
        if (!result.ok) {
          // Missing/forbidden issues will never load on retry; anything
          // else (network, server) is worth a Retry button.
          setFailed(result.error.code === "not_found" || result.error.code === "forbidden" ? "unavailable" : "error");
          return;
        }
        setData(result.data);
      })
      .catch(() => {
        if (request === requestRef.current) setFailed("error");
      });
    return () => {
      // Invalidate in-flight responses when the issue, workspace or open state changes.
      requestRef.current += 1;
    };
  }, [open, issueKey, workspaceId, attempt]);

  /**
   * Re-fetch the issue after a comment, upload or save. `data` is replaced in place
   * (never set to null first) so the view does not remount and lose typed text.
   */
  const reload = React.useCallback(() => {
    const key = issueKeyRef.current;
    if (!key) return;
    const request = ++requestRef.current;
    getIssueViewAction({ workspaceId, key })
      .then((result) => {
        if (request !== requestRef.current || key !== issueKeyRef.current) return;
        if (result.ok) setData(result.data);
      })
      .catch(() => {
        // Keep showing what we have; the next change will try again.
      });
  }, [workspaceId]);

  return (
    <Sheet open={open && Boolean(issueKey)} onOpenChange={onOpenChange}>
      {/* Fixed header, one scrollable body: only the issue scrolls, the sheet frame stays put. */}
      <SheetContent data-slot="issue-sheet" className="w-full overflow-hidden p-0 sm:max-w-[60%]">
        <SheetHeader className="flex shrink-0 flex-row items-center justify-between border-b border-border px-5 py-3 pr-14">
          <SheetTitle className="font-mono text-sm">{issueKey ?? t("issueFallback")}</SheetTitle>
          {issueKey && data ? (
            // The reading page is the stable URL: open it beside the current view, never in the sheet.
            <Link
              href={`/w/${data.ws}/issues/${issueKey}`}
              target="_blank"
              rel="noreferrer"
              aria-label={t("openIssue", { key: issueKey, title: data.issue.title })}
              title={t("openIssue", { key: issueKey, title: data.issue.title })}
              className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
          <SheetDescription className="sr-only">{t("issueDetails")}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!issueKey ? null : failed === "unavailable" ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p role="alert" className="text-sm text-muted-foreground">
                {t("issueUnavailable")}
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
                {tc("close")}
              </Button>
            </div>
          ) : failed ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p role="alert" className="text-sm text-muted-foreground">
                {t("issueLoadFailed")}
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={() => setAttempt((count) => count + 1)}>
                <RefreshCw className="size-4" /> {t("tryAgain")}
              </Button>
            </div>
          ) : data ? (
            <div className="px-5 pt-4 pb-8 pr-14">
              <IssueRefreshContext.Provider value={reload}>
                <IssueView {...data} />
              </IssueRefreshContext.Provider>
            </div>
          ) : (
            <div aria-busy="true" className="flex flex-col gap-3 px-5 pt-4">
              <span className="sr-only">{t("loadingIssue")}</span>
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-40 w-full rounded-lg border border-border" />
              <Skeleton className="h-28 w-full rounded-lg border border-border" />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
