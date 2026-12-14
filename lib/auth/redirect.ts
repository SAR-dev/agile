import { NextResponse } from "next/server";
import { env } from "@/lib/env";

/**
 * Only same-origin absolute paths are accepted, so `next` cannot become an
 * open redirect. Rejects control/whitespace characters and backslashes
 * (browsers normalize `/\t/evil.com` to an external origin), then verifies
 * resolution against a dummy origin leaves the origin unchanged.
 */
export function safeNext(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are exactly what this rejects
  if (/[\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    if (new URL(value, "http://dummy.invalid").origin !== "http://dummy.invalid") return null;
  } catch {
    return null;
  }
  return value;
}

/** Absolute redirect response for a same-app path (OIDC flows). */
export function oidcRedirect(path: string): NextResponse {
  return NextResponse.redirect(new URL(path, env.APP_URL));
}

/**
 * Where a sign-in lands when no explicit `next` target wins: system admins
 * operate `/admin`, everyone else picks a workspace at `/w` (which stays
 * reachable from the shell for admins too).
 */
export function defaultHomePath(isSystemAdminUser: boolean): string {
  return isSystemAdminUser ? "/admin" : "/w";
}

/** Sign-in URL that returns the visitor to `target` afterwards. */
export function loginHref(target: string): string {
  return `/login?next=${encodeURIComponent(target)}`;
}
