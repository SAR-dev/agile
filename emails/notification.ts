import type { Locale } from "@/i18n/config";
import type { EmailMessage } from "./index";
import { createEmailTranslator, emailVerbKey } from "./translate";

export type NotificationEmailInput = {
  actorName: string;
  type: string;
  ticketKey: string | null;
  ticketTitle: string | null;
  pageTitle: string | null;
  /** Fallback target for notifications with neither an ticket nor a page (e.g. role changes). */
  targetLabel?: string | null;
  excerpt: string | null;
  href: string;
  locale: Locale;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Plain-text and HTML versions of a single in-app notification email. */
export function notificationEmail(input: NotificationEmailInput): EmailMessage {
  const t = createEmailTranslator(input.locale, "notification");
  const verb = t(emailVerbKey(input.type));
  const target = input.ticketKey
    ? `${input.ticketKey} ${input.ticketTitle ?? ""}`.trim()
    : (input.pageTitle ?? input.targetLabel ?? t("fallbackTarget"));
  const excerpt = input.excerpt?.trim() || null;

  return {
    subject: t("subject", { actor: input.actorName, verb, target }),
    text: [
      t("body", { actor: input.actorName, verb, target }),
      "",
      ...(excerpt ? [`"${excerpt}"`, ""] : []),
      t("openText", { href: input.href }),
      "",
      t("settingsNote"),
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      `<p>${t.rich("bodyHtml", {
        actor: escapeHtml(input.actorName),
        verb: escapeHtml(verb),
        target: escapeHtml(target),
        strong: (chunks: string) => `<strong>${chunks}</strong>`,
      })}</p>`,
      ...(excerpt ? [`<blockquote>${escapeHtml(excerpt)}</blockquote>`] : []),
      `<p><a href="${escapeHtml(input.href)}">${t("openHtml")}</a></p>`,
      `<p>${t("settingsNote")}</p>`,
      "</div>",
      "",
    ].join("\n"),
  };
}
