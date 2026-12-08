import type { EmailMessage } from "./index";
import { notificationVerb } from "./notification";

export type DigestItem = {
  actorName: string;
  type: string;
  target: string;
  href: string;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** One batched email for a day's unread notifications. All user text is escaped. */
export function digestEmail(input: { items: DigestItem[]; total: number; inboxHref: string }): EmailMessage {
  const lines = input.items.map((item) => `- ${item.actorName} ${notificationVerb(item.type)} ${item.target} (${item.href})`);
  const hidden = Math.max(0, input.total - input.items.length);
  const text = [
    `You have ${input.total} unread update${input.total === 1 ? "" : "s"}:`,
    "",
    ...lines,
    ...(hidden > 0 ? [`...and ${hidden} more in your inbox.`] : []),
    "",
    `Open your inbox: ${input.inboxHref}`,
    "",
    "You can change which notifications arrive by email in your account settings.",
    "",
  ].join("\n");
  const html = [
    '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
    `<p>You have ${input.total} unread update${input.total === 1 ? "" : "s"}:</p>`,
    "<ul>",
    ...input.items.map(
      (item) =>
        `<li><strong>${escapeHtml(item.actorName)}</strong> ${escapeHtml(notificationVerb(item.type))} ${escapeHtml(item.target)} ` +
        `(<a href="${escapeHtml(item.href)}">open</a>)</li>`,
    ),
    "</ul>",
    ...(hidden > 0 ? [`<p>...and ${hidden} more in your inbox.</p>`] : []),
    `<p><a href="${escapeHtml(input.inboxHref)}">Open your inbox</a></p>`,
    "<p>You can change which notifications arrive by email in your account settings.</p>",
    "</div>",
    "",
  ].join("\n");
  return { subject: `${input.total} unread update${input.total === 1 ? "" : "s"}`, text, html };
}
