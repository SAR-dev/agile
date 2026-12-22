"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addMyDayItemAction, endMyDaySessionAction, runningMyDaySourceAction, startMyDayForSourceAction } from "@/app/actions/my-day";
import { buttonVariants } from "@/components/ui/button";
import type { SessionView } from "@/lib/my-day/types";

/**
 * The "Add to my day" and "Start working / End" actions used by issues, wiki
 * pages and comments. The running session is read from the server, so the same
 * timer is shown (and ended) from every surface.
 */
export function useMyDaySource(workspaceId: string, sourceType: "issue" | "page" | "comment" | "page_comment", sourceId: string) {
  const t = useTranslations("myDay");
  const [adding, setAdding] = React.useState(false);
  const [running, setRunning] = React.useState<SessionView | null>(null);

  const refreshRunning = React.useCallback(async () => {
    const result = await runningMyDaySourceAction({ workspaceId, day: new Date().toISOString().slice(0, 10), sourceType, sourceId });
    if (result.ok) setRunning(result.data?.session ?? null);
  }, [workspaceId, sourceType, sourceId]);

  React.useEffect(() => {
    void refreshRunning();
  }, [refreshRunning]);

  const slug = () => window.location.pathname.split("/")[2] ?? "";

  const addToMyDay = async (hidden = false) => {
    if (adding) return;
    setAdding(true);
    try {
      const result = await addMyDayItemAction({ workspaceId, sourceType, sourceId, hidden });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("addedToast"), {
        action: (
          <Link href={`/w/${slug()}/my-day`} className={buttonVariants({ variant: "secondary", size: "sm", className: "ml-auto" })}>
            {t("openPlan")}
          </Link>
        ),
      });
      await refreshRunning();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setAdding(false);
    }
  };

  const start = async () => {
    if (adding) return;
    setAdding(true);
    try {
      const result = await startMyDayForSourceAction({ workspaceId, sourceType, sourceId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRunning(result.data.session);
      toast.success(t("startedToast"));
    } finally {
      setAdding(false);
    }
  };

  const end = async () => {
    if (!running || adding) return;
    setAdding(true);
    try {
      const result = await endMyDaySessionAction({ workspaceId, sessionId: running.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRunning(null);
      toast.success(t("endedToast"));
    } finally {
      setAdding(false);
    }
  };

  return { addToMyDay, start, end, running, busy: adding };
}
