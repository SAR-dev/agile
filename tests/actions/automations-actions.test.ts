import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRuleAction, deleteRuleAction, dryRunAction, runCustomActionAction, updateRuleAction } from "@/app/actions/automations";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async createQueue() {}
    async send() {
      return "job-1";
    }
  },
}));

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, outsider, workspace, ownerCtx: ctxFor(owner.id, "owner"), ctxFor };
}

const ruleInput = (slug: string) => ({
  slug,
  name: "Bugs are high priority",
  trigger: "ticket.created",
  conditions: [{ field: "type", op: "eq", value: "bug" }],
  actions: [{ type: "set_field", field: "priority", value: "high" }],
});

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("automation rule actions", () => {
  it("refuses signed-out, member and outsider callers; owner manages rules and dry-runs", async () => {
    const s = await setup();
    expect((await createRuleAction(ruleInput(s.workspace.slug))).ok).toBe(false);

    await signInAs(s.member.id);
    expect((await createRuleAction(ruleInput(s.workspace.slug))).ok).toBe(false);

    await signInAs(s.outsider.id);
    expect((await createRuleAction(ruleInput(s.workspace.slug))).ok).toBe(false);
    expect(await db.select().from(automationRules)).toEqual([]);

    await signInAs(s.owner.id);
    const created = await createRuleAction(ruleInput(s.workspace.slug));
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const updated = await updateRuleAction({ slug: s.workspace.slug, id: created.data.id, enabled: false });
    expect(updated.ok && updated.data.enabled).toBe(false);

    const dry = await dryRunAction({ slug: s.workspace.slug, conditions: [{ field: "type", op: "eq", value: "bug" }] });
    expect(dry.ok).toBe(true);

    expect((await deleteRuleAction({ slug: s.workspace.slug, id: created.data.id })).ok).toBe(true);
    expect(await db.select().from(automationRules)).toEqual([]);
  });

  it("runs a manual custom action as a member and refuses outsiders", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const rule = await createRuleAction({
      slug: s.workspace.slug,
      name: "Manual bump",
      trigger: "manual",
      conditions: [],
      actions: [{ type: "set_field", field: "priority", value: "high" }],
    });
    if (!rule.ok) throw new Error("setup failed");
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Manual", type: "task" });
    const key = `ENG-${ticket.number}`;

    await signInAs(s.outsider.id);
    expect((await runCustomActionAction({ workspaceId: s.workspace.id, key, ruleId: rule.data.id })).ok).toBe(false);

    await signInAs(s.member.id);
    const ran = await runCustomActionAction({ workspaceId: s.workspace.id, key, ruleId: rule.data.id });
    expect(ran.ok && ran.data.priority).toBe("high");
  });

  it("rejects invalid triggers and actions without writing", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    expect((await createRuleAction({ ...ruleInput(s.workspace.slug), trigger: "exploded" })).ok).toBe(false);
    expect((await createRuleAction({ ...ruleInput(s.workspace.slug), actions: [{ type: "teleport" }] })).ok).toBe(false);
    expect(await db.select().from(automationRules)).toEqual([]);
  });
});
