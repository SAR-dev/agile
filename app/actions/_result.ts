import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { ZodError, type ZodIssue } from "zod";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import {
  ConflictError,
  englishErrorText,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UpstreamError,
  ValidationError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";

/** Local error so actions can distinguish "no session" from "wrong role". */
class UnauthorizedError extends Error {
  readonly code = "unauthorized";
  constructor() {
    super("Sign in required");
    this.name = "UnauthorizedError";
  }
}

export async function requireCtx(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) throw new UnauthorizedError();
  return ctx;
}

export function refreshWorkspacePages(): void {
  revalidatePath("/w", "layout");
}

type TranslatableError = { key?: string; values?: Record<string, string | number>; message: string };

/**
 * Catalog text for a key in the request locale. Outside a request (CLI, worker,
 * unit tests) the English message already on the error is the fallback.
 */
async function translateError(error: TranslatableError): Promise<string> {
  if (!error.key) return error.message;
  try {
    const t = await getTranslations("errors");
    return t(error.key, error.values);
  } catch {
    return error.message;
  }
}

function zodTicketKey(ticket: ZodIssue): string | undefined {
  switch (ticket.code) {
    case "invalid_type":
      return "validation.invalidType";
    case "too_small":
      return "validation.tooSmall";
    case "too_big":
      return "validation.tooBig";
    case "invalid_format":
      return "validation.invalidFormat";
    case "invalid_value":
      return "validation.invalidValue";
    default:
      return undefined;
  }
}

/** Maps Zod tickets to `errors.validation.*` by code; custom messages are kept as written. */
async function zodFailure(error: ZodError): Promise<ActionResult<never>> {
  let t: Awaited<ReturnType<typeof getTranslations<"errors">>> | null = null;
  try {
    t = await getTranslations("errors");
  } catch {
    t = null;
  }
  const fields: Record<string, string> = {};
  let key: string | undefined;
  for (const ticket of error.issues) {
    const field = ticket.path.join(".") || "input";
    const ticketKey = zodTicketKey(ticket);
    if (!ticketKey) {
      fields[field] = ticket.message;
      continue;
    }
    key ??= ticketKey;
    fields[field] = t ? t(ticketKey) : englishErrorText(ticketKey);
  }
  return fail("validation", t ? t("invalidInput") : "Invalid input", fields, key);
}

/** Who and what an action was doing, filled in as it runs, so an unexpected failure can be traced. */
export type ActionMeta = { action: string; userId?: string; workspaceId?: string };

export async function runAction<T>(fn: () => Promise<T>, meta?: ActionMeta): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    if (error instanceof UnauthorizedError) return fail(error.code, error.message);
    if (error instanceof ValidationError) return fail(error.code, await translateError(error), error.fields, error.key);
    if (error instanceof ConflictError) return fail(error.code, await translateError(error), undefined, error.key);
    if (error instanceof NotFoundError) return fail(error.code, await translateError(error), undefined, error.key);
    if (error instanceof ForbiddenError) return fail(error.code, await translateError(error), undefined, error.key);
    if (error instanceof RateLimitError) return fail(error.code, await translateError(error), undefined, error.key);
    if (error instanceof UpstreamError) return fail(error.code, await translateError(error), undefined, error.key);
    if (error instanceof ZodError) return zodFailure(error);
    logger.error({ err: error, ...meta }, "Unexpected server action failure");
    return fail("internal", await translateError({ key: "internal", message: "Something went wrong" }));
  }
}
