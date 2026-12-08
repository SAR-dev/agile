import { NextResponse } from "next/server";
import type { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getSession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export const GENERIC_CODE_MESSAGE = "If this email is registered, we sent a code.";

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<{ ok: true; data: z.infer<S> } | { ok: false }> {
  try {
    const parsed = schema.safeParse(await request.json());
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const from = new URL(origin);
    const app = new URL(env.APP_URL);
    return from.host === app.host && from.protocol === app.protocol;
  } catch {
    return false;
  }
}

/** "pending" is only for the 2FA verification endpoint; other routes reject it. */
export async function sessionFor(kind: "any" | "pending" | "verified" = "verified") {
  const session = await getSession();
  if (!session) return null;
  if (kind === "pending" && !session.mfaPending) return null;
  if (kind === "verified" && session.mfaPending) return null;
  return session;
}

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data } satisfies ActionResult<T>, { status });
}

export function jsonFail(code: string, message: string, status = 400) {
  return NextResponse.json({ ok: false, error: { code, message } } satisfies ActionResult<never>, { status });
}

/** Typed errors become safe JSON; unexpected errors are logged without secrets. */
export function authError(error: unknown) {
  if (error instanceof RateLimitError) return jsonFail("rate_limited", "Too many attempts, try again later", 429);
  if (error instanceof ValidationError || error instanceof NotFoundError || error instanceof ForbiddenError) {
    return jsonFail("validation", error.message, 400);
  }
  logger.error({ err: error }, "auth handler failed");
  return jsonFail("error", "Request could not be completed", 500);
}

/** Route handlers use the same Postgres-backed limiter as the auth services. */
export async function rateLimitGuard(key: string, limit: number, windowMs: number) {
  try {
    await checkRateLimit(key, limit, windowMs);
    return null;
  } catch (error) {
    return authError(error);
  }
}

export function originGuard(request: Request) {
  return isAllowedOrigin(request) ? null : jsonFail("forbidden", "Invalid origin", 403);
}

/** Never trust a forwarded IP without checking that it looks like an address. */
export function clientIp(request: Request): string {
  const candidate = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? "0.0.0.0";
  return /^[0-9a-fA-F:.]+$/.test(candidate) ? candidate : "0.0.0.0";
}

export function userAgent(request: Request): string | undefined {
  return request.headers.get("user-agent") ?? undefined;
}
