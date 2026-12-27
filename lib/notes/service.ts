import { and, asc, eq, getTableColumns, gt, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { notes } from "@/db/schema/notes";
import { checkContentJson, type EditorJson } from "@/lib/editor/validate-content";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";

export const NOTE_PAGE_SIZE = 50;
export const NOTE_MAX_TITLE = 120;

/** Node types that belong to shared wiki content but are forbidden in private notes. */
const DENIED_NODES = [
  "image",
  "video",
  "audio",
  "diagram",
  "sketch",
  "linkEmbed",
  "ticket",
  "pageLink",
  "mention",
  "tocMacro",
  "childPagesMacro",
];

const columns = {
  ...getTableColumns(notes),
  updatedAtExact: sql<string>`to_char(${notes.updatedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
};

type Row = typeof notes.$inferSelect & { updatedAtExact: string };

export type NoteView = {
  id: string;
  title: string;
  bodyJson: EditorJson;
  bodyText: string;
  rank: string;
  createdAt: string;
  updatedAt: string;
};

export type NotePage = { items: NoteView[]; nextCursor: string | null };

function toView(row: Row): NoteView {
  return {
    id: row.id,
    title: row.title,
    bodyJson: row.bodyJson as EditorJson,
    bodyText: row.bodyText,
    rank: row.rank,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAtExact,
  };
}

function owned(ctx: Ctx) {
  return eq(notes.userId, ctx.userId);
}

export function plainTextFromNoteJson(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as EditorJson;
  const parts: string[] = [];
  if (typeof node.text === "string") parts.push(node.text);
  if (Array.isArray(node.content)) for (const child of node.content) parts.push(plainTextFromNoteJson(child));
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function validateNote(title: string, bodyJson: unknown): { bodyText: string } {
  const cleanTitle = title.trim();
  if (cleanTitle.length > NOTE_MAX_TITLE) throw new ValidationError({ key: "notes.titleTooLong" }, { title: "too_long" });
  const problem = checkContentJson(bodyJson, { label: "Note", deniedNodeTypes: DENIED_NODES });
  if (problem) throw new ValidationError({ key: "notes.invalidContent" }, { bodyJson: problem });
  const bodyText = plainTextFromNoteJson(bodyJson);
  if (bodyText.length > 20_000) throw new ValidationError({ key: "notes.tooLong" }, { bodyJson: "too_long" });
  return { bodyText };
}

async function loadNote(ctx: Ctx, noteId: string): Promise<Row> {
  const [row] = await db
    .select(columns)
    .from(notes)
    .where(and(owned(ctx), eq(notes.id, noteId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "notes.notFound" });
  return row;
}

/** One page of the caller's notes in drag order, starting at the top when no cursor is given. */
export async function listNotes(ctx: Ctx, input: { cursor?: string } = {}): Promise<NotePage> {
  const rows = await db
    .select(columns)
    .from(notes)
    .where(and(owned(ctx), input.cursor ? gt(notes.rank, input.cursor) : undefined))
    .orderBy(asc(notes.rank), asc(notes.id))
    .limit(NOTE_PAGE_SIZE + 1);
  const items = rows.slice(0, NOTE_PAGE_SIZE).map(toView);
  return { items, nextCursor: rows.length > NOTE_PAGE_SIZE ? (items.at(-1)?.rank ?? null) : null };
}

export async function getNote(ctx: Ctx, noteId: string): Promise<NoteView> {
  return toView(await loadNote(ctx, noteId));
}

export async function createNote(ctx: Ctx, input: { title: string; bodyJson: unknown }): Promise<NoteView> {
  const { bodyText } = validateNote(input.title, input.bodyJson);
  const [first] = await db.select({ rank: notes.rank }).from(notes).where(owned(ctx)).orderBy(asc(notes.rank)).limit(1);
  const rank = rankBetween(null, first?.rank ?? null);
  const [row] = await db
    .insert(notes)
    .values({ userId: ctx.userId, title: input.title.trim() || "Untitled", bodyJson: input.bodyJson, bodyText, rank })
    .returning(columns);
  if (!row) throw new Error("Could not create the note");
  return toView(row);
}

export async function updateNote(
  ctx: Ctx,
  input: { noteId: string; title: string; bodyJson: unknown; expectedUpdatedAt?: string },
): Promise<NoteView> {
  const current = await loadNote(ctx, input.noteId);
  if (input.expectedUpdatedAt && current.updatedAtExact !== input.expectedUpdatedAt) {
    throw new ValidationError({ key: "notes.changed" }, { expectedUpdatedAt: "stale" });
  }
  const { bodyText } = validateNote(input.title, input.bodyJson);
  const [row] = await db
    .update(notes)
    .set({ title: input.title.trim() || "Untitled", bodyJson: input.bodyJson, bodyText })
    .where(and(owned(ctx), eq(notes.id, input.noteId)))
    .returning(columns);
  if (!row) throw new NotFoundError({ key: "notes.notFound" });
  return toView(row);
}

/** Moves one note between two neighbours using a fractional rank; nothing else is renumbered. */
export async function reorderNote(ctx: Ctx, input: { noteId: string; beforeId: string | null; afterId: string | null }): Promise<NoteView> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from ${notes} where ${notes.id} = ${input.noteId} and ${notes.userId} = ${ctx.userId} for update`);
    const [before] = input.beforeId
      ? await tx
          .select({ rank: notes.rank })
          .from(notes)
          .where(and(owned(ctx), eq(notes.id, input.beforeId)))
          .limit(1)
      : [];
    const [after] = input.afterId
      ? await tx
          .select({ rank: notes.rank })
          .from(notes)
          .where(and(owned(ctx), eq(notes.id, input.afterId)))
          .limit(1)
      : [];
    if ((input.beforeId && !before) || (input.afterId && !after)) {
      throw new NotFoundError({ key: "notes.notFound" });
    }
    const rank = rankBetween(before?.rank ?? null, after?.rank ?? null);
    const [row] = await tx
      .update(notes)
      .set({ rank })
      .where(and(owned(ctx), eq(notes.id, input.noteId)))
      .returning(columns);
    if (!row) throw new NotFoundError({ key: "notes.notFound" });
    return toView(row);
  });
}

export async function deleteNote(ctx: Ctx, noteId: string): Promise<void> {
  const deleted = await db
    .delete(notes)
    .where(and(owned(ctx), eq(notes.id, noteId)))
    .returning({ id: notes.id });
  if (deleted.length === 0) throw new NotFoundError({ key: "notes.notFound" });
}
