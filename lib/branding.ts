import "server-only";

import { env } from "@/lib/env";
import type { Theme } from "@/lib/theme";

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
export function brandColorCss(color: string, theme: Theme = "light"): string {
  const light = `html:root{--primary:${color};--ring:${color};--type-story:${color};--primary-foreground:white;--primary-strong:color-mix(in srgb,${color} 80%,black);--primary-subtle:color-mix(in srgb,${color} 10%,white)}`;
  if (theme === "light") return light;
  // Lighten the brand colour for dark surfaces so it stays legible, then pick
  // the foreground ink with the stronger WCAG contrast against that lightened hue.
  const rgb = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  const dark = rgb.map((c) => Math.round(c + (255 - c) * 0.45));
  const lum = (c: number[]) => {
    const f = c.map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  };
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const darkL = lum(dark);
  const foreground = ratio(darkL, lum([12, 32, 29])) >= ratio(darkL, lum([236, 231, 222])) ? "rgb(12 32 29)" : "rgb(236 231 222)";
  const primary = `rgb(${dark.join(" ")})`;
  const overrides = [
    `--primary:${primary}`,
    `--ring:${primary}`,
    `--type-story:${primary}`,
    `--primary-foreground:${foreground}`,
    `--primary-strong:color-mix(in srgb, ${primary} 85%, white)`,
    `--primary-subtle:color-mix(in srgb, ${primary} 18%, rgb(27 25 22))`,
  ].join(";");
  const darkRules = `html:root[data-theme="dark"]{${overrides}}`;
  const systemRules = `@media (prefers-color-scheme: dark){html:root[data-theme="system"]{${overrides}}}`;
  const printRules = `@media print{html:root[data-theme="dark"],html:root[data-theme="system"]{--primary:${color};--ring:${color};--type-story:${color};--primary-foreground:white;--primary-strong:color-mix(in srgb,${color} 80%,black);--primary-subtle:color-mix(in srgb,${color} 10%,white)}}`;
  return light + darkRules + systemRules + printRules;
}
