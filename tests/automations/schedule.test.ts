import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { ticketTemplates } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { parseSchedule, scanScheduledRules } from "@/lib/automations/schedule";
import { createRecurringRule, createRule, listRecurringRules, updateRule } from "@/lib/automations/service";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { listTickets } from "@/lib/tickets/read-model";
import { createTicketTemplate } from "@/lib/tickets/templates";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  await ensureDefaultTypes(workspace.id);
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const [taskType] = await db
    .select({ id: IT.id })
    .from(IT)
    .where(and(eq(IT.workspaceId, workspace.id), eq(IT.key, "task")))
    .limit(1);
  if (!taskType) throw new Error("task type missing");
  const template = await createTicketTemplate(ctxFor(owner.id, "owner"), workspace.id, "ENG", {
    name: "Weekly bug",
    typeId: taskType.id,
    title: "Recurring bug",
    description: "details",
    checklist: [{ label: "Step one" }],
    subtasks: [{ title: "Follow up", checklist: [] }],
    customFields: {},
    isDefault: false,
  });
  return {
    owner,
    member,
    workspace,
    project,
    template,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    ctxFor,
  };
}

const WEEKLY_MONDAY = { cadence: "weekly", weekdays: [1], monthDay: 1, startDate: "2026-01-05" };
const DAILY = { cadence: "daily", weekdays: [], monthDay: 1, startDate: "2026-01-05" };

async function titlesWith(s: { workspace: { id: string }; ownerCtx: Ctx }, title: string) {
  const rows = await listTickets(s.ownerCtx, s.workspace.id, "ENG", { limit: 200 });
  return rows.filter((row) => row.title === title);
}

beforeEach(async () => {
  await resetTestDb();
});

