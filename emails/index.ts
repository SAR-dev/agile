import { defaultLocale, type Locale } from "@/i18n/config";
import { createEmailTranslator } from "./translate";

export type EmailMessage = {
  subject: string;
  text: string;
  html: string;
};

export type { DigestItem } from "./digest";
export { digestEmail } from "./digest";
export type { InviteEmailInput } from "./invite";
export { inviteEmail } from "./invite";
export type { LoginCodeEmailInput } from "./login-code";
export { loginCodeEmail } from "./login-code";
export type { NotificationEmailInput } from "./notification";
export { notificationEmail } from "./notification";

/** A minimal message used to verify SMTP configuration. */
export function testEmail(locale: Locale = defaultLocale): EmailMessage {
  const t = createEmailTranslator(locale, "test");
  return {
    subject: t("subject"),
    text: `${t("body")}\n`,
    html: `<p style="font-family: sans-serif; font-size: 14px;">${t("body")}</p>\n`,
  };
}
