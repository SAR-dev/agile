import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketTemplates } from "@/db/schema/projects";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createField, readCustomValues } from "@/lib/projects/fields";
import { create, createTicketFromTemplate } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import {
  createTicketTemplate,
  deleteTicketTemplate,
  listTicketTemplates,
  setDefaultTicketTemplate,
  updateTicketTemplate,
} from "@/lib/tickets/templates";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createTicketTemplate as createTemplateRow } from "../factories/tickets";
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
  return { owner, member, workspace, project, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member"), ctxFor };
}

async function typeIdFor(workspaceId: string, key: string): Promise<string> {
  const [row] = await db
    .select({ id: IT.id })
    .from(IT)
    .where(and(eq(IT.workspaceId, workspaceId), eq(IT.key, key)))
    .limit(1);
  if (!row) throw new Error(`no ${key} type`);
  return row.id;
}

async function bugTemplate(s: Awaited<ReturnType<typeof setup>>) {
  const severity = await createField(s.ownerCtx, s.workspace.id, "ENG", {
    label: "Severity",
    kind: "select",
    options: ["High", "Low"],
  });
  const template = await createTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", {
    name: "Bug report",
    typeId: await typeIdFor(s.workspace.id, "bug"),
    title: "Bug: ",
    description: "Steps to reproduce:\n\nExpected:",
    checklist: [{ label: "Reproduced", done: true }, { label: "Regression test" }],
    subtasks: [{ title: "Write fix notes", checklist: [{ label: "Draft" }] }],
    customFields: { [severity.id]: "High" },
    isDefault: true,
  });
  return { severity, template };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("ticket templates (B3)", () => {
  it("creates, lists and updates templates; leads and owners manage, members only read", async () => {
    const s = await setup();
    const { template } = await bugTemplate(s);
    expect(template).toMatchObject({ name: "Bug report", typeKey: "bug", isDefault: true });
    expect(template.checklist).toEqual([
      { label: "Reproduced", done: true },
      { label: "Regression test", done: false },
    ]);

    expect((await listTicketTemplates(s.memberCtx, s.workspace.id, "ENG")).map((row) => row.name)).toEqual(["Bug report"]);
    await expect(
      createTicketTemplate(s.memberCtx, s.workspace.id, "ENG", {
        name: "Member template",
        typeId: await typeIdFor(s.workspace.id, "task"),
        title: "",
        description: "",
        checklist: [],
        subtasks: [],
        customFields: {},
        isDefault: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const updated = await updateTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", template.id, { title: "Bug found: " });
    expect(updated.title).toBe("Bug found: ");
    expect(await db.select().from(ticketTemplates)).toHaveLength(1);
  });

  it("enforces one default per type and unique names per project", async () => {
    const s = await setup();
    const first = await createTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", {
      name: "Bug A",
      typeId: await typeIdFor(s.workspace.id, "bug"),
      title: "",
      description: "",
      checklist: [],
      subtasks: [],
      customFields: {},
      isDefault: true,
    });
    const second = await createTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", {
      name: "Bug B",
      typeId: await typeIdFor(s.workspace.id, "bug"),
      title: "",
      description: "",
      checklist: [],
      subtasks: [],
      customFields: {},
      isDefault: true,
    });
    const listed = await listTicketTemplates(s.ownerCtx, s.workspace.id, "ENG");
    expect(listed.find((row) => row.id === first.id)?.isDefault).toBe(false);
    expect(listed.find((row) => row.id === second.id)?.isDefault).toBe(true);

    const taskDefault = await setDefaultTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", first.id);
    expect(taskDefault.isDefault).toBe(true);
    expect((await listTicketTemplates(s.ownerCtx, s.workspace.id, "ENG")).filter((row) => row.isDefault)).toHaveLength(1);

    await expect(
      createTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", {
        name: "Bug A",
        typeId: await typeIdFor(s.workspace.id, "task"),
        title: "",
        description: "",
        checklist: [],
        subtasks: [],
        customFields: {},
        isDefault: false,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("applies title, description, checklist, fields and subtasks via createTicketFromTemplate", async () => {
    const s = await setup();
    const { severity, template } = await bugTemplate(s);

    const created = await createTicketFromTemplate(s.memberCtx, s.workspace.id, "ENG", template.id);
    expect(created.title).toBe("Bug:");
    expect(created.type).toBe("bug");
    expect(created.description).toContain("Steps to reproduce:");
    expect(created.checklist.map((item) => [item.label, item.done])).toEqual([
      ["Reproduced", true],
      ["Regression test", false],
    ]);
    expect((await readCustomValues([created.id])).get(created.id)).toEqual({ [severity.id]: "High" });

    expect(created.children).toHaveLength(1);
    const subtask = created.children[0];
    if (!subtask) throw new Error("subtask missing");
    expect(subtask.title).toBe("Write fix notes");
    const subtaskDetail = await getByKey(s.ownerCtx, s.workspace.id, subtask.key);
    expect(subtaskDetail.checklist.map((item) => item.label)).toEqual(["Draft"]);
  });

  it("lets explicit caller values win over the template (dialog path)", async () => {
    const s = await setup();
    const { severity, template } = await bugTemplate(s);

    const created = await create(s.memberCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "My own bug",
      type: "bug",
      templateId: template.id,
      description: "Typed by the user",
      customFields: { [severity.id]: "Low" },
    });
    expect(created.title).toBe("My own bug");
    expect(created.description).toContain("Typed by the user");
    expect((await readCustomValues([created.id])).get(created.id)).toEqual({ [severity.id]: "Low" });
    // Checklist was not supplied, so the template's still applies.
    expect(created.checklist).toHaveLength(2);
  });

  it("rejects foreign templates and outsiders, and scopes delete by project", async () => {
    const s = await setup();
    const { template } = await bugTemplate(s);
    const otherProject = await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    void otherProject;
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(
      create(s.memberCtx, s.workspace.id, { projectKey: "OPS", title: "Nope", type: "task", templateId: template.id }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(listTicketTemplates(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTicketTemplate(s.ownerCtx, s.workspace.id, "OPS", template.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTicketTemplate(outsiderCtx, s.workspace.id, "ENG", template.id)).rejects.toBeInstanceOf(NotFoundError);

    expect(await deleteTicketTemplate(s.ownerCtx, s.workspace.id, "ENG", template.id)).toEqual({ id: template.id });
    expect(await listTicketTemplates(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });

  it("requires a title from template or caller before creating", async () => {
    const s = await setup();
    const raw = await createTemplateRow({
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      createdBy: s.owner.id,
      name: "Untitled starter",
      typeKey: "task",
    });
    await expect(createTicketFromTemplate(s.ownerCtx, s.workspace.id, "ENG", raw.id)).rejects.toBeInstanceOf(ValidationError);
    const created = await createTicketFromTemplate(s.ownerCtx, s.workspace.id, "ENG", raw.id, { title: "Named by caller" });
    expect(created.title).toBe("Named by caller");
  });
});
