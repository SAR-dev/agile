import { getSchema } from "@tiptap/react";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNoteAction,
  deleteNoteAction,
  getNoteAction,
  listNotesAction,
  reorderNoteAction,
  updateNoteAction,
} from "@/app/actions/notes";
import { featureEnabled, resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { noteExtensions } from "@/components/wiki/editor/extensions";
import { db } from "@/db/index";
import { notes } from "@/db/schema/notes";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { NOTE_DENIED_NODES } from "@/lib/notes/content";
import type { NoteView } from "@/lib/notes/service";
import { createNote, listNotes, plainTextFromNoteJson, reorderNote, updateNote } from "@/lib/notes/service";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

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
vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async () => (key: string) => key,
}));

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

const ctxOf = (userId: string): Ctx => ({
  userId,
  memberships: new Map(),
  projectRoles: new Map(),
  restrictedProjects: new Set(),
  systemRole: "user",
});

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

async function signIn(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}

describe("private notes", () => {
  it("rejects unauthenticated callers", async () => {
    const result = await listNotesAction({});
    expect(result.ok).toBe(false);
    const created = await createNoteAction({ title: "Hello", bodyJson: doc("Text") });
    expect(created.ok).toBe(false);
  });

  it("creates, lists, updates and deletes only the caller's notes", async () => {
    const user = await createUser();
    await signIn(user.id);
    const created = await createNoteAction({ title: "First", bodyJson: doc("One\ntwo\nthree") });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.bodyText).toBe("One two three");

    const listed = await listNotesAction({});
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data.items.map((item) => item.title)).toEqual(["First"]);

    const updated = await updateNoteAction({
      noteId: created.data.id,
      title: "Renamed",
      bodyJson: doc("New body"),
      expectedUpdatedAt: created.data.updatedAt,
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.bodyText).toBe("New body");
    expect(updated.data.updatedAt).not.toBe(created.data.updatedAt);

    const stale = await updateNoteAction({
      noteId: created.data.id,
      title: "Stale",
      bodyJson: doc("Stale body"),
      expectedUpdatedAt: created.data.updatedAt,
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.error.key).toBe("notes.changed");

    expect((await deleteNoteAction({ noteId: created.data.id })).ok).toBe(true);
    const after = await listNotesAction({});
    expect(after.ok && after.data.items).toEqual([]);
  });

  it("returns not found for another user's note and changes nothing", async () => {
    const owner = await createUser();
    const other = await createUser();
    const mine = await createNote(ctxOf(owner.id), { title: "Mine", bodyJson: doc("Secret") });
    await signIn(other.id);

    const read = await getNoteAction({ noteId: mine.id });
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.error.code).toBe("not_found");
    const edit = await updateNoteAction({ noteId: mine.id, title: "Hijack", bodyJson: doc("Nope") });
    expect(edit.ok).toBe(false);
    const remove = await deleteNoteAction({ noteId: mine.id });
    expect(remove.ok).toBe(false);
    const reorder = await reorderNoteAction({ noteId: mine.id, beforeId: null, afterId: null });
    expect(reorder.ok).toBe(false);

    const [row] = await db.select().from(notes).where(eqId(mine.id));
    expect(row?.title).toBe("Mine");
  });

  it("keeps drag-sorted fractional ranks scoped to the owner", async () => {
    const user = await createUser();
    const ctx = ctxOf(user.id);
    const a = await createNote(ctx, { title: "A", bodyJson: doc("a") });
    const b = await createNote(ctx, { title: "B", bodyJson: doc("b") });
    const c = await createNote(ctx, { title: "C", bodyJson: doc("c") });
    expect((await listNotes(ctx)).items.map((item) => item.id)).toEqual([c.id, b.id, a.id]);

    await reorderNote(ctx, { noteId: c.id, beforeId: a.id, afterId: null });
    expect((await listNotes(ctx)).items.map((item) => item.id)).toEqual([b.id, a.id, c.id]);

    const foreign = await createNote(ctxOf((await createUser()).id), { title: "X", bodyJson: doc("x") });
    await expect(reorderNote(ctx, { noteId: c.id, beforeId: foreign.id, afterId: null })).rejects.toThrow();
  });

  it("rejects media, embeds and oversized titles without writing", async () => {
    const user = await createUser();
    await signIn(user.id);
    const bad = [
      {
        title: "Image",
        bodyJson: {
          type: "doc",
          content: [{ type: "image", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000001/download" } }],
        },
      },
      { title: "Embed", bodyJson: { type: "doc", content: [{ type: "linkEmbed", attrs: { url: "https://example.test" } }] } },
      { title: "Mention", bodyJson: { type: "doc", content: [{ type: "mention", attrs: { userId: user.id, name: "Test" } }] } },
      { title: "x".repeat(121), bodyJson: doc("too long title") },
    ];
    for (const input of bad) {
      const result = await createNoteAction(input);
      expect(result.ok, JSON.stringify(input.title)).toBe(false);
    }
    const remaining = await listNotesAction({});
    expect(remaining.ok && remaining.data.items).toEqual([]);
  });
});

describe("private notes ordering, search and versions", () => {
  const titles = async (ctx: Ctx, query?: string) => (await listNotes(ctx, { query })).items.map((item) => item.title);

  it("does not change the version when a note is only reordered", async () => {
    const ctx = ctxOf((await createUser()).id);
    const a = await createNote(ctx, { title: "A", bodyJson: doc("a") });
    const b = await createNote(ctx, { title: "B", bodyJson: doc("b") });
    const moved = await reorderNote(ctx, { noteId: a.id, beforeId: null, afterId: b.id });
    expect(moved.updatedAt).toBe(a.updatedAt);
    const saved = await updateNote(ctx, { noteId: a.id, title: "A2", bodyJson: doc("a"), expectedUpdatedAt: a.updatedAt });
    expect(saved.title).toBe("A2");
  });

  it("gives concurrent creates distinct ranks", async () => {
    const ctx = ctxOf((await createUser()).id);
    await Promise.all(["1", "2", "3", "4"].map((title) => createNote(ctx, { title, bodyJson: doc(title) })));
    const ranks = (await listNotes(ctx)).items.map((item) => item.rank);
    expect(new Set(ranks).size).toBe(4);
  });

  it("repairs duplicate ranks when a note is dragged between them", async () => {
    const ctx = ctxOf((await createUser()).id);
    for (const title of ["A", "B", "C"]) await createNote(ctx, { title, bodyJson: doc(title) });
    await db.update(notes).set({ rank: "a0" });
    const [first, second, third] = (await listNotes(ctx)).items as [NoteView, NoteView, NoteView];
    await reorderNote(ctx, { noteId: third.id, beforeId: first.id, afterId: second.id });
    expect(await titles(ctx)).toEqual([first.title, third.title, second.title]);
  });

  it("keeps a move at the end of a loaded page ahead of the unloaded notes", async () => {
    const ctx = ctxOf((await createUser()).id);
    for (const title of ["C", "B", "A"]) await createNote(ctx, { title, bodyJson: doc(title) });
    const [a, b] = (await listNotes(ctx)).items as [NoteView, NoteView];
    // The client only knows A and B, and drops A after B: C must stay last.
    await reorderNote(ctx, { noteId: a.id, beforeId: b.id, afterId: null });
    expect(await titles(ctx)).toEqual(["B", "A", "C"]);
  });

  it("pages through every note once", async () => {
    const ctx = ctxOf((await createUser()).id);
    for (let index = 0; index < 52; index += 1) await createNote(ctx, { title: String(index), bodyJson: doc("x") });
    const first = await listNotes(ctx);
    const second = await listNotes(ctx, { cursor: first.nextCursor ?? undefined });
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(52);
    expect(second.nextCursor).toBeNull();
  });

  it("searches title and body as literal text, and stores no placeholder title", async () => {
    const ctx = ctxOf((await createUser()).id);
    await createNote(ctx, { title: "Groceries", bodyJson: doc("milk 100%") });
    const untitled = await createNote(ctx, { title: "  ", bodyJson: doc("other") });
    expect(untitled.title).toBe("");
    expect(await titles(ctx, "GROC")).toEqual(["Groceries"]);
    expect(await titles(ctx, "100%")).toEqual(["Groceries"]);
    expect(await titles(ctx, "_")).toEqual([]);
    expect(await titles(ctxOf((await createUser()).id), "milk")).toEqual([]);
  });

  it("keeps partly formatted words whole in the excerpt", () => {
    const text = (value: string) => ({ type: "text", text: value });
    const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
    expect(plainTextFromNoteJson({ type: "doc", content: [paragraph(text("hel"), text("lo")), paragraph(text("world"))] })).toBe(
      "hello world",
    );
  });

  it("leaves forbidden nodes out of the editor schema", () => {
    const names = Object.keys(getSchema(noteExtensions("")).nodes);
    for (const denied of NOTE_DENIED_NODES) expect(names, denied).not.toContain(denied);
    expect(names).toContain("table");
  });
});

describe("notes editor capabilities", () => {
  const caps = resolveCapabilities({ preset: "notes" });

  it("allows text and formatting", () => {
    for (const feature of [
      "bold",
      "italic",
      "headings",
      "bulletList",
      "taskList",
      "quote",
      "codeBlock",
      "table",
      "panel",
      "collapsible",
      "link",
      "slashMenu",
      "bubbleMenu",
    ] as const) {
      expect(featureEnabled(caps, feature), feature).toBe(true);
    }
  });

  it("forbids uploads, embeds and shared references", () => {
    for (const feature of [
      "image",
      "video",
      "audio",
      "diagram",
      "sketch",
      "linkEmbed",
      "ticketChip",
      "pageLink",
      "mention",
      "aiDraft",
    ] as const) {
      expect(featureEnabled(caps, feature), feature).toBe(false);
    }
  });
});

function eqId(id: string) {
  return eq(notes.id, id);
}
