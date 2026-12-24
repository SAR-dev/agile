"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addMyDayItemAction,
  endMyDaySessionAction,
  myDayNoticeAction,
  runningMyDaySourceAction,
  startMyDayForSourceAction,
} from "@/app/actions/my-day";
import { buttonVariants } from "@/components/ui/button";
import type { SessionView } from "@/lib/my-day/types";
import { requestNotice } from "./notice-request";

/**
 * The "Add to my day" and "Start working / End" actions used by tickets, wiki
 * pages and comments. The running session is read from the server, so the same
 * timer is shown (and ended) from every surface.
 */
export function useMyDaySource(
  workspaceId: string,
  sourceType: "ticket" | "page" | "comment" | "page_comment",
  sourceId: string,
  { trackRunning = false }: { trackRunning?: boolean } = {},
) {
  const t = useTranslations("myDay");
  const [adding, setAdding] = React.useState(false);
  const [running, setRunning] = React.useState<SessionView | null>(null);

  // Only surfaces that show Start/End ask; a comment list would otherwise make one call per comment.
  const refreshRunning = React.useCallback(async () => {
    if (!trackRunning) return;
    const result = await runningMyDaySourceAction({ workspaceId, sourceType, sourceId });
    if (result.ok) setRunning(result.data?.session ?? null);
  }, [workspaceId, sourceType, sourceId, trackRunning]);

  React.useEffect(() => {
    void refreshRunning();
  }, [refreshRunning]);

  const slug = () => window.location.pathname.split("/")[2] ?? "";

  // Before the first item or timer the notice must be confirmed (the server refuses otherwise).
  const ensureNotice = async () => {
    try {
      const result = await myDayNoticeAction({});
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      return result.data.seen || (await requestNotice());
    } catch {
      toast.error(t("saveFailed"));
      return false;
    }
  };

  const addToMyDay = async (hidden = false) => {
    if (!(await ensureNotice())) return;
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

  const start = async (hidden = false) => {
    if (!(await ensureNotice())) return;
    if (adding) return;
    setAdding(true);
    try {
      const result = await startMyDayForSourceAction({ workspaceId, sourceType, sourceId, hidden });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRunning(result.data.session);
      toast.success(t("startedToast"));
    } catch {
      toast.error(t("saveFailed"));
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
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setAdding(false);
    }
  };

  return { addToMyDay, start, end, running, busy: adding };
}
