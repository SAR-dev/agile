import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assignWorkflowAction,
  createWorkflowAction,
  deleteWorkflowAction,
  previewAssignmentAction,
  previewWorkflowUpdateAction,
  updateWorkflowAction,
} from "@/app/actions/workflows";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { listStatuses } from "@/lib/workspaces/statuses";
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
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}

describe("workflow actions", () => {
  it("lets the owner create, change, assign and delete; refuses members", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    await signInAs(owner.id);
    const { getCtx } = await import("@/lib/permissions/ctx");
    const ctx = await getCtx();
    if (!ctx) throw new Error("no session");
    const ids = (await listStatuses(ctx, workspace.id)).map((status) => status.id);
    const contents = { name: "Flow", statusIds: ids, transitions: ids.map((toStatusId) => ({ toStatusId })) };
    const workspaceId = workspace.id;

    await signInAs(member.id);
    expect((await createWorkflowAction({ workspaceId, workflow: contents })).ok).toBe(false);

    await signInAs(owner.id);
    const created = await createWorkflowAction({ workspaceId, workflow: contents });
    if (!created.ok) throw new Error(created.error.message);
    const id = created.data.id;
    const renamed = { ...contents, name: "Renamed" };
    expect(await previewWorkflowUpdateAction({ workspaceId, id, workflow: renamed })).toMatchObject({ ok: true, data: { stranded: [] } });
    expect(await updateWorkflowAction({ workspaceId, id, workflow: renamed })).toMatchObject({ ok: true, data: { name: "Renamed" } });
    const choice = { workspaceId, projectId: project.id, typeId: null };
    expect((await previewAssignmentAction({ ...choice, workflowId: id })).ok).toBe(true);
    expect((await assignWorkflowAction({ ...choice, workflowId: id })).ok).toBe(true);
    expect((await deleteWorkflowAction({ workspaceId, id })).ok).toBe(false);
    expect((await assignWorkflowAction({ ...choice, workflowId: null })).ok).toBe(true);
    expect((await deleteWorkflowAction({ workspaceId, id })).ok).toBe(true);
  });
});
