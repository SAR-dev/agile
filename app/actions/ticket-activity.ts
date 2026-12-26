"use server";

import { assertCan } from "@/lib/permissions/can";
import { listEventsPage } from "@/lib/tickets/read-model";
import { listActivityPageSchema } from "@/lib/tickets/schemas";
import { defineAction } from "./_define";

/** Older activity for the Activity tab: events before the oldest one already loaded, newest first. */
export const listActivityPageAction = defineAction({
  name: "tickets.listActivity",
  schema: listActivityPageSchema,
  workspaceId: (data) => data.workspaceId,
  authorize: (ctx, data) => assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId }),
  run: (ctx, data) => listEventsPage(ctx, data.workspaceId, data.key, data.before),
});
