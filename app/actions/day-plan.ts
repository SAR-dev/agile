"use server";

import { z } from "zod";
import { acknowledgeDayPlanNotice, assertDayPlanNotice, dayPlanNoticeSeen } from "@/lib/day-plan/notice";
import { dailyReport, listDay, rangeReport } from "@/lib/day-plan/reports";
import { calendarDaySchema, planSourceTypeSchema, timeZoneSchema } from "@/lib/day-plan/schemas";
import { searchPlanSources } from "@/lib/day-plan/search";
import {
  addItem,
  addTextItem,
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
} from "@/lib/day-plan/service";
import { planSuggestions } from "@/lib/day-plan/suggestions";
import { teamDay } from "@/lib/day-plan/team";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { defineAction, signedInOnly } from "./_define";
import { refreshWorkspacePages } from "./_result";

/** Day plan is per person: any workspace member may use it; day and range reads are always the caller's own. */
const member = (ctx: Ctx, data: { workspaceId: string }) => assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
const workspaceId = (data: { workspaceId: string }) => data.workspaceId;

const base = { workspaceId: z.string().uuid() };

export const listDayPlanAction = defineAction({
  name: "dayPlan.list",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    timeZone: timeZoneSchema,
  }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => listDay(ctx, data.workspaceId, data),
});

export const dayPlanReportAction = defineAction({
  name: "dayPlan.report",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    timeZone: timeZoneSchema,
  }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => dailyReport(ctx, data.workspaceId, data),
});

