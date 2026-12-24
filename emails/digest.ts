import type { Locale } from "@/i18n/config";
import type { EmailMessage } from "./index";
import { createEmailTranslator, emailVerbKey } from "./translate";

export type DigestItem = {
  actorName: string;
  type: string;
  target: string;
  href: string;
  /** Ticket/page identity for grouping repeated updates about one target; defaults to `target`. */
  groupKey?: string;
};

export type DigestItemGroup = { groupKey: string; target: string; href: string; items: DigestItem[] };

/** Collapse repeated updates about the same ticket/page into one group (F8), first-seen order. */
export function groupDigestItems(items: readonly DigestItem[]): DigestItemGroup[] {
  const groups = new Map<string, DigestItemGroup>();
  for (const item of items) {
    const groupKey = item.groupKey ?? item.target;
    const group = groups.get(groupKey) ?? { groupKey, target: item.target, href: item.href, items: [] };
    group.items.push(item);
    groups.set(groupKey, group);
  }
  return [...groups.values()];
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** One batched email for a day's unread notifications, grouped by ticket/page. All user text is escaped. */
export function digestEmail(input: { items: DigestItem[]; total: number; inboxHref: string; locale: Locale }): EmailMessage {
  const t = createEmailTranslator(input.locale, "digest");
  const hidden = Math.max(0, input.total - input.items.length);
  const groups = groupDigestItems(input.items);
  const itemLine = (item: DigestItem) =>
    t("itemText", { actor: item.actorName, verb: t(emailVerbKey(item.type)), target: item.target, href: item.href });
  const itemHtml = (item: DigestItem) =>
    t.rich("itemHtml", {
      actor: escapeHtml(item.actorName),
      verb: escapeHtml(t(emailVerbKey(item.type))),
      target: escapeHtml(item.target),
      strong: (chunks: string) => `<strong>${chunks}</strong>`,
      link: (chunks: string) => `<a href="${escapeHtml(item.href)}">${chunks}</a>`,
    });
  const lines = groups.flatMap((group) => [
    t("groupHeader", { target: group.target, count: group.items.length }),
    ...group.items.map((item) => `  ${itemLine(item)}`),
    "",
  ]);

  return {
    subject: t("subject", { total: input.total }),
    text: [
      t("heading", { total: input.total }),
      "",
      ...lines,
      ...(hidden > 0 ? [t("more", { hidden })] : []),
      t("openText", { href: input.inboxHref }),
      "",
      t("settingsNote"),
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      `<p>${t("heading", { total: input.total })}</p>`,
      "<ul>",
      ...groups.map(
        (group) =>
          `<li><strong>${escapeHtml(t("groupHeader", { target: group.target, count: group.items.length }))}</strong><ul>${group.items
            .map((item) => `<li>${itemHtml(item)}</li>`)
            .join("")}</ul></li>`,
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
