import { and, asc, eq, getTableColumns, gt, ilike, or, sql } from "drizzle-orm";
import { generateNKeysBetween } from "fractional-indexing";
import { db } from "@/db/index";
import { notes } from "@/db/schema/notes";
import { checkContentJson, type EditorJson } from "@/lib/editor/validate-content";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { NOTE_DENIED_NODES, plainTextFromNoteJson } from "./content";

export { plainTextFromNoteJson };

export const NOTE_PAGE_SIZE = 50;
export const NOTE_MAX_TITLE = 120;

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

function validateNote(title: string, bodyJson: unknown): { bodyText: string } {
  const cleanTitle = title.trim();
  if (cleanTitle.length > NOTE_MAX_TITLE) throw new ValidationError({ key: "notes.titleTooLong" }, { title: "too_long" });
  const problem = checkContentJson(bodyJson, { label: "Note", deniedNodeTypes: NOTE_DENIED_NODES });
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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Serializes rank changes for one user, so two requests cannot hand out the same rank. */
async function lockOwnerList(tx: Tx, ctx: Ctx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`notes:${ctx.userId}`}))`);
}

const CURSOR_RE = /^([0-9A-Za-z]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Rows after the cursor in (rank, id) order. */
function after(cursor: string | undefined) {
  const match = cursor ? CURSOR_RE.exec(cursor) : null;
  if (!match) return undefined;
  const [, rank, id] = match as unknown as [string, string, string];
  return or(gt(notes.rank, rank), and(eq(notes.rank, rank), gt(notes.id, id)));
}

function matching(query: string | undefined) {
  const term = query?.trim();
  if (!term) return undefined;
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  return or(ilike(notes.title, pattern), ilike(notes.bodyText, pattern));
}

/** One page of the caller's notes in drag order, optionally only those containing `query`. */
export async function listNotes(ctx: Ctx, input: { cursor?: string; query?: string } = {}): Promise<NotePage> {
  const rows = await db
    .select(columns)
    .from(notes)
    .where(and(owned(ctx), after(input.cursor), matching(input.query)))
    .orderBy(asc(notes.rank), asc(notes.id))
    .limit(NOTE_PAGE_SIZE + 1);
  const items = rows.slice(0, NOTE_PAGE_SIZE).map(toView);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > NOTE_PAGE_SIZE && last ? `${last.rank}:${last.id}` : null };
}

export async function getNote(ctx: Ctx, noteId: string): Promise<NoteView> {
  return toView(await loadNote(ctx, noteId));
}

export async function createNote(ctx: Ctx, input: { title: string; bodyJson: unknown }): Promise<NoteView> {
  const { bodyText } = validateNote(input.title, input.bodyJson);
  return db.transaction(async (tx) => {
    await lockOwnerList(tx, ctx);
    const [first] = await tx.select({ rank: notes.rank }).from(notes).where(owned(ctx)).orderBy(asc(notes.rank)).limit(1);
    const [row] = await tx
      .insert(notes)
      // An untitled note is stored empty; the interface shows the translated placeholder.
      .values({
        userId: ctx.userId,
        title: input.title.trim(),
        bodyJson: input.bodyJson,
        bodyText,
        rank: rankBetween(null, first?.rank ?? null),
      })
      .returning(columns);
    if (!row) throw new Error("Could not create the note");
    return toView(row);
  });
}

export async function updateNote(
  ctx: Ctx,
  input: { noteId: string; title: string; bodyJson: unknown; expectedUpdatedAt?: string },
): Promise<NoteView> {
  return db.transaction(async (tx) => {
    // The row lock keeps a second save from passing the version check at the same time.
    const [current] = await tx
      .select(columns)
      .from(notes)
      .where(and(owned(ctx), eq(notes.id, input.noteId)))
      .for("update");
    if (!current) throw new NotFoundError({ key: "notes.notFound" });
    if (input.expectedUpdatedAt && current.updatedAtExact !== input.expectedUpdatedAt) {
      throw new ValidationError({ key: "notes.changed" }, { expectedUpdatedAt: "stale" });
    }
    const { bodyText } = validateNote(input.title, input.bodyJson);
    const [row] = await tx
      .update(notes)
      .set({ title: input.title.trim(), bodyJson: input.bodyJson, bodyText })
      .where(and(owned(ctx), eq(notes.id, input.noteId)))
      .returning(columns);
    if (!row) throw new NotFoundError({ key: "notes.notFound" });
    return toView(row);
  });
}

/**
 * Moves one note next to a neighbour: after `beforeId`, or else in front of `afterId`.
 * The other side is read from the database, so a partly loaded or stale client list
 * cannot send the note past notes it never saw.
 */
export async function reorderNote(ctx: Ctx, input: { noteId: string; beforeId: string | null; afterId: string | null }): Promise<NoteView> {
  return db.transaction(async (tx) => {
    await lockOwnerList(tx, ctx);
    const all = await tx.select({ id: notes.id, rank: notes.rank }).from(notes).where(owned(ctx)).orderBy(asc(notes.rank), asc(notes.id));
    const others = all.filter((row) => row.id !== input.noteId);
    const anchorId = input.beforeId ?? input.afterId;
    const anchor = others.findIndex((row) => row.id === anchorId);
    const known = (id: string | null) => !id || others.some((row) => row.id === id);
    if (others.length === all.length || !known(input.beforeId) || !known(input.afterId)) {
      throw new NotFoundError({ key: "notes.notFound" });
    }
    if (anchorId) {
      const index = input.beforeId ? anchor + 1 : anchor;
      const previous = others[index - 1]?.rank ?? null;
      const next = others[index]?.rank ?? null;
      if (previous !== null && next !== null && previous >= next) {
        // Two notes share a rank, so nothing fits between them: renumber this user's list once.
        const ids = others.map((row) => row.id);
        ids.splice(index, 0, input.noteId);
        const ranks = generateNKeysBetween(null, null, ids.length);
        for (const [position, id] of ids.entries()) {
          await tx
            .update(notes)
            .set({ rank: ranks[position] as string })
            .where(and(owned(ctx), eq(notes.id, id)));
        }
      } else {
        await tx
          .update(notes)
          .set({ rank: rankBetween(previous, next) })
          .where(and(owned(ctx), eq(notes.id, input.noteId)));
      }
    }
    const [row] = await tx
      .select(columns)
      .from(notes)
      .where(and(owned(ctx), eq(notes.id, input.noteId)));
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
