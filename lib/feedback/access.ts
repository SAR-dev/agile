import { ForbiddenError } from "@/lib/errors";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";

/**
 * The board belongs to no workspace, so `can()` (which authorizes against one)
 * does not apply. Any signed-in user reads, posts, replies and votes; these are
 * the only two rules beyond that.
 */
export function assertCanDelete(ctx: Ctx, authorId: string): void {
  if (authorId !== ctx.userId && !isSystemAdmin(ctx)) throw new ForbiddenError("Forbidden");
}

export function assertCanSetStatus(ctx: Ctx): void {
  if (!isSystemAdmin(ctx)) throw new ForbiddenError("System admin required");
}
