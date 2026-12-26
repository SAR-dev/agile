import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { automationRules, automationRuns } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
import { projectMembers } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { changedRuleFields, fromConditionRows, scheduleRow, toConditionRows } from "@/lib/automations/form";
import { dryRunConditions } from "@/lib/automations/runs";
import { scanScheduledRules } from "@/lib/automations/schedule";
import { SCHEDULE_TICKET_CAP } from "@/lib/automations/scheduled-tickets";
import { createRule, updateRule } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

const SCHEDULE = { cadence: "daily", weekdays: [], monthDay: 1, startDate: "2026-01-05" } as const;
const comment = { type: "add_comment", body: "checked" };
const onSchedule = { field: "schedule", op: "eq", value: SCHEDULE };
const isBug = { field: "type", op: "eq", value: "bug" };

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const other = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "owner" });
  const eng = await createProject({ workspaceId: workspace.id, key: "ENG" });
  await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const ticket = (projectKey: string, type = "bug") => create(ctx, workspace.id, { projectKey, type, title: `${projectKey} ${type}` });
  const rule = (input: Record<string, unknown> = {}) =>
    createRule(ctx, workspace.id, { name: "rule", trigger: "ticket.created", actions: [comment], ...input });
  const commented = async () => (await db.select().from(comments)).map((row) => ({ ticketId: row.ticketId, author: row.authorId }));
  const stored = async (id: string) => (await db.select().from(automationRules).where(eq(automationRules.id, id)))[0];
  const leave = (userId: string) =>
    db.delete(memberships).where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, userId)));
  return { owner, other, workspace, eng, ctx, ticket, rule, commented, stored, leave };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project rules", () => {
  it("run only for their project's tickets", async () => {
    const s = await setup();
    await s.rule({ projectId: s.eng.id });
    await s.ticket("OPS");
    const inside = await s.ticket("ENG");
    expect((await s.commented()).map((row) => row.ticketId)).toEqual([inside.id]);
  });

  it("limit a dry run and reject a project of another workspace", async () => {
    const s = await setup();
    await s.ticket("ENG");
    await s.ticket("OPS");
    expect((await dryRunConditions(s.ctx, s.workspace.id, [isBug], s.eng.id)).matched).toBe(1);
    const stranger = await createWorkspace({ ownerId: s.owner.id });
    const foreign = await createProject({ workspaceId: stranger.id, key: "FOR" });
    await expect(s.rule({ projectId: foreign.id })).rejects.toThrow(ValidationError);
  });
});

describe("rule actor", () => {
  it("lends the chosen person's identity and audits the change", async () => {
    const s = await setup();
    const rule = await s.rule({ actorId: s.other.id });
    await s.ticket("ENG");
    expect((await s.commented()).map((row) => row.author)).toEqual([s.other.id]);
    await updateRule(s.ctx, s.workspace.id, rule.id, { actorId: null });
    const entries = await db.select().from(adminAudit).orderBy(adminAudit.createdAt);
    expect(entries.map((entry) => entry.detail)).toMatchObject([
      { from: s.owner.id, to: s.other.id },
      { from: s.other.id, to: s.owner.id },
    ]);
  });

  it("must be a member", async () => {
    const s = await setup();
    const outsider = await createUser();
    await expect(s.rule({ actorId: outsider.id })).rejects.toThrow(ValidationError);
  });

  it("switches the rule off once, with a reason, after leaving", async () => {
    const s = await setup();
    const rule = await s.rule({ actorId: s.other.id });
    await s.leave(s.other.id);
    await s.ticket("ENG");
    await s.ticket("ENG");
    expect(await s.commented()).toEqual([]);
    expect(await s.stored(rule.id)).toMatchObject({ enabled: false, disabledReason: "actor_left" });
    // Departure disables the rule in the database, so no run is logged at all.
    const runs = await db.select().from(automationRuns);
    expect(runs).toHaveLength(0);

    await expect(updateRule(s.ctx, s.workspace.id, rule.id, { enabled: true })).rejects.toThrow(ValidationError);
    const fixed = await updateRule(s.ctx, s.workspace.id, rule.id, { actorId: null, enabled: true });
    expect(fixed).toMatchObject({ enabled: true, disabledReason: null });
  });
});

