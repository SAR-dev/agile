import "server-only";

import nodemailer from "nodemailer";
import type { InviteEmailInput, LoginCodeEmailInput, NotificationEmailInput } from "@/emails";
import { inviteEmail, loginCodeEmail, notificationEmail, testEmail } from "@/emails";
import { defaultLocale, type Locale } from "@/i18n/config";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

type Recipient = string | { email: string };

/** Hosts that are always plain local SMTP (dev catchers); anything else requires STARTTLS when not on 465. */
const LOCAL_SMTP_HOSTS = new Set(["localhost", "127.0.0.1", "mailpit", "host.docker.internal"]);

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  requireTLS: env.SMTP_PORT !== 465 && !LOCAL_SMTP_HOSTS.has(env.SMTP_HOST.toLowerCase()),
  auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

function addressOf(recipient: Recipient): string {
  return typeof recipient === "string" ? recipient : recipient.email;
}

/**
 * Sends one message. Returns true when SMTP accepted it, false when it did
 * not (the error is logged without secrets). Callers that track delivery
 * state (sweep-mode dispatch, catch-up sweeps) must only mark mail as sent
 * on true, so a failed send stays pending and is retried by the next sweep
 * instead of being silently lost.
 */
async function deliver(to: Recipient, message: { subject: string; text: string; html: string }, template: string): Promise<boolean> {
  const address = addressOf(to);
  try {
    await transport.sendMail({ from: env.SMTP_FROM, to: address, subject: message.subject, text: message.text, html: message.html });
    logger.info({ email: address, template }, "email sent");
    return true;
  } catch (error) {
    logger.error({ err: error, email: address, template }, "email delivery failed");
    return false;
  }
}

export async function sendLoginCodeEmail(to: Recipient, input: LoginCodeEmailInput): Promise<boolean> {
  return deliver(to, loginCodeEmail(input), "login-code");
}

export async function sendInviteEmail(to: Recipient, input: InviteEmailInput): Promise<boolean> {
  return deliver(to, inviteEmail(input), "invite");
}

export async function sendNotificationEmail(to: Recipient, input: NotificationEmailInput): Promise<boolean> {
  return deliver(to, notificationEmail(input), "notification");
}

export async function sendTestEmail(to: Recipient, locale: Locale = defaultLocale): Promise<boolean> {
  return deliver(to, testEmail(locale), "test");
}

/** Sends a pre-rendered message (sweep-mode dispatch sends queued jobs directly, without pg-boss). */
export async function sendRawEmail(to: Recipient, message: { subject: string; text: string; html: string }): Promise<boolean> {
  return deliver(to, message, "raw");
}
