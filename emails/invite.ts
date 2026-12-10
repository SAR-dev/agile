import type { Locale } from "@/i18n/config";
import type { EmailMessage } from "./index";
import { createEmailTranslator } from "./translate";

export type InviteEmailInput = {
  workspaceName: string;
  inviterName: string;
  inviteUrl: string;
  expiresInDays: number;
  locale: Locale;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Plain-text and HTML versions of the workspace invitation email. */
export function inviteEmail(input: InviteEmailInput): EmailMessage {
  const t = createEmailTranslator(input.locale, "invite");
  const workspace = escapeHtml(input.workspaceName);
  const inviter = escapeHtml(input.inviterName);
  const url = escapeHtml(input.inviteUrl);

  return {
    subject: t("subject", { workspace: input.workspaceName }),
    text: [
      t("intro", { inviter: input.inviterName, workspace: input.workspaceName }),
      "",
      t("acceptText", { url: input.inviteUrl }),
      "",
      t("expires", { days: input.expiresInDays }),
      "",
      t("ignore"),
      "",
    ].join("\n"),
    html: [
      '<div style="font-family: sans-serif; font-size: 14px; line-height: 1.5;">',
      `<p>${t.rich("introHtml", { inviter, workspace, strong: (chunks: string) => `<strong>${chunks}</strong>` })}</p>`,
      `<p>${t.rich("acceptHtml", { link: (chunks: string) => `<a href="${url}">${chunks}</a>` })}</p>`,
      `<p>${t("expires", { days: input.expiresInDays })}</p>`,
      `<p>${t("ignore")}</p>`,
      "</div>",
      "",
    ].join("\n"),
  };
}