describe("recurring tickets (B4)", () => {
  it("validates schedule shapes", () => {
    expect(parseSchedule(WEEKLY_MONDAY)).toEqual(WEEKLY_MONDAY);
    expect(() => parseSchedule({ cadence: "weekly", weekdays: [], monthDay: 1, startDate: "2026-01-05" })).toThrow(ValidationError);
    expect(() => parseSchedule({ cadence: "hourly", weekdays: [], monthDay: 1, startDate: "2026-01-05" })).toThrow(ValidationError);
    expect(() => parseSchedule({ cadence: "monthly", weekdays: [], monthDay: 0, startDate: "2026-01-05" })).toThrow(ValidationError);
    expect(() => parseSchedule("nope")).toThrow(ValidationError);
  });

  it("creates a schedule rule as the owner only, with a computed next run", async () => {
    const s = await setup();
    await expect(createRecurringRule(s.memberCtx, s.workspace.id, "ENG", s.template.id, WEEKLY_MONDAY)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    const rule = await createRecurringRule(s.ownerCtx, s.workspace.id, "ENG", s.template.id, WEEKLY_MONDAY);
    expect(rule.trigger).toBe("schedule");
    expect(rule.templateName).toBe("Weekly bug");
    expect(rule.actions).toEqual([{ type: "create_from_template", templateId: s.template.id }]);
    expect(rule.nextRunAt).not.toBeNull();
    // 2026-01-05 is a Monday; the first run on/after now with a past start is the next Monday.
    if (rule.nextRunAt) expect(new Date(rule.nextRunAt).getUTCDay()).toBe(1);

    expect((await listRecurringRules(s.ownerCtx, s.workspace.id, "ENG")).map((row) => row.id)).toEqual([rule.id]);
  });

  it("rejects malformed schedule rules at the service boundary", async () => {
    const s = await setup();
    await expect(
      createRule(s.ownerCtx, s.workspace.id, {
        name: "bad",
        trigger: "schedule",
        conditions: [{ field: "schedule", op: "eq", value: WEEKLY_MONDAY }],
        actions: [{ type: "set_status", status: "done" }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRule(s.ownerCtx, s.workspace.id, {
        name: "bad2",
        trigger: "ticket.created",
        actions: [{ type: "create_from_template", templateId: s.template.id }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRule(s.ownerCtx, s.workspace.id, {
        name: "bad3",
        trigger: "schedule",
        actions: [{ type: "create_from_template", templateId: s.template.id }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(automationRules)).toHaveLength(0);
  });

  it("scan creates the templated ticket once per due date and advances the claim", async () => {
    const s = await setup();
    const rule = await createRecurringRule(s.ownerCtx, s.workspace.id, "ENG", s.template.id, WEEKLY_MONDAY);
    await db
      .update(automationRules)
      .set({ nextRunAt: new Date("2026-01-05T00:00:00Z") })
      .where(eq(automationRules.id, rule.id));

    const asOf = new Date("2026-01-05T12:00:00Z");
    expect(await scanScheduledRules(asOf)).toEqual({ fired: 1 });
    const created = await titlesWith(s, "Recurring bug");
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ checklistTotal: 1, childTotal: 1 });

    const [row] = await db.select().from(automationRules).where(eq(automationRules.id, rule.id));
    expect(row?.lastRunAt).not.toBeNull();
    expect(row?.nextRunAt?.toISOString()).toBe("2026-01-12T00:00:00.000Z");

    // A second scan for the same day does not refire.
    expect(await scanScheduledRules(asOf)).toEqual({ fired: 0 });
    expect(await titlesWith(s, "Recurring bug")).toHaveLength(1);
  });

  it("catches up missed daily runs, capped by the claim loop, and skips disabled rules", async () => {
    const s = await setup();
    const rule = await createRecurringRule(s.ownerCtx, s.workspace.id, "ENG", s.template.id, DAILY);
    await db
      .update(automationRules)
      .set({ nextRunAt: new Date("2026-01-05T00:00:00Z") })
      .where(eq(automationRules.id, rule.id));

    expect(await scanScheduledRules(new Date("2026-01-07T12:00:00Z"))).toEqual({ fired: 3 });
    expect(await titlesWith(s, "Recurring bug")).toHaveLength(3);
    const [row] = await db.select().from(automationRules).where(eq(automationRules.id, rule.id));
    expect(row?.nextRunAt?.toISOString()).toBe("2026-01-08T00:00:00.000Z");

    await db.update(automationRules).set({ enabled: false }).where(eq(automationRules.id, rule.id));
    expect(await scanScheduledRules(new Date("2026-01-20T12:00:00Z"))).toEqual({ fired: 0 });
    expect(await titlesWith(s, "Recurring bug")).toHaveLength(3);
  });

  it("skips occurrences whose template was deleted, without throwing or refiring", async () => {
    const s = await setup();
    const rule = await createRecurringRule(s.ownerCtx, s.workspace.id, "ENG", s.template.id, WEEKLY_MONDAY);
    await db.delete(ticketTemplates).where(eq(ticketTemplates.id, s.template.id));
    await db
      .update(automationRules)
      .set({ nextRunAt: new Date("2026-01-05T00:00:00Z") })
      .where(eq(automationRules.id, rule.id));

    expect(await scanScheduledRules(new Date("2026-01-05T12:00:00Z"))).toEqual({ fired: 0 });
    expect(await titlesWith(s, "Recurring bug")).toEqual([]);
    const [row] = await db.select().from(automationRules).where(eq(automationRules.id, rule.id));
    expect(row?.nextRunAt?.toISOString()).toBe("2026-01-12T00:00:00.000Z");
    expect(await db.select().from(tickets)).toHaveLength(0);
  });
  it("resuming a paused rule restarts the cadence instead of back-filling the paused days", async () => {
    const s = await setup();
    const rule = await createRecurringRule(s.ownerCtx, s.workspace.id, "ENG", s.template.id, DAILY);
    // The rule is stale: its claim sits far in the past, as it would after a long pause.
    await db
      .update(automationRules)
      .set({ nextRunAt: new Date("2026-01-05T00:00:00Z") })
      .where(eq(automationRules.id, rule.id));

    await updateRule(s.ownerCtx, s.workspace.id, rule.id, { enabled: false });
    const resumed = await updateRule(s.ownerCtx, s.workspace.id, rule.id, { enabled: true });

    expect(resumed.nextRunAt).not.toBeNull();
    expect(new Date(resumed.nextRunAt ?? 0).getTime()).toBeGreaterThanOrEqual(Date.now() - 86_400_000);
    // Scanning well after the paused window creates nothing for the paused days.
    expect(await scanScheduledRules(new Date("2026-01-20T12:00:00Z"))).toEqual({ fired: 0 });
    expect(await titlesWith(s, "Recurring bug")).toEqual([]);
  });
});
