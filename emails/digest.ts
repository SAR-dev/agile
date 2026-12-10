import type { Locale } from "@/i18n/config";
import type { EmailMessage } from "./index";
import { createEmailTranslator, emailVerbKey } from "./translate";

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
export function digestEmail(input: { items: DigestItem[]; total: number; inboxHref: string; locale: Locale }): EmailMessage {
  const t = createEmailTranslator(input.locale, "digest");
  const hidden = Math.max(0, input.total - input.items.length);
  const lines = input.items.map((item) =>
    t("itemText", { actor: item.actorName, verb: t(emailVerbKey(item.type)), target: item.target, href: item.href }),
  );

  return {
    subject: t("subject", { total: input.total }),
    text: [
      t("heading", { total: input.total }),
      "",
      ...lines,
      ...(hidden > 0 ? [t("more", { hidden })] : []),
      "",
      t("openText", { href: input.inboxHref }),
      "",
      t("settingsNote"),
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      `<p>${t("heading", { total: input.total })}</p>`,
      "<ul>",
      ...input.items.map(
        (item) =>
          `<li>${t.rich("itemHtml", {
            actor: escapeHtml(item.actorName),
            verb: escapeHtml(t(emailVerbKey(item.type))),
            target: escapeHtml(item.target),
            strong: (chunks: string) => `<strong>${chunks}</strong>`,
            link: (chunks: string) => `<a href="${escapeHtml(item.href)}">${chunks}</a>`,
          })}</li>`,
      ),
      "</ul>",
      ...(hidden > 0 ? [`<p>${t("more", { hidden })}</p>`] : []),
      `<p><a href="${escapeHtml(input.inboxHref)}">${t("openHtml")}</a></p>`,
      `<p>${t("settingsNote")}</p>`,
      "</div>",
      "",
    ].join("\n"),
  };
}
