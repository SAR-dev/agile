import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";

/**
 * A static CSP is the second line of defence after TipTap JSON validation and
 * HTML sanitising. Next.js emits inline Flight scripts and React emits inline
 * style attributes, so `unsafe-inline` is required for scripts and styles;
 * a nonce would force dynamic rendering and break cacheComponents/PPR.
 *
 * Set at request time rather than in next.config.ts so the Docker image (built
 * before runtime env is loaded) still sees the configured files.<DOMAIN> host.
 */
function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV === "development";
  const fileOrigin = originOf(env.RUSTFS_PUBLIC_ENDPOINT);
  const sources = fileOrigin && fileOrigin !== env.APP_URL ? ` ${fileOrigin}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${sources}`,
    "font-src 'self' data:",
    `connect-src 'self'${sources}${dev ? " ws: wss:" : ""}`,
    `media-src 'self' blob:${sources}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const CSP = contentSecurityPolicy();

export function proxy(_request: NextRequest) {
  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", CSP);
  return response;
}

export const config = {
  matcher: ["/(.*)"],
};