describe("scheduled rules on existing tickets", () => {
  const schedule = (s: Awaited<ReturnType<typeof setup>>, input: Record<string, unknown> = {}) =>
    s.rule({ trigger: "schedule", conditions: [onSchedule, isBug], ...input });

  it("act on matching tickets once per run date", async () => {
    const s = await setup();
    const bug = await s.ticket("ENG");
    await s.ticket("ENG", "story");
    await s.ticket("OPS");
    await schedule(s, { projectId: s.eng.id });
    expect(await scanScheduledRules()).toEqual({ fired: 1 });
    expect(await scanScheduledRules()).toEqual({ fired: 0 });
    expect((await s.commented()).map((row) => row.ticketId)).toEqual([bug.id]);
  });

  it("do not run twice when two scans race", async () => {
    const s = await setup();
    await s.ticket("ENG");
    await schedule(s);
    await Promise.all([scanScheduledRules(), scanScheduledRules()]);
    expect(await s.commented()).toHaveLength(1);
  });

  it("leave out restricted projects the actor cannot see", async () => {
    const s = await setup();
    const member = await createUser();
    await createMembership({ workspaceId: s.workspace.id, userId: member.id, role: "member" });
    await db.insert(projectMembers).values({ projectId: s.eng.id, userId: s.owner.id, role: "lead" });
    await restrictProject(s.eng.id);
    await s.ticket("ENG");
    const open = await s.ticket("OPS");
    await schedule(s, { actorId: member.id });
    expect(await scanScheduledRules()).toEqual({ fired: 1 });
    expect((await s.commented()).map((row) => row.ticketId)).toEqual([open.id]);
    await expect(schedule(s, { actorId: member.id, projectId: s.eng.id })).rejects.toThrow(ValidationError);
  });

  it("record an empty run", async () => {
    const s = await setup();
    await schedule(s);
    await scanScheduledRules();
    const [run] = await db.select().from(automationRuns);
    expect(run?.detail).toEqual({ actions: [{ type: "rule", ok: true, info: "empty" }] });
  });

  it("stop at the cap and say so", async () => {
    const s = await setup();
    for (let index = 0; index <= SCHEDULE_TICKET_CAP; index += 1) await s.ticket("ENG");
    await schedule(s);
    expect(await scanScheduledRules()).toEqual({ fired: SCHEDULE_TICKET_CAP });
    const runs = await db.select().from(automationRuns);
    expect(runs.map((run) => run.detail)).toContainEqual({ actions: [{ type: "rule", ok: false, info: "limit", count: 1 }] });
  }, 60_000);

  it("do not run when the actor has left", async () => {
    const s = await setup();
    await s.ticket("ENG");
    const rule = await schedule(s, { actorId: s.other.id });
    await s.leave(s.other.id);
    expect(await scanScheduledRules()).toEqual({ fired: 0 });
    expect(await s.stored(rule.id)).toMatchObject({ enabled: false, disabledReason: "actor_left" });
  });

  it("reject a template action hidden in a block", async () => {
    const s = await setup();
    // biome-ignore lint/suspicious/noThenProperty: `then` is the stored name of an `if` block's branch
    const hidden = { type: "if", conditions: [isBug], then: [{ type: "create_from_template", templateId: s.eng.id }], else: [] };
    await expect(schedule(s, { actions: [hidden] })).rejects.toThrow(ValidationError);
  });

  it("need a condition that selects tickets", async () => {
    const s = await setup();
    await expect(schedule(s, { conditions: [onSchedule] })).rejects.toThrow(ValidationError);
    await expect(schedule(s, { conditions: [onSchedule, { field: "dueWithinDays", op: "eq", value: 1 }] })).rejects.toThrow(
      ValidationError,
    );
  });
});

describe("the form", () => {
  it("round-trips a schedule row and patches only a changed project", () => {
    const rows = toConditionRows([onSchedule, isBug]);
    expect(fromConditionRows(rows)).toEqual([onSchedule, isBug]);
    expect(fromConditionRows([scheduleRow({ ...SCHEDULE, weekdays: [] })])).toEqual([onSchedule]);
    const draft = { name: "a", trigger: "schedule", conditions: [], actions: [], projectId: null, actorId: null };
    expect(changedRuleFields(draft, { ...draft, projectId: "p" })).toEqual({ projectId: "p" });
  });
});
