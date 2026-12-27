import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { isMobileBlocked } from "@/lib/nav/mobile-policy";

/**
 * A static CSP is the second line of defence after TipTap JSON validation and
 * HTML sanitising. Next.js emits inline Flight scripts and React emits inline
 * style attributes, so `unsafe-inline` is required for scripts and styles;
 * a nonce would force dynamic rendering and break cacheComponents/PPR.
 * `strict-dynamic` must not be added without nonces: browsers then ignore
 * `'self'`/`'unsafe-inline'` and block every script, so pages never hydrate.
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
  // draw.io embed: only the single configured diagrams origin may be framed,
  // and only when DIAGRAMS_URL is set (unset keeps the default-src fallback).
  const diagramsOrigin = originOf(env.DIAGRAMS_URL ?? "");
  const frameSrc = diagramsOrigin ? [`frame-src 'self' ${diagramsOrigin}`] : [];
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' only lets WebAssembly compile (never JS eval): the sketch editor
    // (Excalidraw) subsets fonts with a wasm module when it exports a drawing to SVG.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${sources}`,
    "font-src 'self' data:",
    `connect-src 'self'${sources}${dev ? " ws: wss:" : ""}`,
    `media-src 'self' blob:${sources}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...frameSrc,
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const CSP = contentSecurityPolicy();
const GUARDED = /^\/(w|admin|account|feedback)(\/|$)/;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Send signed-out visitors to sign in, and bring them back to where they were.
  // A stale/invalid cookie still falls through to the page guards, which redirect.
  if (GUARDED.test(pathname) && !request.cookies.has("__Host-session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  // One central mobile policy. The cookie is kept in sync by MobileViewportSync;
  // Sec-CH-Viewport-Width covers the first request where the cookie is not set yet.
  const hintWidth = Number(request.headers.get("sec-ch-viewport-width"));
  const mobile = request.cookies.get("mobile")?.value === "1" || (Number.isFinite(hintWidth) && hintWidth > 0 && hintWidth < 768);
  if (mobile && pathname !== "/desktop-only" && isMobileBlocked(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/desktop-only";
    url.search = `?from=${encodeURIComponent(pathname + search)}`;
    return NextResponse.rewrite(url);
  }

  const response = NextResponse.next();
  response.headers.set("Accept-CH", "Sec-CH-Viewport-Width");
  response.headers.set("Content-Security-Policy", CSP);
  response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  response.headers.set("X-Content-Type-Options", "nosniff");
  // Feed subscription URLs carry a bearer token in the path, so never leak a referrer.
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  return response;
}

export const config = {
  matcher: ["/(.*)"],
};
