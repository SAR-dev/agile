import nodemailer from "nodemailer";
import type { InviteEmailInput, LoginCodeEmailInput, NotificationEmailInput } from "@/emails";
import { inviteEmail, loginCodeEmail, notificationEmail, testEmail } from "@/emails";
import { defaultLocale, type Locale } from "@/i18n/config";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

type Recipient = string | { email: string };

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

function addressOf(recipient: Recipient): string {
  return typeof recipient === "string" ? recipient : recipient.email;
}

async function deliver(to: Recipient, message: { subject: string; text: string; html: string }, template: string): Promise<void> {
  const address = addressOf(to);
  try {
    await transport.sendMail({ from: env.SMTP_FROM, to: address, subject: message.subject, text: message.text, html: message.html });
    logger.info({ email: address, template }, "email sent");
  } catch (error) {
    // Email is best-effort until a production SMTP provider is configured.
    // The error is logged without secrets; callers continue normally.
    logger.error({ err: error, email: address, template }, "email delivery failed");
  }
}

export async function sendLoginCodeEmail(to: Recipient, input: LoginCodeEmailInput): Promise<void> {
  await deliver(to, loginCodeEmail(input), "login-code");
}

export async function sendInviteEmail(to: Recipient, input: InviteEmailInput): Promise<void> {
  await deliver(to, inviteEmail(input), "invite");
}

export async function sendNotificationEmail(to: Recipient, input: NotificationEmailInput): Promise<void> {
  await deliver(to, notificationEmail(input), "notification");
}

export async function sendTestEmail(to: Recipient, locale: Locale = defaultLocale): Promise<void> {
  await deliver(to, testEmail(locale), "test");
}

/** Sends a pre-rendered message (sweep-mode dispatch sends queued jobs directly, without pg-boss). */
export async function sendRawEmail(to: Recipient, message: { subject: string; text: string; html: string }): Promise<void> {
  await deliver(to, message, "raw");
}
