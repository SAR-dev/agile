import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCommentAction, listCommentsPageAction, pinCommentAction, toggleReactionAction } from "@/app/actions/comments";
import {
  applyRolePresetAction,
  archiveFieldAction,
  createComponentAction,
  createFieldAction,
  createLabelAction,
  createProjectAction,
  createProjectTemplateAction,
  createReleaseAction,
  deleteComponentAction,
  deleteLabelAction,
  renameLabelAction,
  reorderFieldsAction,
  restoreFieldAction,
  setProjectChatNameAction,
  setProjectMemberAction,
  setProjectRestrictedAction,
  updateComponentAction,
  updateFieldAction,
  updateReleaseAction,
} from "@/app/actions/projects";
import {
  addChecklistItemAction,
  addTicketLabelAction,
  addWorklogAction,
  createBaselineAction,
  createTicketAction,
  createTicketOptionsAction,
  getTicketViewAction,
  listTicketsPageAction,
  setTicketStatusAction,
} from "@/app/actions/tickets";
import { createPageAction, duplicatePageAction, togglePageWatchAction, treeChildrenAction } from "@/app/actions/wiki-pages";
import { createSpaceAction, updateSpaceAction } from "@/app/actions/wiki-spaces";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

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

describe("wide action happy paths", () => {
  it("covers project configuration actions end-to-end", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);
    const ws = workspace.id;
    const scope = { workspaceId: ws, projectKey: "COR" };
    expect((await createProjectAction({ workspaceId: ws, name: "Core", key: "COR" })).ok).toBe(true);

    const label = await createLabelAction({ ...scope, name: "urgent", color: "red" });
    expect(label.ok).toBe(true);
    if (label.ok) {
      expect((await renameLabelAction({ ...scope, labelId: label.data.id, name: "critical" })).ok).toBe(true);
      expect((await deleteLabelAction({ ...scope, labelId: label.data.id })).ok).toBe(true);
    }
    const field = await createFieldAction({ ...scope, label: "Score", kind: "text" });
    expect(field.ok).toBe(true);
    if (field.ok) {
      expect((await updateFieldAction({ ...scope, fieldId: field.data.id, label: "Points" })).ok).toBe(true);
      expect((await reorderFieldsAction({ ...scope, orderedIds: [field.data.id] })).ok).toBe(true);
      expect((await archiveFieldAction({ ...scope, fieldId: field.data.id })).ok).toBe(true);
      expect((await restoreFieldAction({ ...scope, fieldId: field.data.id })).ok).toBe(true);
    }
    const release = await createReleaseAction({ ...scope, name: "1.0" });
    expect(release.ok).toBe(true);
    if (release.ok) expect((await updateReleaseAction({ ...scope, releaseId: release.data.id, name: "1.1" })).ok).toBe(true);
    const component = await createComponentAction({ ...scope, name: "API" });
    expect(component.ok).toBe(true);
    if (component.ok) {
      expect((await updateComponentAction({ ...scope, componentId: component.data.id, name: "Web" })).ok).toBe(true);
      expect((await deleteComponentAction({ ...scope, componentId: component.data.id })).ok).toBe(true);
    }
    expect((await setProjectMemberAction({ ...scope, userId: member.id, role: "viewer" })).ok).toBe(true);
    expect((await setProjectRestrictedAction({ ...scope, restricted: true })).ok).toBe(true);
    expect((await applyRolePresetAction({ ...scope, preset: "core-team" })).ok).toBe(true);
    expect((await setProjectChatNameAction({ ...scope, name: "Core AI" })).ok).toBe(true);
    expect((await createProjectTemplateAction({ workspaceId: ws, sourceProjectKey: "COR", name: "Bug" })).ok).toBe(true);
  });

  it("covers ticket actions end-to-end", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);
    const ws = workspace.id;
    expect((await createProjectAction({ workspaceId: ws, name: "Core", key: "COR" })).ok).toBe(true);
    const created = await createTicketAction({ workspaceId: ws, projectKey: "COR", title: "First" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const key = created.data.key;

    expect((await getTicketViewAction({ workspaceId: ws, key })).ok).toBe(true);
    expect((await listTicketsPageAction({ workspaceId: ws, projectKey: "COR", params: {} })).ok).toBe(true);
    expect((await createTicketOptionsAction({ workspaceId: ws })).ok).toBe(true);
    expect((await setTicketStatusAction({ workspaceId: ws, key, status: "in_progress" })).ok).toBe(true);
    expect((await addChecklistItemAction({ workspaceId: ws, key, label: "Check" })).ok).toBe(true);
    expect((await addWorklogAction({ workspaceId: ws, key, minutes: 15, startedOn: "2027-01-02", comment: "Worked" })).ok).toBe(true);
    expect((await createBaselineAction({ workspaceId: ws, projectKey: "COR", name: "B1", params: {} })).ok).toBe(true);
    const label = await createLabelAction({ workspaceId: ws, projectKey: "COR", name: "urgent", color: "red" });
    if (label.ok) expect((await addTicketLabelAction({ workspaceId: ws, key, labelId: label.data.id })).ok).toBe(true);
  });

  it("covers wiki space, page and comment actions end-to-end", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);
    const ws = workspace.id;
    expect((await createProjectAction({ workspaceId: ws, name: "Core", key: "COR" })).ok).toBe(true);
    expect((await createTicketAction({ workspaceId: ws, projectKey: "COR", title: "Discuss" })).ok).toBe(true);
    expect((await createSpaceAction({ workspaceId: ws, key: "DOCS", name: "Docs" })).ok).toBe(true);
    expect((await updateSpaceAction({ workspaceId: ws, spaceKey: "DOCS", name: "Guides" })).ok).toBe(true);
    const page = await createPageAction({ workspaceId: ws, spaceKey: "DOCS", title: "Home" });
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const pageId = page.data.id;
    expect((await treeChildrenAction({ workspaceId: ws, spaceKey: "DOCS", parentId: pageId })).ok).toBe(true);
    expect((await duplicatePageAction({ workspaceId: ws, spaceKey: "DOCS", pageId })).ok).toBe(true);
    expect((await togglePageWatchAction({ workspaceId: ws, spaceKey: "DOCS", pageId })).ok).toBe(true);
    const comment = await createCommentAction({ workspaceId: ws, key: "COR-1", body: "Hi" });
    expect(comment.ok).toBe(true);
    if (comment.ok) {
      expect((await toggleReactionAction({ workspaceId: ws, key: "COR-1", commentId: comment.data.id, emoji: "👍" })).ok).toBe(true);
      expect((await pinCommentAction({ workspaceId: ws, key: "COR-1", commentId: comment.data.id, pinned: true })).ok).toBe(true);
      expect((await listCommentsPageAction({ workspaceId: ws, key: "COR-1" })).ok).toBe(true);
    }
  });
});
