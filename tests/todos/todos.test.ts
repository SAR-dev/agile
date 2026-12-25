import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addSourceTodoAction,
  createTodoAction,
  deleteTodoAction,
  listTodosAction,
  setTodoDoneAction,
  updateTodoAction,
} from "@/app/actions/todos";
import { db } from "@/db/index";
import { projectMembers } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { todos } from "@/db/schema/todos";
import { pageComments, pagePermissions, pages, spaces } from "@/db/schema/wiki";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { isUniqueViolation } from "@/lib/db/unique";
import { TODO_PAGE_SIZE } from "@/lib/todos/service";
import { createComment } from "../factories/comments";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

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
// The actions read the request locale; outside a request (this test) next-intl throws.
vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async () => (key: string) => key,
}));

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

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
  const other = await createWorkspace({ ownerId: outsider.id });
  await signInAs(member.id);
  return { owner, member, outsider, workspace, other };
}

async function add(workspaceId: string, text = "Write the report") {
  const result = await createTodoAction({ workspaceId, bodyJson: doc(text) });
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

async function list(workspaceId: string, status: "open" | "done" = "open", cursor?: string) {
  const result = await listTodosAction({ workspaceId, status, cursor });
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

const stored = () => db.select().from(todos);

async function insertFor(
  userId: string,
  workspaceId: string,
  sourceType: "ticket" | "page" | "comment" | "page_comment",
  sourceId: string,
) {
  const [row] = await db
    .insert(todos)
    .values({ userId, workspaceId, sourceType, sourceId, bodyJson: doc(`From a ${sourceType}`) })
    .returning();
  if (!row) throw new Error("Could not insert a to-do");
  return row;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("to-do actions", () => {
  it("adds, edits, finishes, reopens and deletes an item", async () => {
    const { workspace } = await setup();
    const todo = await add(workspace.id);
    // A typed item has no source: its links stay inline in the text.
    expect(todo.sourceType).toBeNull();
    expect((await list(workspace.id)).items.map((item) => item.id)).toEqual([todo.id]);

    const edited = await updateTodoAction({ workspaceId: workspace.id, todoId: todo.id, bodyJson: doc("Send the report") });
    expect(edited.ok && edited.data.bodyJson).toEqual(doc("Send the report"));

    const finished = await setTodoDoneAction({ workspaceId: workspace.id, todoId: todo.id, done: true });
    expect(finished.ok && finished.data.todo.doneAt).not.toBeNull();
    expect((await list(workspace.id)).items).toEqual([]);
    expect((await list(workspace.id, "done")).items.map((item) => item.id)).toEqual([todo.id]);

    const reopened = await setTodoDoneAction({ workspaceId: workspace.id, todoId: todo.id, done: false });
    expect(reopened.ok && reopened.data.todo.doneAt).toBeNull();

    expect((await deleteTodoAction({ workspaceId: workspace.id, todoId: todo.id })).ok).toBe(true);
    expect(await stored()).toEqual([]);
  });

  it("lists the newest first and pages without skipping or repeating", async () => {
    const { member, workspace } = await setup();
    const total = TODO_PAGE_SIZE + 5;
    await db
      .insert(todos)
      .values(Array.from({ length: total }, (_, i) => ({ userId: member.id, workspaceId: workspace.id, bodyJson: doc(`${i}`) })));
    // One insert gives every row the same created_at, so the id has to break the tie.
    const first = await list(workspace.id);
    expect(first.items).toHaveLength(TODO_PAGE_SIZE);
    const second = await list(workspace.id, "open", first.nextCursor ?? undefined);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(total);
  });

  it("rejects a caller without a session", async () => {
    const { workspace } = await setup();
    state.jar.clear();
    const result = await createTodoAction({ workspaceId: workspace.id, bodyJson: doc("No session") });
    expect(!result.ok && result.error.code).toBe("unauthorized");
    expect(await stored()).toEqual([]);
  });

  it("hides an item from everyone but its owner, the workspace owner included", async () => {
    const { owner, outsider, workspace } = await setup();
    const todo = await add(workspace.id);

    for (const userId of [owner.id, outsider.id]) {
      await signInAs(userId);
      const results = [
        await updateTodoAction({ workspaceId: workspace.id, todoId: todo.id, bodyJson: doc("Changed") }),
        await setTodoDoneAction({ workspaceId: workspace.id, todoId: todo.id, done: true }),
        await deleteTodoAction({ workspaceId: workspace.id, todoId: todo.id }),
      ];
      for (const result of results) expect(!result.ok && result.error.code).toBe("not_found");
    }
    await signInAs(owner.id);
    expect((await list(workspace.id)).items).toEqual([]);
    await signInAs(outsider.id);
    const foreign = await listTodosAction({ workspaceId: workspace.id, status: "open" });
    expect(!foreign.ok && foreign.error.code).toBe("not_found");

    const [row] = await stored();
    expect(row?.bodyJson).toEqual(doc("Write the report"));
    expect(row?.doneAt).toBeNull();
  });

  it("does not let items cross workspaces", async () => {
    const { member, workspace, other } = await setup();
    await createMembership({ workspaceId: other.id, userId: member.id, role: "member" });
    const todo = await add(workspace.id);

    expect((await list(other.id)).items).toEqual([]);
    const result = await deleteTodoAction({ workspaceId: other.id, todoId: todo.id });
    expect(!result.ok && result.error.code).toBe("not_found");
    expect(await stored()).toHaveLength(1);
  });

  it.each([
    ["a heading", { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Big" }] }] }],
    ["a task list", { type: "doc", content: [{ type: "taskList", content: [] }] }],
    [
      "an image",
      { type: "doc", content: [{ type: "image", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000001/download" } }] },
    ],
    [
      "underline",
      { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "u", marks: [{ type: "underline" }] }] }] },
    ],
    [
      "an unsafe link",
      {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
        ],
      },
    ],
    ["nothing", { type: "doc", content: [{ type: "paragraph" }] }],
    ["too much text", doc("a".repeat(5001))],
  ])("rejects %s and writes nothing", async (_name, bodyJson) => {
    const { workspace } = await setup();
    const result = await createTodoAction({ workspaceId: workspace.id, bodyJson });
    expect(!result.ok && result.error.code).toBe("validation");
    expect(await stored()).toEqual([]);
  });
});

describe("to-dos with a source", () => {
  async function withTicket() {
    const base = await setup();
    const project = await createProject({ workspaceId: base.workspace.id });
    const ticket = await createTicket({ projectId: project.id, reporterId: base.owner.id, title: "Set up", number: 1 });
    return { ...base, project, ticket };
  }

  it("keeps one open item per source", async () => {
    const { member, workspace, ticket } = await withTicket();
    await insertFor(member.id, workspace.id, "ticket", ticket.id);
    const error = await insertFor(member.id, workspace.id, "ticket", ticket.id).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(isUniqueViolation(error)).toBe(true);
  });

  it("answers a reopen with the open item of the same source", async () => {
    const { member, workspace, ticket } = await withTicket();
    const older = await insertFor(member.id, workspace.id, "ticket", ticket.id);
    await setTodoDoneAction({ workspaceId: workspace.id, todoId: older.id, done: true });
    const newer = await insertFor(member.id, workspace.id, "ticket", ticket.id);

    const result = await setTodoDoneAction({ workspaceId: workspace.id, todoId: older.id, done: false });
    expect(result.ok && result.data).toMatchObject({ alreadyOpen: true, todo: { id: newer.id } });
    const [row] = await db.select().from(todos).where(eq(todos.id, older.id));
    expect(row?.doneAt).not.toBeNull();
  });

  it("requires source type and id together", async () => {
    const { member, workspace } = await setup();
    await expect(
      db.insert(todos).values({ userId: member.id, workspaceId: workspace.id, sourceType: "ticket", bodyJson: doc("x") }),
    ).rejects.toThrow();
  });

  it("hides an item once its ticket is deleted", async () => {
    const { member, workspace, ticket } = await withTicket();
    const todo = await insertFor(member.id, workspace.id, "ticket", ticket.id);
    expect((await list(workspace.id)).items).toHaveLength(1);

    await db.update(tickets).set({ deletedAt: new Date() }).where(eq(tickets.id, ticket.id));
    expect((await list(workspace.id)).items).toEqual([]);
    const result = await updateTodoAction({ workspaceId: workspace.id, todoId: todo.id, bodyJson: doc("Peek") });
    expect(!result.ok && result.error.code).toBe("not_found");
  });

  it("hides ticket and comment items once the project is restricted to others", async () => {
    const { owner, member, workspace, project, ticket } = await withTicket();
    const comment = await createComment({ ticketId: ticket.id, authorId: owner.id, body: "Please look" });
    await insertFor(member.id, workspace.id, "ticket", ticket.id);
    await insertFor(member.id, workspace.id, "comment", comment.id);
    expect((await list(workspace.id)).items).toHaveLength(2);

    await db.insert(projectMembers).values({ projectId: project.id, userId: owner.id, role: "lead" });
    await restrictProject(project.id);
    expect((await list(workspace.id)).items).toEqual([]);
  });

  it("hides a page item once the space is closed to the member", async () => {
    const { owner, member, workspace } = await setup();
    const [space] = await db
      .insert(spaces)
      .values({ workspaceId: workspace.id, key: "DOCS", name: "Docs", createdBy: owner.id, defaultAccess: "view" })
      .returning();
    if (!space) throw new Error("Could not create a space");
    const [page] = await db.insert(pages).values({ spaceId: space.id, title: "Guide", createdBy: owner.id, rank: "a0" }).returning();
    if (!page) throw new Error("Could not create a page");
    await insertFor(member.id, workspace.id, "page", page.id);
    expect((await list(workspace.id)).items).toHaveLength(1);

    await db.update(spaces).set({ defaultAccess: "none" }).where(eq(spaces.id, space.id));
    expect((await list(workspace.id)).items).toEqual([]);
  });
});

describe("Add to to-do", () => {
  async function sources() {
    const base = await setup();
    const { owner, workspace } = base;
    const project = await createProject({ workspaceId: workspace.id, key: "DEMO" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Set up", number: 1 });
    const comment = await createComment({ ticketId: ticket.id, authorId: owner.id, body: "Please look" });
    const [space] = await db
      .insert(spaces)
      .values({ workspaceId: workspace.id, key: "DOCS", name: "Docs", createdBy: owner.id, defaultAccess: "view" })
      .returning();
    if (!space) throw new Error("Could not create a space");
    const [page] = await db.insert(pages).values({ spaceId: space.id, title: "Guide", createdBy: owner.id, rank: "a0" }).returning();
    if (!page) throw new Error("Could not create a page");
    const [pageComment] = await db
      .insert(pageComments)
      .values({ pageId: page.id, authorId: owner.id, bodyJson: {}, bodyText: "Check this" })
      .returning();
    if (!pageComment) throw new Error("Could not create a page comment");
    return { ...base, ticket, comment, page, pageComment };
  }

  const text = (value: string) => ({ type: "text", text: value });
  const link = (value: string, href: string) => ({ ...text(value), marks: [{ type: "bold" }, { type: "link", attrs: { href } }] });

  it("writes the default message with a link to each kind of source", async () => {
    const { workspace, ticket, comment, page, pageComment } = await sources();
    const base = `/w/${workspace.slug}`;
    const ticketHref = `${base}/tickets/DEMO-1`;
    const pageHref = `${base}/wiki/DOCS/${page.id}`;
    const anchor = (id: string) => `?comment=${id}#comment-${id}`;
    const reply = text("Reply to Owner's comment on ");
    const cases = [
      { sourceType: "ticket", sourceId: ticket.id, content: [text("Follow up on "), link("DEMO-1 · Set up", ticketHref)] },
      { sourceType: "page", sourceId: page.id, content: [text("Read "), link("Guide", pageHref)] },
      { sourceType: "comment", sourceId: comment.id, content: [reply, link("DEMO-1", `${ticketHref}${anchor(comment.id)}`)] },
      { sourceType: "page_comment", sourceId: pageComment.id, content: [reply, link("Guide", `${pageHref}${anchor(pageComment.id)}`)] },
    ];
    for (const { sourceType, sourceId, content } of cases) {
      const result = await addSourceTodoAction({ workspaceId: workspace.id, sourceType, sourceId });
      expect(result.ok && result.data.created, sourceType).toBe(true);
      // The source is carried to the list, which shows its link as a button instead of inline.
      expect(result.ok && result.data.todo.sourceType, sourceType).toBe(sourceType);
      expect(result.ok && result.data.todo.bodyJson, sourceType).toEqual({ type: "doc", content: [{ type: "paragraph", content }] });
    }
    expect((await list(workspace.id)).items).toHaveLength(4);
  });

  it("keeps one open item, and makes a new one after it is done", async () => {
    const { workspace, ticket } = await sources();
    const input = { workspaceId: workspace.id, sourceType: "ticket", sourceId: ticket.id };
    const [first, second] = await Promise.all([addSourceTodoAction(input), addSourceTodoAction(input)]);
    if (!first.ok || !second.ok) throw new Error("Add failed");
    expect(first.data.todo.id).toBe(second.data.todo.id);
    expect(await stored()).toHaveLength(1);

    await setTodoDoneAction({ workspaceId: workspace.id, todoId: first.data.todo.id, done: true });
    const third = await addSourceTodoAction(input);
    expect(third.ok && third.data.created).toBe(true);
    expect(await stored()).toHaveLength(2);
  });

  it("refuses a source the caller cannot see, and writes nothing", async () => {
    const { outsider, workspace, other, ticket, page, pageComment } = await sources();
    await db.update(pages).set({ inheritSpaceAccess: false }).where(eq(pages.id, page.id));
    for (const input of [
      { workspaceId: workspace.id, sourceType: "page", sourceId: page.id },
      { workspaceId: workspace.id, sourceType: "page_comment", sourceId: pageComment.id },
    ]) {
      const result = await addSourceTodoAction(input);
      expect(!result.ok && result.error.code).toBe("not_found");
    }
    // Another workspace's ticket, asked for from the caller's own workspace.
    await signInAs(outsider.id);
    const foreign = await addSourceTodoAction({ workspaceId: other.id, sourceType: "ticket", sourceId: ticket.id });
    expect(!foreign.ok && foreign.error.code).toBe("not_found");
    expect(await stored()).toEqual([]);
  });

  it("hides a wiki comment item once the page is restricted or the comment is deleted", async () => {
    const { member, workspace, page, pageComment } = await sources();
    await insertFor(member.id, workspace.id, "page_comment", pageComment.id);
    await db.update(pages).set({ inheritSpaceAccess: false }).where(eq(pages.id, page.id));
    expect((await list(workspace.id)).items).toEqual([]);

    await db.insert(pagePermissions).values({ pageId: page.id, userId: member.id, access: "view" });
    expect((await list(workspace.id)).items).toHaveLength(1);

    await db.update(pageComments).set({ deletedAt: new Date() }).where(eq(pageComments.id, pageComment.id));
    expect((await list(workspace.id)).items).toEqual([]);
  });
});
