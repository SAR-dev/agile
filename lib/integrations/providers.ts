/** Inbound webhook providers (G2/G9); client-safe catalogue shared by the receiver and settings UI. */
export const INTEGRATION_PROVIDERS = ["github", "gitlab", "gitea", "forgejo", "generic"] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export function isIntegrationProvider(value: string): value is IntegrationProvider {
  return (INTEGRATION_PROVIDERS as readonly string[]).includes(value);
}
