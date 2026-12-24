import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { archiveField, createField, listAllFields, listFields, reorderFields, restoreField, updateField } from "@/lib/projects/fields";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project custom fields", () => {
  it("creates fields with slugified unique keys and lists them in rank order", async () => {
    const s = await setup();
    const first = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Review Score", kind: "number" });
    expect(first.key).toBe("review-score");
    const second = await createField(s.ownerCtx, s.workspace.id, "ENG", {
      label: "Review Score",
      kind: "select",
      options: ["Low", "High"],
    });
    expect(second.key).toBe("review-score-2");
    expect(second.options).toEqual(["Low", "High"]);
    expect((await listFields(s.memberCtx, s.workspace.id, "ENG")).map((r) => r.key)).toEqual(["review-score", "review-score-2"]);
  });

  it("requires options for select fields and keeps kind immutable on update", async () => {
    const s = await setup();
    await expect(createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Size", kind: "select" })).rejects.toBeInstanceOf(ValidationError);
    const field = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Size", kind: "select", options: ["S", "M"] });
    const updated = await updateField(s.ownerCtx, s.workspace.id, "ENG", field.id, {
      label: "T-Shirt size",
      required: true,
      options: ["S", "M", "L"],
    });
    expect(updated).toMatchObject({ key: "size", kind: "select", label: "T-Shirt size", required: true, options: ["S", "M", "L"] });
  });

  it("validates custom values on ticket create/update and reads them back", async () => {
    const s = await setup();
    const score = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Score", kind: "number", required: true });
    const flag = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Flagged", kind: "checkbox" });
    const base = { title: "Has fields", projectKey: "ENG" };

    // Missing required value is rejected.
    await expect(create(s.ownerCtx, s.workspace.id, { ...base, type: "task", customFields: {} })).rejects.toBeInstanceOf(ValidationError);
    // Wrong shapes are rejected per kind.
    await expect(
      create(s.ownerCtx, s.workspace.id, { ...base, type: "task", customFields: { [score.id]: "high" } }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      create(s.ownerCtx, s.workspace.id, { ...base, type: "task", customFields: { [score.id]: 3, [flag.id]: "yes" } }),
    ).rejects.toBeInstanceOf(ValidationError);
    // Unknown field ids are rejected.
    await expect(
      create(s.ownerCtx, s.workspace.id, {
        ...base,
        type: "task",
        customFields: { [score.id]: 3, "00000000-0000-4000-8000-000000000099": 1 },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const created = await create(s.ownerCtx, s.workspace.id, {
      ...base,
      type: "task",
      customFields: { [score.id]: 8, [flag.id]: true },
    });
    const detail = await getByKey(s.ownerCtx, s.workspace.id, created.key);
    expect(detail.customFields).toMatchObject({ [score.id]: 8, [flag.id]: true });

    // Update patches single values; null unsets optional fields.
    await update(s.ownerCtx, s.workspace.id, created.key, { customFields: { [score.id]: 9, [flag.id]: null } });
    const after = await getByKey(s.ownerCtx, s.workspace.id, created.key);
    expect(after.customFields).toMatchObject({ [score.id]: 9 });
    expect(after.customFields[flag.id]).toBeUndefined();

    // Unsetting a required field is rejected.
    await expect(update(s.ownerCtx, s.workspace.id, created.key, { customFields: { [score.id]: null } })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("validates user-typed and date values against workspace members and formats", async () => {
    const s = await setup();
    const ownerField = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Reviewer", kind: "user" });
    const dueSometime = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Target date", kind: "date" });
    const base = { title: "Typed fields", projectKey: "ENG", type: "task" };

    await expect(
      create(s.ownerCtx, s.workspace.id, { ...base, customFields: { [ownerField.id]: s.owner.id, [dueSometime.id]: "2026-13-40" } }),
    ).rejects.toBeInstanceOf(ValidationError);

    const created = await create(s.ownerCtx, s.workspace.id, {
      ...base,
      customFields: { [ownerField.id]: s.member.id, [dueSometime.id]: "2026-12-24" },
    });
    const detail = await getByKey(s.ownerCtx, s.workspace.id, created.key);
    expect(detail.customFields).toMatchObject({ [ownerField.id]: s.member.id, [dueSometime.id]: "2026-12-24" });
  });

  it("archived fields disappear from ticket forms and reject new values", async () => {
    const s = await setup();
    const field = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Notes", kind: "text" });
    const archived = await archiveField(s.ownerCtx, s.workspace.id, "ENG", field.id);
    expect(archived.archived).toBe(true);
    expect(await listFields(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
    expect((await listAllFields(s.ownerCtx, s.workspace.id, "ENG")).map((r) => r.archived)).toEqual([true]);
    await expect(
      create(s.ownerCtx, s.workspace.id, { title: "Old field", projectKey: "ENG", type: "task", customFields: { [field.id]: "x" } }),
    ).rejects.toBeInstanceOf(ValidationError);
    const restored = await restoreField(s.ownerCtx, s.workspace.id, "ENG", field.id);
    expect(restored.archived).toBe(false);
  });

  it("reorders fields and rejects partial orders", async () => {
    const s = await setup();
    const a = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Alpha", kind: "text" });
    const b = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Beta", kind: "text" });
    await reorderFields(s.ownerCtx, s.workspace.id, "ENG", [b.id, a.id]);
    expect((await listFields(s.ownerCtx, s.workspace.id, "ENG")).map((r) => r.key)).toEqual(["beta", "alpha"]);
    await expect(reorderFields(s.ownerCtx, s.workspace.id, "ENG", [a.id])).rejects.toBeInstanceOf(ValidationError);
  });

  it("restricts management to owners and hides other workspaces' projects", async () => {
    const s = await setup();
    await expect(createField(s.memberCtx, s.workspace.id, "ENG", { label: "Nope", kind: "text" })).rejects.toBeInstanceOf(ForbiddenError);
    const field = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Notes", kind: "text" });
    await expect(updateField(s.memberCtx, s.workspace.id, "ENG", field.id, { label: "X" })).rejects.toBeInstanceOf(ForbiddenError);
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listFields(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
  });
});
