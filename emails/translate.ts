import { type AbstractIntlMessages, createTranslator } from "next-intl";
import type { Locale } from "@/i18n/config";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const catalogs = { en, ja };

type Values = Record<string, string | number | Date>;

/** The subset of the translator that emails use, without the app-wide key typing. */
export type EmailTranslator = {
  (key: string, values?: Values): string;
  rich(key: string, values?: Record<string, unknown>): string;
};

/**
 * `createTranslator` is typed against the whole app catalog. Email namespaces
 * are chosen per builder, so the call is widened once here instead of at every
 * message key.
 */
const createUntypedTranslator = createTranslator as unknown as (config: {
  locale: string;
  messages: AbstractIntlMessages;
  namespace: string;
}) => EmailTranslator;

/**
 * Email messages are translated without a request scope, so the same code
 * works in server actions, route handlers and background jobs. The catalogs
 * are imported statically so the worker bundle keeps them.
 */
export function createEmailTranslator(locale: Locale, namespace: string): EmailTranslator {
  return createUntypedTranslator({ locale, messages: catalogs[locale], namespace: `emails.${namespace}` });
}

const VERB_KEYS: Record<string, string> = {
  assigned: "verbs.assigned",
  mentioned: "verbs.mentioned",
  replied: "verbs.replied",
  commented: "verbs.commented",
  status_changed: "verbs.status_changed",
  page_commented: "verbs.page_commented",
  page_review_due: "verbs.page_review_due",
  page_published: "verbs.page_published",
  page_updated: "verbs.page_updated",
  due_soon: "verbs.due_soon",
  role_changed: "verbs.role_changed",
  meeting_invited: "verbs.meeting_invited",
  meeting_rescheduled: "verbs.meeting_rescheduled",
  meeting_reminder: "verbs.meeting_reminder",
};

/** Catalog key for the phrase that describes a notification type in an email. */
export function emailVerbKey(type: string): string {
  return VERB_KEYS[type] ?? "verbs.other";
}
