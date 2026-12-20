"use server";

import { listEventsPage } from "@/lib/issues/read-model";
import { listActivityPageSchema } from "@/lib/issues/schemas";
import { assertCan } from "@/lib/permissions/can";
import { defineAction } from "./_define";

/** Older activity for the Activity tab: events before the oldest one already loaded, newest first. */
export const listActivityPageAction = defineAction({
  name: "issues.listActivity",
  schema: listActivityPageSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "issue:view", { workspaceId: data.workspaceId }),
  run: (ctx, data) => listEventsPage(ctx, data.workspaceId, data.key, data.before),
});
