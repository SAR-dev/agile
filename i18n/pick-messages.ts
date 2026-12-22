import { applyAppName, getBranding } from "@/lib/branding";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";
import type { Locale } from "./config";

/**
 * Per-segment message slicing for NextIntlClientProvider.
 *
 * Server components always translate from the full request catalog
 * (i18n/request.ts); only the payload serialized to the browser is sliced.
 * Without slicing, every document embeds both full catalogs' active locale
 * (~44 KB gz for en) although each segment's client components use a
 * handful of namespaces. Layouts/pages wrap their subtree in a nested
 * provider carrying just the namespaces that subtree's client components
 * reference; the root layout carries BASE_NAMESPACES for the chrome that
 * wraps everything (announcement banner, toaster guard, error pages,
 * SiteNavbar on public pages).
 *
 * tests/i18n/client-messages.test.ts scans the client components per
 * segment and fails if a referenced namespace is not covered here — keep
 * the lists in sync when adding translated client components.
 *
 * Server-only module: import it from layouts/pages (server components),
 * never from a "use client" file (it would pull both catalogs client-side).
 */
const catalogs: Record<Locale, Record<string, unknown>> = { en, ja };

/** Namespaces used by root-layout chrome and public-page shell pieces. */
export const BASE_NAMESPACES = ["common", "errors", "system", "sharedUi", "enums", "landing", "auth", "nav", "languages", "weekdays"];

/** Namespaces only the marketing page, docs page and showcase use. */
const PUBLIC_ONLY_NAMESPACES = ["showcase", "dockerDocs", "keyboard", "platform", "preview", "sample", "selfHosting", "security"];

/** Every top-level namespace except the public/showcase-only ones (workspace, account, admin segments). */
export const APP_NAMESPACES: string[] = Object.keys(en).filter((ns) => !PUBLIC_ONLY_NAMESPACES.includes(ns));

/** Landing page: base chrome plus the marketing sections' namespaces (`editor`/`issues` power the try-the-editor demo and its lightbox). */
export const MARKETING_NAMESPACES = [
  ...BASE_NAMESPACES,
  "ai",
  "board",
  "calendarView",
  "disclosure",
  "editor",
  "home",
  "issues",
  "keyboard",
  "meetings",
  "myDay",
  "reports",
  "sprints",
  "todos",
  "uploads",
  "showcase",
  "wiki",
  "platform",
  "preview",
  "sample",
  "security",
  "selfHosting",
];

/** Login / auth pages (plus the account-namespace auth panels they render). */
export const AUTH_NAMESPACES = [...BASE_NAMESPACES, "account"];

/** Public Docker docs page. */
export const DOCKER_DOCS_NAMESPACES = [...BASE_NAMESPACES, "dockerDocs"];

/** Workspace picker (/w). */
export const PICKER_NAMESPACES = [...BASE_NAMESPACES, "workspaces"];

/** The showcase renders demos for every feature, so it keeps the full catalog. */
export const SHOWCASE_NAMESPACES: string[] = Object.keys(en);

/** Returns only the requested top-level namespaces of one locale's catalog. */
export function pickMessages(locale: string, namespaces: readonly string[]): Record<string, unknown> {
  const catalog = catalogs[locale as Locale] ?? catalogs.en;
  const picked: Record<string, unknown> = {};
  for (const ns of namespaces) {
    if (ns in catalog) picked[ns] = catalog[ns];
  }
  return applyAppName(picked, getBranding().appName);
}
