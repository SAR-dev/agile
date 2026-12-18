import type { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import type { Ctx } from "@/lib/permissions/can";
import { type ActionMeta, requireCtx, runAction } from "./_result";

/**
 * Declares a server action in one place: parse input, require a session, authorize, run.
 * `authorize` is required, so forgetting the permission check is a type error instead of a
 * review comment. It also gives every unexpected failure the action name, user and workspace.
 *
 * Use it in a "use server" file as `export const fooAction = defineAction({ ... })`.
 * The returned function is async, which is all Next requires of a "use server" export.
 */
type DefineActionOptions<S extends z.ZodType, T> = {
  /** Stable name for logs, for example "comments.create". */
  name: string;
  schema: S;
  /** Throws when the caller may not do this (use `assertCan`). `signedInOnly` is the explicit "any signed-in user". */
  authorize: (ctx: Ctx, data: z.output<S>) => void;
  /** Where the workspace id lives in the input, for log context only. */
  workspaceId?: (data: z.output<S>) => string | undefined;
  run: (ctx: Ctx, data: z.output<S>) => Promise<T>;
};

/** For actions any signed-in user may call on their own data. Greppable on purpose. */
export const signedInOnly = (): void => {};

export function defineAction<S extends z.ZodType, T>(options: DefineActionOptions<S, T>): (input: unknown) => Promise<ActionResult<T>> {
  return async (input: unknown) => {
    const meta: ActionMeta = { action: options.name };
    return runAction(async () => {
      const data = options.schema.parse(input);
      meta.workspaceId = options.workspaceId?.(data);
      const ctx = await requireCtx();
      meta.userId = ctx.userId;
      options.authorize(ctx, data);
      return options.run(ctx, data);
    }, meta);
  };
}
