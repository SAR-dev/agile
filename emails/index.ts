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
export { notificationEmail, notificationVerb } from "./notification";

/** A minimal message used to verify SMTP configuration. */
export function testEmail(): EmailMessage {
  return {
    subject: "Test email",
    text: "This is a test email from your Agile instance. No action is required.\n",
    html: '<p style="font-family: sans-serif; font-size: 14px;">This is a test email from your Agile instance. No action is required.</p>\n',
  };
}
