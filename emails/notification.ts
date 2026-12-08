import type { EmailMessage } from "./index";

export type NotificationEmailInput = {
  actorName: string;
  type: string;
  issueKey: string | null;
  issueTitle: string | null;
  pageTitle: string | null;
  excerpt: string | null;
  href: string;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const VERBS: Record<string, string> = {
  assigned: "assigned you to",
  mentioned: "mentioned you in",
  replied: "replied to",
  commented: "commented on",
  status_changed: "changed the status of",
  page_commented: "commented on your wiki page",
};

export function notificationVerb(type: string): string {
  return VERBS[type] ?? "updated";
}

/** Plain-text and HTML versions of a single in-app notification email. */
export function notificationEmail(input: NotificationEmailInput): EmailMessage {
  const verb = notificationVerb(input.type);
  const target = input.issueKey ? `${input.issueKey} ${input.issueTitle ?? ""}`.trim() : (input.pageTitle ?? "a page");
  const subject = `${input.actorName} ${verb} ${target}`;
  const excerpt = input.excerpt?.trim() || null;
  const text = [
    `${input.actorName} ${verb} ${target}.`,
    "",
    ...(excerpt ? [`"${excerpt}"`, ""] : []),
    `Open it here: ${input.href}`,
    "",
    "You can change which notifications arrive by email in your account settings.",
    "",
  ].join("\n");
  const html = [
    '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
    `<p><strong>${escapeHtml(input.actorName)}</strong> ${escapeHtml(verb)} <strong>${escapeHtml(target)}</strong>.</p>`,
    ...(excerpt ? [`<blockquote>${escapeHtml(excerpt)}</blockquote>`] : []),
    `<p><a href="${escapeHtml(input.href)}">Open it in your workspace</a></p>`,
    "<p>You can change which notifications arrive by email in your account settings.</p>",
    "</div>",
    "",
  ].join("\n");
  return { subject, text, html };
}
