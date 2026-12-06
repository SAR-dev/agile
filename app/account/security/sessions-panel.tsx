"use client";

import * as React from "react";
import { toast } from "sonner";
import { type SessionInfo, SessionsTable } from "@/components/auth/sessions-table";
import { Button } from "@/components/ui/button";
import { requestJson } from "@/lib/client/api";

function SessionsPanel({ sessions, currentSessionId }: { sessions: SessionInfo[]; currentSessionId: string }) {
  const [active, setActive] = React.useState(sessions);
  const otherSessions = active.some((session) => !session.current);

  const signOutOthers = async () => {
    const result = await requestJson<{ ok: true }>("/api/auth/sessions", "DELETE");
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setActive((list) => list.filter((session) => session.id === currentSessionId));
    toast.success("Signed out of all other devices");
  };

  const revoke = async (id: string) => {
    const result = await requestJson<{ ok: true }>("/api/auth/sessions", "POST", { id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setActive((list) => list.filter((session) => session.id !== id));
    toast.success("Session revoked");
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">Active sessions</h2>
          <p className="text-sm text-muted-foreground">Devices currently signed in to your account.</p>
        </div>
        <Button type="button" variant="secondary" size="sm" disabled={!otherSessions} onClick={signOutOthers}>
          Sign out of all other devices
        </Button>
      </div>
      <SessionsTable sessions={active} onRevoke={revoke} />
      {!otherSessions ? <p className="text-xs text-muted-foreground">No other devices are signed in.</p> : null}
    </section>
  );
}

export { SessionsPanel };
