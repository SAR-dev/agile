"use client";

import type { SessionInfo } from "@/components/auth/sessions-table";
import { Separator } from "@/components/ui/separator";
import { SessionsPanel } from "./sessions-panel";
import { TwoFactorPanel } from "./two-factor-panel";

/** Composes Account > Security; all state lives in the two panels. */
function SecurityClient({
  sessions,
  currentSessionId,
  totpEnabled,
}: {
  sessions: SessionInfo[];
  currentSessionId: string;
  totpEnabled: boolean;
}) {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <TwoFactorPanel initialEnabled={totpEnabled} />
      <Separator />
      <SessionsPanel sessions={sessions} currentSessionId={currentSessionId} />
    </div>
  );
}

export { SecurityClient };
