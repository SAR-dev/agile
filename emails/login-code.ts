import type { Locale } from "@/i18n/config";
import type { EmailMessage } from "./index";
import { createEmailTranslator } from "./translate";

export type LoginCodeEmailInput = {
  code: string;
  magicLink: string;
  expiresInMinutes: number;
  locale: Locale;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Plain-text and HTML versions of the passwordless sign-in email. */
export function loginCodeEmail(input: LoginCodeEmailInput): EmailMessage {
  const t = createEmailTranslator(input.locale, "loginCode");
  const code = escapeHtml(input.code);
  const link = escapeHtml(input.magicLink);

  return {
    subject: t("subject"),
    text: [
      t("intro", { code: input.code }),
      "",
      t("expires", { minutes: input.expiresInMinutes }),
      "",
      t("magicLinkText", { link: input.magicLink }),
      "",
      t("ignore"),
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      `<p>${t("codeLabel")}</p>`,
      `<p style="font-size: 24px; letter-spacing: 4px; font-family: monospace;">${code}</p>`,
      `<p>${t("expires", { minutes: input.expiresInMinutes })}</p>`,
      `<p>${t.rich("magicLinkHtml", { link: (chunks: string) => `<a href="${link}">${chunks}</a>` })}</p>`,
      `<p>${t("ignore")}</p>`,
      "</div>",
      "",
    ].join("\n"),
  };
}
