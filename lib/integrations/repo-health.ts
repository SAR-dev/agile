import type { IntegrationDeliveryView } from "./delivery-log";

/** Client-safe: what a repository's last delivery says, and which hint to show. */
export type RepoHealth = {
  state: "ok" | "warning" | "error" | "waiting" | "off";
  last: IntegrationDeliveryView | null;
};

export function repoHealth(
  mapping: { provider: string; repoFullName: string },
  connectionEnabled: boolean,
  deliveries: readonly IntegrationDeliveryView[],
): RepoHealth {
  // Newest first, so the first match is the last event.
  const last =
    deliveries.find((row) => row.provider === mapping.provider && row.repoFullName?.toLowerCase() === mapping.repoFullName.toLowerCase()) ??
    null;
  if (!connectionEnabled) return { state: "off", last };
  if (!last) return { state: "waiting", last };
  if (last.outcome === "failed" || last.outcome === "invalid_payload" || last.outcome === "rate_limited") return { state: "error", last };
  return { state: last.outcome === "no_ticket" ? "warning" : "ok", last };
}