export const dayPlanRangeReportAction = defineAction({
  name: "dayPlan.rangeReport",
  schema: z.object({
    ...base,
    from: calendarDaySchema,
    to: calendarDaySchema,
    timeZone: timeZoneSchema,
  }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => rangeReport(ctx, data.workspaceId, data),
});

export const searchDayPlanSourcesAction = defineAction({
  name: "dayPlan.searchSources",
  schema: z.object({ ...base, workspaceSlug: z.string().min(1), query: z.string().max(200) }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => searchPlanSources(ctx, data.workspaceId, data.workspaceSlug, data.query),
});

export const addDayPlanItemAction = defineAction({
  name: "dayPlan.addItem",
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
    await assertDayPlanNotice(ctx);
    const item = await addItem(ctx, data.workspaceId, { ...data, day: data.day ?? (await todayFor(ctx)) });
    refreshWorkspacePages();
    return item;
  },
});

export const addDayPlanTextItemAction = defineAction({
  name: "dayPlan.addTextItem",
  schema: z.object({
    ...base,
    day: calendarDaySchema.optional(),
    text: z.string().trim().min(1).max(200),
    hidden: z.boolean().optional(),
  }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertDayPlanNotice(ctx);
    const item = await addTextItem(ctx, data.workspaceId, { ...data, day: data.day ?? (await todayFor(ctx)) });
    refreshWorkspacePages();
    return item;
  },
});

export const planSuggestionsAction = defineAction({
  name: "dayPlan.suggestions",
  schema: z.object({ ...base, day: calendarDaySchema.optional(), timeZone: timeZoneSchema }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => planSuggestions(ctx, data.workspaceId, data),
});

export const removeDayPlanItemAction = defineAction({
  name: "dayPlan.removeItem",
  schema: z.object({ ...base, itemId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await removeItem(ctx, data.workspaceId, data.itemId);
    refreshWorkspacePages();
    return result;
  },
});

export const moveDayPlanItemAction = defineAction({
  name: "dayPlan.moveItem",
  schema: z.object({ ...base, itemId: z.string().uuid(), afterId: z.string().uuid().nullable(), beforeId: z.string().uuid().nullable() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await moveItem(ctx, data.workspaceId, data.itemId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const hideDayPlanItemAction = defineAction({
  name: "dayPlan.hideItem",
  schema: z.object({ ...base, itemId: z.string().uuid(), hidden: z.boolean() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await setItemHidden(ctx, data.workspaceId, data.itemId, data.hidden);
    refreshWorkspacePages();
    return result;
  },
});

export const hideDayPlanMeetingAction = defineAction({
  name: "dayPlan.hideMeeting",
  schema: z.object({ ...base, meetingId: z.string().uuid(), day: calendarDaySchema, hidden: z.boolean() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await setMeetingHidden(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const updateDayPlanItemAction = defineAction({
  name: "dayPlan.updateItem",
  schema: z.object({
    ...base,
    itemId: z.string().uuid(),
    note: z.string().max(2000).nullable().optional(),
    status: z.enum(["planned", "done", "dropped"]).optional(),
    plannedStartsAt: z.coerce.date().nullable().optional(),
    plannedEndedAt: z.coerce.date().nullable().optional(),
    blocked: z.boolean().optional(),
    blockerReason: z.string().max(200).nullable().optional(),
  }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await updateItem(ctx, data.workspaceId, data.itemId, data);
    refreshWorkspacePages();
    return result;
  },
});

export const startDayPlanSessionAction = defineAction({
  name: "dayPlan.start",
  schema: z.object({ ...base, itemId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertDayPlanNotice(ctx);
    const session = await startSession(ctx, data.workspaceId, data.itemId);
    refreshWorkspacePages();
    return session;
  },
});

export const startDayPlanForSourceAction = defineAction({
  name: "dayPlan.startForSource",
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
    await assertDayPlanNotice(ctx);
    const result = await startForSource(ctx, data.workspaceId, { ...data, day: data.day ?? (await todayFor(ctx)) });
    refreshWorkspacePages();
    return result;
  },
});

export const runningDayPlanSourceAction = defineAction({
  name: "dayPlan.runningForSource",
  schema: z.object({ ...base, sourceType: planSourceTypeSchema, sourceId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => runningForSource(ctx, data.workspaceId, data),
});

export const endDayPlanSessionAction = defineAction({
  name: "dayPlan.end",
  schema: z.object({ ...base, sessionId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const session = await endSession(ctx, data.workspaceId, data.sessionId);
    refreshWorkspacePages();
    return session;
  },
});

export const editDayPlanSessionAction = defineAction({
  name: "dayPlan.editSession",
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

export const deleteDayPlanSessionAction = defineAction({
  name: "dayPlan.deleteSession",
  schema: z.object({ ...base, sessionId: z.string().uuid() }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    const result = await deleteSession(ctx, data.workspaceId, data.sessionId);
    refreshWorkspacePages();
    return result;
  },
});

export const carryOverDayPlanAction = defineAction({
  name: "dayPlan.carryOver",
  schema: z.object({ ...base, fromDay: calendarDaySchema, toDay: calendarDaySchema }),
  authorize: member,
  workspaceId,
  run: async (ctx, data) => {
    await assertDayPlanNotice(ctx);
    const result = await carryOver(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return result;
  },
});

/** Whether the first-use visibility notice was confirmed (any signed-in user, their own flag). */
export const dayPlanNoticeAction = defineAction({
  name: "dayPlan.notice",
  schema: z.object({}),
  authorize: signedInOnly,
  run: async (ctx) => ({ seen: await dayPlanNoticeSeen(ctx) }),
});

export const acknowledgeDayPlanNoticeAction = defineAction({
  name: "dayPlan.acknowledgeNotice",
  schema: z.object({}),
  authorize: signedInOnly,
  run: (ctx) => acknowledgeDayPlanNotice(ctx),
});

/** The team view's day for anyone in the workspace (hidden items stay out). */
export const teamDayAction = defineAction({
  name: "dayPlan.teamDay",
  schema: z.object({ ...base, day: calendarDaySchema.optional(), timeZone: timeZoneSchema }),
  authorize: member,
  workspaceId,
  run: (ctx, data) => teamDay(ctx, data.workspaceId, data),
});
