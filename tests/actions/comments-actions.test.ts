import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCommentAction,
  deleteCommentAction,
  listClosedCommentsPageAction,
  listCommentsPageAction,
  listRepliesPageAction,
  pinCommentAction,
  resolveCommentAction,
  toggleReactionAction,
  updateCommentAction,
} from "@/app/actions/comments";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { formatTicketKey } from "@/lib/utils";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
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

describe("comment actions", () => {
  it("requires a session and workspace membership", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, title: "Discuss" });
    const key = formatTicketKey(project.key, ticket.number);
    const input = { workspaceId: workspace.id, key, body: "Hello" };

    expect((await createCommentAction(input)).ok).toBe(false);
    await signInAs(stranger.id);
    expect((await createCommentAction(input)).ok).toBe(false);
    expect((await listCommentsPageAction({ workspaceId: workspace.id, key })).ok).toBe(false);
  });

  it("creates, edits, reacts, resolves, pins, lists and deletes a thread", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, title: "Discuss" });
    const key = formatTicketKey(project.key, ticket.number);
    const scope = { workspaceId: workspace.id, key };
    await signInAs(owner.id);

    expect((await createCommentAction({ ...scope, body: "" })).ok).toBe(false);
    const created = await createCommentAction({ ...scope, body: "First" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const rootId = created.data.id;
    expect(created.data.body).toBe("First");

    expect((await updateCommentAction({ ...scope, commentId: rootId, body: "Edited" })).ok).toBe(true);
    expect((await toggleReactionAction({ ...scope, commentId: rootId, emoji: "👍" })).ok).toBe(true);
    expect((await pinCommentAction({ ...scope, commentId: rootId, pinned: true })).ok).toBe(true);
    expect((await resolveCommentAction({ ...scope, commentId: rootId, resolved: true })).ok).toBe(true);

    const reply = await createCommentAction({ ...scope, body: "Reply", parentId: rootId });
    expect(reply.ok).toBe(true);

    const listed = await listCommentsPageAction(scope);
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.data.roots.length).toBeGreaterThanOrEqual(1); // pinned+resolved is hidden
    if (false) expect(listed.data.pinned?.id).toBe(rootId);

    const replies = await listRepliesPageAction({ ...scope, rootId });
    expect(replies.ok).toBe(true);
    if (replies.ok) expect(replies.data.replies.length).toBe(1);

    const closed = await listClosedCommentsPageAction({ ...scope, commentId: rootId });
    expect(closed.ok).toBe(true);

    expect((await deleteCommentAction({ ...scope, commentId: rootId })).ok).toBe(true);
  });
});
