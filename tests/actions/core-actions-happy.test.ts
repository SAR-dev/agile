import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  archiveProjectAction,
  createFieldAction,
  createLabelAction,
  createProjectAction,
  createReleaseAction,
  restoreProjectAction,
  toggleStarAction,
  updateProjectSettingsAction,
} from "@/app/actions/projects";
import {
  archiveTicketAction,
  createTicketAction,
  restoreTicketAction,
  toggleWatcherAction,
  updateTicketAction,
} from "@/app/actions/tickets";
import { archivePageAction, createPageAction, listTreeAction, renamePageAction, restorePageAction } from "@/app/actions/wiki-pages";
import { createSpaceAction } from "@/app/actions/wiki-spaces";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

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

describe("core action wiring", () => {
  it("creates and edits a project, its labels, fields, releases and star", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);

    const created = await createProjectAction({ workspaceId: workspace.id, name: "Core", key: "COR" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const updated = await updateProjectSettingsAction({ workspaceId: workspace.id, key: "COR", description: "Edited" });
    expect(updated.ok).toBe(true);
    if (updated.ok) expect(updated.data.description).toBe("Edited");

    const label = await createLabelAction({ workspaceId: workspace.id, projectKey: "COR", name: "urgent", color: "red" });
    expect(label.ok, JSON.stringify(label)).toBe(true);
    const field = await createFieldAction({ workspaceId: workspace.id, projectKey: "COR", label: "Score", kind: "number" });
    expect(field.ok).toBe(true);
    const release = await createReleaseAction({ workspaceId: workspace.id, projectKey: "COR", name: "1.0" });
    expect(release.ok).toBe(true);
    const starred = await toggleStarAction({ workspaceId: workspace.id, targetType: "project", targetId: created.data.id });
    expect(starred.ok).toBe(true);
    if (starred.ok) expect(starred.data.starred).toBe(true);

    expect((await archiveProjectAction({ workspaceId: workspace.id, key: "COR" })).ok).toBe(true);
    expect((await restoreProjectAction({ workspaceId: workspace.id, key: "COR" })).ok).toBe(true);
  });

  it("creates, edits, watches, archives and restores a ticket", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);
    expect((await createProjectAction({ workspaceId: workspace.id, name: "Core", key: "COR" })).ok).toBe(true);

    const created = await createTicketAction({ workspaceId: workspace.id, projectKey: "COR", title: "First" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const key = created.data.key;

    const edited = await updateTicketAction({ workspaceId: workspace.id, key, title: "First edited" });
    expect(edited.ok).toBe(true);
    if (edited.ok) expect(edited.data.title).toBe("First edited");
    expect((await toggleWatcherAction({ workspaceId: workspace.id, key })).ok).toBe(true);
    expect((await archiveTicketAction({ workspaceId: workspace.id, key })).ok).toBe(true);
    expect((await restoreTicketAction({ workspaceId: workspace.id, key })).ok).toBe(true);
  });

  it("creates, renames, archives and restores a wiki page", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);
    expect((await createProjectAction({ workspaceId: workspace.id, name: "Core", key: "COR" })).ok).toBe(true);
    expect((await createSpaceAction({ workspaceId: workspace.id, key: "DOCS", name: "Docs" })).ok).toBe(true);

    const created = await createPageAction({ workspaceId: workspace.id, spaceKey: "DOCS", title: "Guide" });
    expect(created.ok, JSON.stringify(created)).toBe(true);
    const treeBefore = await listTreeAction({ workspaceId: workspace.id, spaceKey: "DOCS" });
    expect(treeBefore.ok).toBe(true);
    if (!created.ok) return;
    const pageId = created.data.id;

    expect((await renamePageAction({ workspaceId: workspace.id, spaceKey: "DOCS", pageId, title: "Renamed" })).ok).toBe(true);
    expect((await archivePageAction({ workspaceId: workspace.id, spaceKey: "DOCS", pageId })).ok).toBe(true);
    expect((await restorePageAction({ workspaceId: workspace.id, spaceKey: "DOCS", pageId })).ok).toBe(true);
  });
});
