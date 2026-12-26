"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import type { AttachmentView } from "@/lib/attachments/types";

const POLL_MS = 5_000;

/** Shared by every poller, so several pending videos on one screen refresh once per interval. */
let lastPoll = 0;

/** Reloads the view while a video is being optimized; mounted only while one is. */
function ProcessingPoll() {
  const refresh = useTicketRefresh();
  React.useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden || Date.now() - lastPoll < POLL_MS - 500) return;
      lastPoll = Date.now();
      refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);
  return null;
}

/** "Optimizing video…" or the failure note next to an attachment; nothing otherwise. */
export function ProcessingStatus({ status }: { status: AttachmentView["processingStatus"] }) {
  const t = useTranslations("uploads");
  if (!status) return null;
  return (
    <span role="status" className="shrink-0 text-xs text-muted-foreground">
      {status === "failed" ? t("optimizeFailed") : t("optimizing")}
      {status === "failed" ? null : <ProcessingPoll />}
    </span>
  );
}
