import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { projectMembers } from "@/db/schema/projects";
import { listRuleFormOptions } from "@/lib/automations/options";
import { dryRunConditions, listAutomationRuns } from "@/lib/automations/runs";
import { managedProjectIds } from "@/lib/automations/scope";
import { createRule, deleteRule, listRules, updateRule } from "@/lib/automations/service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Ctx, can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

const ACTION = [{ type: "add_comment", body: "checked" }];

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const lead = await createUser({ name: "Lead" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: lead.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const eng = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ops = await createProject({ workspaceId: workspace.id, key: "OPS" });
  await db.insert(projectMembers).values({ projectId: eng.id, userId: lead.id, role: "lead" });
  const forUser = async (userId: string): Promise<Ctx> => loadCtxForUser(userId);
  return {
    owner,
    lead,
    member,
    workspace,
    eng,
    ops,
    ownerCtx: await forUser(owner.id),
    leadCtx: await forUser(lead.id),
    memberCtx: await forUser(member.id),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project-lead scoped automation access", () => {
  it("grants leads automation:manage only on projects they lead", async () => {
    const s = await setup();
    expect(can(s.leadCtx, "automation:manage", { workspaceId: s.workspace.id })).toBe(false);
    expect(can(s.leadCtx, "automation:manage", { workspaceId: s.workspace.id, projectId: s.eng.id })).toBe(true);
    expect(can(s.leadCtx, "automation:manage", { workspaceId: s.workspace.id, projectId: s.ops.id })).toBe(false);
    expect(can(s.ownerCtx, "automation:manage", { workspaceId: s.workspace.id })).toBe(true);
    expect(await managedProjectIds(s.leadCtx, s.workspace.id)).toEqual([s.eng.id]);
    expect(await managedProjectIds(s.memberCtx, s.workspace.id)).toEqual([]);
    expect(await managedProjectIds(s.ownerCtx, s.workspace.id)).toBeNull();
  });

  it("lets a lead create, update, delete and dry-run a rule scoped to their project", async () => {
    const s = await setup();
    const rule = await createRule(s.leadCtx, s.workspace.id, {
      name: "ENG rule",
      trigger: "ticket.created",
      actions: ACTION,
      projectId: s.eng.id,
    });
    expect(rule.projectId).toBe(s.eng.id);
    expect((await listRules(s.leadCtx, s.workspace.id)).map((row) => row.id)).toEqual([rule.id]);
    expect((await listRules(s.ownerCtx, s.workspace.id)).map((row) => row.id)).toEqual([rule.id]);
    expect((await listAutomationRuns(s.leadCtx, s.workspace.id)).length).toBe(0);
    expect((await dryRunConditions(s.leadCtx, s.workspace.id, [], s.eng.id)).total).toBe(0);
    const updated = await updateRule(s.leadCtx, s.workspace.id, rule.id, { name: "ENG renamed" });
    expect(updated.name).toBe("ENG renamed");
    await deleteRule(s.leadCtx, s.workspace.id, rule.id);
    expect(await db.select().from(automationRules).where(eq(automationRules.id, rule.id))).toHaveLength(0);
  });

  it("blocks workspace-wide rules, cross-project access and scope changes for leads", async () => {
    const s = await setup();
    const ownerRule = await createRule(s.ownerCtx, s.workspace.id, { name: "Workspace rule", trigger: "ticket.created", actions: ACTION });
    const opsRule = await createRule(s.ownerCtx, s.workspace.id, {
      name: "OPS rule",
      trigger: "ticket.created",
      actions: ACTION,
      projectId: s.ops.id,
    });
    await expect(
      createRule(s.leadCtx, s.workspace.id, { name: "Global", trigger: "ticket.created", actions: ACTION }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      createRule(s.leadCtx, s.workspace.id, { name: "OPS", trigger: "ticket.created", actions: ACTION, projectId: s.ops.id }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteRule(s.leadCtx, s.workspace.id, ownerRule.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateRule(s.leadCtx, s.workspace.id, opsRule.id, { name: "Nope" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(dryRunConditions(s.leadCtx, s.workspace.id, [], null)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(dryRunConditions(s.leadCtx, s.workspace.id, [], s.ops.id)).rejects.toBeInstanceOf(ForbiddenError);

    const engRule = await createRule(s.leadCtx, s.workspace.id, {
      name: "ENG",
      trigger: "ticket.created",
      actions: ACTION,
      projectId: s.eng.id,
    });
    await expect(updateRule(s.leadCtx, s.workspace.id, engRule.id, { projectId: null })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateRule(s.leadCtx, s.workspace.id, engRule.id, { projectId: s.ops.id })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      updateRule(s.leadCtx, s.workspace.id, engRule.id, {
        actions: [{ type: "send_chat_message", subscriptionId: "00000000-0000-4000-8000-000000000001", message: "hi" }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("scopes form options to led projects and hides them from plain members", async () => {
    const s = await setup();
    const leadOptions = await listRuleFormOptions(s.leadCtx, s.workspace.id, await managedProjectIds(s.leadCtx, s.workspace.id));
    expect(leadOptions.projects.map((entry) => entry.value)).toEqual([s.eng.id]);
    expect(leadOptions.chatChannels).toEqual([]);
    const memberOptions = await listRuleFormOptions(s.memberCtx, s.workspace.id, await managedProjectIds(s.memberCtx, s.workspace.id));
    expect(memberOptions.projects).toEqual([]);
    await expect(listRules(s.memberCtx, s.workspace.id, s.eng.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
