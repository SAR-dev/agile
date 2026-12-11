"use client";

import type { SessionInfo } from "@/components/auth/sessions-table";
import { Separator } from "@/components/ui/separator";
import { SessionsPanel } from "./sessions-panel";
import { SsoPanel } from "./sso-panel";
import { TwoFactorPanel } from "./two-factor-panel";

/** Composes Account > Security; all state lives in the panels. */
function SecurityClient({
  sessions,
  currentSessionId,
  totpEnabled,
  oidcConfigured,
  oidcLinked,
  oidcProviderHost,
}: {
  sessions: SessionInfo[];
  currentSessionId: string;
  totpEnabled: boolean;
  oidcConfigured: boolean;
  oidcLinked: boolean;
  oidcProviderHost: string | null;
}) {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <TwoFactorPanel initialEnabled={totpEnabled} />
      <Separator />
      <SsoPanel configured={oidcConfigured} linked={oidcLinked} providerHost={oidcProviderHost} />
      <Separator />
      <SessionsPanel sessions={sessions} currentSessionId={currentSessionId} />
    </div>
  );
}

export { SecurityClient };
