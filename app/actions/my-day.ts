"use server";

import { z } from "zod";
import { acknowledgeMyDayNotice, assertMyDayNotice, myDayNoticeSeen } from "@/lib/my-day/notice";
import { dailyReport, listDay, rangeReport } from "@/lib/my-day/reports";
import { calendarDaySchema, planSourceTypeSchema, timeZoneSchema } from "@/lib/my-day/schemas";
import { searchPlanSources } from "@/lib/my-day/search";
import {
  addItem,
  carryOver,
  deleteSession,
  editSession,
  endSession,
  moveItem,
  removeItem,
  runningForSource,
  setItemHidden,
  setMeetingHidden,
  startForSource,
  startSession,
  todayFor,
  updateItem,
} from "@/lib/my-day/service";
import { teamDay } from "@/lib/my-day/team";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { defineAction, signedInOnly } from "./_define";
import { refreshWorkspacePages } from "./_result";

/** My day is per person: any workspace member may use it and read anyone who uses it (hidden items stay out). */
const member = (ctx: Ctx, data: { workspaceId: string }) => assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
const workspaceId = (data: { workspaceId: string }) => data.workspaceId;

const base = { workspaceId: z.string().uuid() };

export const listMyDayAction = defineAction({
  name: "myDay.list",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    userId: z.string().uuid().optional(),
    timeZone: timeZoneSchema,
  }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => listDay(ctx, data.workspaceId, data),
});

export const myDayReportAction = defineAction({
  name: "myDay.report",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    userId: z.string().uuid().optional(),
    timeZone: timeZoneSchema,
  }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => dailyReport(ctx, data.workspaceId, data),
});

export const myDayRangeReportAction = defineAction({
  name: "myDay.rangeReport",
  schema: z.object({
    ...base,
    from: calendarDaySchema,
    to: calendarDaySchema,
    userId: z.string().uuid().optional(),
    timeZone: timeZoneSchema,
  }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => rangeReport(ctx, data.workspaceId, data),
});

export const searchMyDaySourcesAction = defineAction({
  name: "myDay.searchSources",
  schema: z.object({ ...base, workspaceSlug: z.string().min(1), query: z.string().max(200) }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => searchPlanSources(ctx, data.workspaceId, data.workspaceSlug, data.query),
});

export const addMyDayItemAction = defineAction({
  name: "myDay.addItem",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    sourceType: planSourceTypeSchema,
    sourceId: z.string().uuid(),
    note: z.string().max(2000).optional(),
    hidden: z.boolean().optional(),
  }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertMyDayNotice(ctx);
    const item = await addItem(ctx, data.workspaceId, { ...data, day: data.day ?? (await todayFor(ctx)) });
    refreshWorkspacePages();
    return item;
  },
});

export const removeMyDayItemAction = defineAction({
  name: "myDay.removeItem",
  schema: z.object({ ...base, itemId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await removeItem(ctx, data.workspaceId, data.itemId);
    refreshWorkspacePages();
    return result;
  },
});

export const moveMyDayItemAction = defineAction({
  name: "myDay.moveItem",
  schema: z.object({ ...base, itemId: z.string().uuid(), afterId: z.string().uuid().nullable(), beforeId: z.string().uuid().nullable() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await moveItem(ctx, data.workspaceId, data.itemId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const hideMyDayItemAction = defineAction({
  name: "myDay.hideItem",
  schema: z.object({ ...base, itemId: z.string().uuid(), hidden: z.boolean() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await setItemHidden(ctx, data.workspaceId, data.itemId, data.hidden);
    refreshWorkspacePages();
    return result;
  },
});

export const hideMyDayMeetingAction = defineAction({
  name: "myDay.hideMeeting",
  schema: z.object({ ...base, meetingId: z.string().uuid(), day: calendarDaySchema, hidden: z.boolean() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await setMeetingHidden(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const updateMyDayItemAction = defineAction({
  name: "myDay.updateItem",
  schema: z.object({
    ...base,
    itemId: z.string().uuid(),
    note: z.string().max(2000).nullable().optional(),
    status: z.enum(["planned", "done", "dropped"]).optional(),
  }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await updateItem(ctx, data.workspaceId, data.itemId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const startMyDaySessionAction = defineAction({
  name: "myDay.start",
  schema: z.object({ ...base, itemId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertMyDayNotice(ctx);
    const session = await startSession(ctx, data.workspaceId, data.itemId);
    refreshWorkspacePages();
    return session;
  },
});

export const startMyDayForSourceAction = defineAction({
  name: "myDay.startForSource",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    sourceType: planSourceTypeSchema,
    sourceId: z.string().uuid(),
    hidden: z.boolean().optional(),
  }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertMyDayNotice(ctx);
    const result = await startForSource(ctx, data.workspaceId, { ...data, day: data.day ?? (await todayFor(ctx)) });
    refreshWorkspacePages();
    return result;
  },
});

export const runningMyDaySourceAction = defineAction({
  name: "myDay.runningForSource",
  schema: z.object({ ...base, sourceType: planSourceTypeSchema, sourceId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => runningForSource(ctx, data.workspaceId, data),
});

export const endMyDaySessionAction = defineAction({
  name: "myDay.end",
  schema: z.object({ ...base, sessionId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const session = await endSession(ctx, data.workspaceId, data.sessionId);
    refreshWorkspacePages();
    return session;
  },
});

export const editMyDaySessionAction = defineAction({
  name: "myDay.editSession",
  schema: z.object({
    ...base,
    sessionId: z.string().uuid(),
    startedAt: z.coerce.date().optional(),
    endedAt: z.coerce.date().nullable().optional(),
  }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const session = await editSession(ctx, data.workspaceId, data.sessionId, { startedAt: data.startedAt, endedAt: data.endedAt });
    refreshWorkspacePages();
    return session;
  },
});

export const deleteMyDaySessionAction = defineAction({
  name: "myDay.deleteSession",
  schema: z.object({ ...base, sessionId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await deleteSession(ctx, data.workspaceId, data.sessionId);
    refreshWorkspacePages();
    return result;
  },
});

export const carryOverMyDayAction = defineAction({
  name: "myDay.carryOver",
  schema: z.object({ ...base, fromDay: calendarDaySchema, toDay: calendarDaySchema }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertMyDayNotice(ctx);
    const result = await carryOver(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return result;
  },
});

/** Whether the first-use visibility notice was confirmed (any signed-in user, their own flag). */
export const myDayNoticeAction = defineAction({
  name: "myDay.notice",
  schema: z.object({}),
  authorize: signedInOnly,
  run: async (ctx) => ({ seen: await myDayNoticeSeen(ctx) }),
});

export const acknowledgeMyDayNoticeAction = defineAction({
  name: "myDay.acknowledgeNotice",
  schema: z.object({}),
  authorize: signedInOnly,
  run: (ctx) => acknowledgeMyDayNotice(ctx),
});

/** The team view's day for anyone in the workspace (hidden items stay out). */
export const teamDayAction = defineAction({
  name: "myDay.teamDay",
  schema: z.object({ ...base, day: calendarDaySchema.optional(), timeZone: timeZoneSchema }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => teamDay(ctx, data.workspaceId, data),
});
