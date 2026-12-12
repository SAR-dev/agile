/**
 * Chat incoming-webhook presets (G11): URL prefixes the user completes with
 * the rest of their Slack/Discord/Teams webhook URL. Client-safe data;
 * creation still flows through the normal subscription service + SSRF guard.
 */
export type ChatPreset = { id: "slack" | "discord" | "teams"; urlPrefix: string };

export const CHAT_PRESETS: ChatPreset[] = [
  { id: "slack", urlPrefix: "https://hooks.slack.com/services/" },
  { id: "discord", urlPrefix: "https://discord.com/api/webhooks/" },
  { id: "teams", urlPrefix: "https://outlook.office.com/webhook/" },
];
