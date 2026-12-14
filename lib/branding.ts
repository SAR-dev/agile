import "server-only";

import { env } from "@/lib/env";

/** Instance branding (docs/docker.md, Branding), read from the environment at runtime. */

export const DEFAULT_LOGO_URL = "/logo.svg";
export const DEFAULT_PRIMARY_COLOR = "#0f766e";

export type Branding = {
  /** Null keeps the translated default names. */
  appName: string | null;
  tagline: string | null;
  logoUrl: string;
  primaryColor: string | null;
};

function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * A logo may be a same-origin path, or an absolute URL on the app or files
 * origin (the only image origins the CSP allows). Anything else is ignored.
 */
export function resolveLogoUrl(raw: string | undefined, appUrl: string, filesUrl: string): string {
  // Backslashes and whitespace are rewritten by URL parsers ("/\\host" becomes "//host").
  if (!raw || /[\\\s\p{Cc}]/u.test(raw)) return DEFAULT_LOGO_URL;
  if (raw.startsWith("/")) return raw.startsWith("//") ? DEFAULT_LOGO_URL : raw;
  if (!/^https?:\/\//i.test(raw)) return DEFAULT_LOGO_URL;
  const origin = originOf(raw);
  return origin && (origin === originOf(appUrl) || origin === originOf(filesUrl)) ? raw : DEFAULT_LOGO_URL;
}

export function getBranding(): Branding {
  return {
    appName: env.APP_NAME ?? null,
    tagline: env.APP_TAGLINE ?? null,
    logoUrl: resolveLogoUrl(env.APP_LOGO_URL, env.APP_URL, env.RUSTFS_PUBLIC_ENDPOINT),
    primaryColor: env.APP_PRIMARY_COLOR ?? null,
  };
}

/** Catalog strings are ICU messages, so syntax characters in a name must be quoted. */
function escapeIcu(value: string): string {
  return value.replaceAll("'", "''").replace(/[{}<>]+/g, "'$&'");
}

const NAMED_NAMESPACES = ["common", "auth", "landing"];

/** Returns a copy with `appName` replaced; the imported catalogs are never mutated. */
export function applyAppName<T extends Record<string, unknown>>(messages: T, name: string | null): T {
  if (!name) return messages;
  const copy: Record<string, unknown> = { ...messages };
  for (const ns of NAMED_NAMESPACES) {
    const section = copy[ns];
    if (section && typeof section === "object") copy[ns] = { ...section, appName: escapeIcu(name) };
  }
  return copy as T;
}

/** Tab title: the shipped string unless a name or tagline is configured. */
export function brandTitle(fallback: string): string {
  const { appName, tagline } = getBranding();
  return [appName ?? fallback, tagline].filter(Boolean).join(" · ");
}

export function brandDescription(fallback: string): string {
  return getBranding().tagline ?? fallback;
}

/** Token override for a configured primary colour; `html:root` outranks the `:root` defaults. */
export function brandColorCss(color: string): string {
  return `html:root{--primary:${color};--ring:${color};--type-story:${color};--primary-strong:color-mix(in srgb,${color} 80%,black);--primary-subtle:color-mix(in srgb,${color} 10%,white)}`;
}
