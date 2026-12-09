"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { type SessionInfo, SessionsTable } from "@/components/auth/sessions-table";
import { Button } from "@/components/ui/button";
import { Pagination, usePagination } from "@/components/ui/pagination";
import { requestJson } from "@/lib/client/api";

const PAGE_SIZE = 10;

function SessionsPanel({ sessions, currentSessionId }: { sessions: SessionInfo[]; currentSessionId: string }) {
  const t = useTranslations("account");
  const [active, setActive] = React.useState(sessions);
  const others = active.filter((session) => !session.current).length;
  const otherSessions = others > 0;
  const paging = usePagination(active, PAGE_SIZE);

  const signOutOthers = async () => {
    const result = await requestJson<{ ok: true }>("/api/auth/sessions", "DELETE");
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setActive((list) => list.filter((session) => session.id === currentSessionId));
    toast.success(t("signedOutOthers"));
  };

  const revoke = async (id: string) => {
    const result = await requestJson<{ ok: true }>("/api/auth/sessions", "POST", { id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setActive((list) => list.filter((session) => session.id !== id));
    toast.success(t("sessionRevoked"));
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{t("activeSessions")}</h2>
          <p className="text-sm text-muted-foreground">{t("sessionsSummary", { count: others })}</p>
        </div>
        <Button type="button" variant="secondary" size="sm" disabled={!otherSessions} onClick={signOutOthers}>
          {t("signOutOthers")}
        </Button>
      </div>
      <div className="rounded-lg border border-border bg-card">
        <SessionsTable scroll sessions={paging.pageItems} onRevoke={revoke} />
        <Pagination {...paging} label={t("sessionsLabel")} onPageChange={paging.setPage} />
      </div>
      {!otherSessions ? <p className="text-xs text-muted-foreground">{t("noOtherSessions")}</p> : null}
    </section>
  );
}

export { SessionsPanel };
