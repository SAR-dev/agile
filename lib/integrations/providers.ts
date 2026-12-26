/** Inbound webhook providers (G2/G9); client-safe catalogue shared by the receiver and settings UI. */
export const INTEGRATION_PROVIDERS = ["github", "gitlab", "gitea", "forgejo", "generic"] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export function isIntegrationProvider(value: string): value is IntegrationProvider {
  return (INTEGRATION_PROVIDERS as readonly string[]).includes(value);
}

/** What happened to a verified delivery, as shown in the settings screen. */
export const DELIVERY_OUTCOMES = ["processed", "ignored", "duplicate", "no_ticket", "invalid_payload", "rate_limited", "failed"] as const;
export type DeliveryOutcome = (typeof DELIVERY_OUTCOMES)[number];

/** Events to tick in each provider's webhook settings, using the provider's own labels. */
export const PROVIDER_EVENTS: Record<IntegrationProvider, readonly string[]> = {
  github: ["Pushes", "Pull requests", "Branch or tag creation", "Check runs", "Statuses"],
  gitlab: ["Push events", "Merge request events", "Pipeline events"],
  gitea: ["Push", "Create", "Pull Request", "Pull Request Synchronized"],
  forgejo: ["Push", "Create", "Pull Request", "Pull Request Synchronized"],
  generic: [],
};
