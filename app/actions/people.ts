"use server";

import { getUserTimeZone } from "@/lib/auth/user";
import { checkAvailability } from "@/lib/people/availability";
import { addLeave, removeLeave } from "@/lib/people/leave";
import { addLeaveSchema, availabilitySchema, removeLeaveSchema } from "@/lib/people/schemas";
import { assertCan } from "@/lib/permissions/can";
import { defineAction } from "./_define";
import { refreshWorkspacePages } from "./_result";

export const checkAvailabilityAction = defineAction({
  name: "people.availability",
  schema: availabilitySchema,
  authorize: (ctx, data) => assertCan(ctx, "meeting:view", { workspaceId: data.workspaceId }),
  workspaceId: (data) => data.workspaceId,
  run: async (ctx, data) => checkAvailability(ctx, data.workspaceId, data, await getUserTimeZone(ctx.userId).catch(() => "UTC")),
});

export const addLeaveAction = defineAction({
  name: "people.addLeave",
  schema: addLeaveSchema,
  authorize: (ctx, data) => assertCan(ctx, "meeting:edit", { workspaceId: data.workspaceId }),
  workspaceId: (data) => data.workspaceId,
  run: async (ctx, data) => {
    await addLeave(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return null;
  },
});

export const removeLeaveAction = defineAction({
  name: "people.removeLeave",
  schema: removeLeaveSchema,
  authorize: (ctx, data) => assertCan(ctx, "meeting:edit", { workspaceId: data.workspaceId }),
  workspaceId: (data) => data.workspaceId,
  run: async (ctx, data) => {
    await removeLeave(ctx, data.workspaceId, data.leaveId);
    refreshWorkspacePages();
    return null;
  },
});
