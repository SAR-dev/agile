/**
 * Chat incoming-webhook bodies (G11). Slack, Discord and Teams reject the
 * standard `{ event, deliveryId, data }` envelope, so deliveries to their
 * incoming-webhook URLs are rendered as a one-line message instead. The
 * target is derived from the URL host, so no schema change is needed and any
 * subscription pointed at one of these hosts works, preset or not.
 *
 * `worker.js` carries a plain-JS copy of this file (it cannot import
 * TypeScript); tests/webhooks/chat-format.test.ts fails if the two diverge.
 */
export type ChatTarget = "slack" | "discord" | "teams";

const MAX_MESSAGE_LENGTH = 1900; // Discord caps `content` at 2000 characters.

export function chatTargetFor(url: string): ChatTarget | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (host === "hooks.slack.com") return "slack";
  if ((host === "discord.com" || host === "discordapp.com") && parsed.pathname.startsWith("/api/webhooks/")) return "discord";
  if ((host === "outlook.office.com" || host === "outlook.office365.com") && parsed.pathname.startsWith("/webhook")) return "teams";
  return null;
}

function textField(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim() ? value.trim().replace(/\s+/g, " ") : null;
}

/** One-line description of a webhook event from the fields our payloads share. */
export function summarizeEvent(event: string, data: Record<string, unknown>): string {
  // An automation's own message: shown as written, after the ticket key.
  if (event === "automation.message") {
    return ["[Agile]", textField(data, "ticketKey"), textField(data, "message")].filter(Boolean).join(" · ").slice(0, MAX_MESSAGE_LENGTH);
  }
  const parts = [`[Agile] ${event}`];
  for (const part of [
    textField(data, "key") ?? textField(data, "ticketKey"),
    textField(data, "title") ?? textField(data, "name"),
    textField(data, "statusName") ?? textField(data, "status"),
  ]) {
    if (part) parts.push(part);
  }
  return parts.join(" · ").slice(0, MAX_MESSAGE_LENGTH);
}

/** JSON request body for a chat incoming-webhook URL. Titles are user-controlled, so mentions are neutralized. */
export function chatBody(target: ChatTarget, event: string, data: Record<string, unknown>): string {
  const summary = summarizeEvent(event, data);
  if (target === "slack") {
    // Slack's required escaping also defuses <!channel> / <@U123> mentions.
    return JSON.stringify({ text: summary.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") });
  }
  if (target === "discord") {
    const content = summary.replace(/@(everyone|here)/gi, "@​$1").slice(0, MAX_MESSAGE_LENGTH);
    return JSON.stringify({ content, allowed_mentions: { parse: [] } });
  }
  return JSON.stringify({ text: summary });
}
