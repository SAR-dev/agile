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
import { db } from "@/db/index";
import { notes } from "@/db/schema/notes";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { createNote, listNotes, reorderNote } from "@/lib/notes/service";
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
