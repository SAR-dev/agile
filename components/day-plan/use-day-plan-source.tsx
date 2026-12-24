"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addDayPlanItemAction,
  dayPlanNoticeAction,
  endDayPlanSessionAction,
  runningDayPlanSourceAction,
  startDayPlanForSourceAction,
} from "@/app/actions/day-plan";
import { buttonVariants } from "@/components/ui/button";
import type { SessionView } from "@/lib/day-plan/types";
import { requestNotice } from "./notice-request";

/**
 * The "Add to day plan" and "Start working / End" actions used by tickets, wiki
 * pages and comments. The running session is read from the server, so the same
 * timer is shown (and ended) from every surface.
 */
export function useDayPlanSource(
  workspaceId: string,
  sourceType: "ticket" | "page" | "comment" | "page_comment",
  sourceId: string,
  { trackRunning = false }: { trackRunning?: boolean } = {},
) {
  const t = useTranslations("dayPlan");
  const [adding, setAdding] = React.useState(false);
  const [running, setRunning] = React.useState<SessionView | null>(null);

  // Only surfaces that show Start/End ask; a comment list would otherwise make one call per comment.
  const refreshRunning = React.useCallback(async () => {
    if (!trackRunning) return;
    const result = await runningDayPlanSourceAction({ workspaceId, sourceType, sourceId });
    if (result.ok) setRunning(result.data?.session ?? null);
  }, [workspaceId, sourceType, sourceId, trackRunning]);

  React.useEffect(() => {
    void refreshRunning();
  }, [refreshRunning]);

  const slug = () => window.location.pathname.split("/")[2] ?? "";

  // Before the first item or timer the notice must be confirmed (the server refuses otherwise).
  const ensureNotice = async () => {
    try {
      const result = await dayPlanNoticeAction({});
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

  const addToDayPlan = async (hidden = false) => {
    if (!(await ensureNotice())) return;
    if (adding) return;
    setAdding(true);
    try {
      const result = await addDayPlanItemAction({ workspaceId, sourceType, sourceId, hidden });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("addedToast"), {
        action: (
          <Link href={`/w/${slug()}/day-plan`} className={buttonVariants({ variant: "secondary", size: "sm", className: "ml-auto" })}>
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
      const result = await startDayPlanForSourceAction({ workspaceId, sourceType, sourceId, hidden });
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
      const result = await endDayPlanSessionAction({ workspaceId, sessionId: running.id });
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

  return { addToDayPlan, start, end, running, busy: adding };
}
