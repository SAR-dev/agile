import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { ConflictError, ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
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

export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    if (error instanceof UnauthorizedError) return fail(error.code, error.message);
    if (error instanceof ValidationError) return fail(error.code, error.message, error.fields);
    if (error instanceof ConflictError) return fail(error.code, error.message);
    if (error instanceof NotFoundError) return fail(error.code, error.message);
    if (error instanceof ForbiddenError) return fail(error.code, error.message);
    if (error instanceof RateLimitError) return fail(error.code, error.message);
    if (error instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of error.issues) fields[issue.path.join(".") || "input"] = issue.message;
      return fail("validation", "Invalid input", fields);
    }
    logger.error({ err: error }, "Unexpected server action failure");
    return fail("internal", "Something went wrong");
  }
}
