"use client";

import * as React from "react";
import { toast } from "sonner";
import { type SessionInfo, SessionsTable } from "@/components/auth/sessions-table";
import { Button } from "@/components/ui/button";

function SessionsPanel({ sessions }: { sessions: SessionInfo[] }) {
  const [active, setActive] = React.useState(sessions);
  const otherSessions = active.some((session) => !session.current);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">Active sessions</h2>
          <p className="text-sm text-muted-foreground">Devices currently signed in to your account.</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!otherSessions}
          onClick={() => {
            setActive((list) => list.filter((session) => session.current));
            toast.success("Signed out of all other devices");
          }}
        >
          Sign out of all other devices
        </Button>
      </div>
      <SessionsTable
        sessions={active}
        onRevoke={(id) => {
          setActive((list) => list.filter((session) => session.id !== id));
          toast.success("Session revoked");
        }}
      />
      {!otherSessions ? <p className="text-xs text-muted-foreground">No other devices are signed in.</p> : null}
    </section>
  );
}

export { SessionsPanel };
