import { and, desc, eq, getTableColumns, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { todos } from "@/db/schema/todos";
import { hasCommentContent, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import { isUniqueViolation } from "@/lib/db/unique";
import type { EditorJson } from "@/lib/editor/validate-content";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { defaultTodoBody } from "./default-message";
import { checkTodoJson, TODO_MAX_JSON, TODO_MAX_TEXT } from "./rich-text";
import { loadSources, type TodoSourceType } from "./sources";
import type { AddSourceTodoResult, SetTodoDoneResult, TodoPage, TodoStatus, TodoView } from "./types";
import { filterVisibleTodos } from "./visibility";

export const TODO_PAGE_SIZE = 50;

const columns = {
  ...getTableColumns(todos),
  /** A JS Date drops microseconds, which would make the page cursor skip or repeat rows. */
  createdAtExact: sql<string>`to_char(${todos.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
};

type Row = typeof todos.$inferSelect & { createdAtExact: string };

function toView(row: Row): TodoView {
  return {
    id: row.id,
    bodyJson: row.bodyJson as EditorJson,
    sourceType: row.sourceType,
    doneAt: row.doneAt?.toISOString() ?? null,
    createdAt: row.createdAtExact,
  };
}

/** Every read and write is limited to the caller's own rows in one workspace. */
function ownedBy(ctx: Ctx, workspaceId: string) {
  assertCan(ctx, "workspace:view", { workspaceId });
  return and(eq(todos.workspaceId, workspaceId), eq(todos.userId, ctx.userId));
}

/** Another user's item, another workspace's item and a hidden item all read as not found. */
async function loadTodo(ctx: Ctx, workspaceId: string, todoId: string): Promise<Row> {
  const rows = await db
    .select(columns)
    .from(todos)
    .where(and(ownedBy(ctx, workspaceId), eq(todos.id, todoId)))
    .limit(1);
  const [row] = await filterVisibleTodos(ctx, workspaceId, rows);
  if (!row) throw new NotFoundError({ key: "todos.notFound" });
  return row;
}

function assertValidBody(bodyJson: unknown): void {
  const problem = checkTodoJson(bodyJson);
  if (problem) throw new ValidationError(problem, { bodyJson: problem });
  if (!hasCommentContent(bodyJson)) throw new ValidationError({ key: "todos.empty" });
  if (plainTextFromCommentJson(bodyJson).length > TODO_MAX_TEXT || JSON.stringify(bodyJson).length > TODO_MAX_JSON) {
    throw new ValidationError({ key: "todos.tooLong" });
  }
}

/** One page of open or done items, newest first. Hidden items are skipped and the page is refilled. */
export async function listTodos(ctx: Ctx, workspaceId: string, input: { status: TodoStatus; cursor?: string }): Promise<TodoPage> {
  const scope = and(ownedBy(ctx, workspaceId), input.status === "open" ? isNull(todos.doneAt) : isNotNull(todos.doneAt));
  const visible: Row[] = [];
  let cursor = input.cursor;
  while (visible.length <= TODO_PAGE_SIZE) {
    const [at, id] = cursor?.split("_") ?? [];
    const batch = await db
      .select(columns)
      .from(todos)
      .where(and(scope, at && id ? sql`(${todos.createdAt}, ${todos.id}) < (${at}::timestamptz, ${id}::uuid)` : undefined))
      .orderBy(desc(todos.createdAt), desc(todos.id))
      .limit(TODO_PAGE_SIZE + 1);
    visible.push(...(await filterVisibleTodos(ctx, workspaceId, batch)));
    const last = batch.at(-1);
    if (!last || batch.length <= TODO_PAGE_SIZE) break;
    cursor = `${last.createdAtExact}_${last.id}`;
  }
  const items = visible.slice(0, TODO_PAGE_SIZE);
  const last = items.at(-1);
  return {
    items: items.map(toView),
    nextCursor: last && visible.length > TODO_PAGE_SIZE ? `${last.createdAtExact}_${last.id}` : null,
  };
}

/** A typed item. */
export async function createTodo(ctx: Ctx, workspaceId: string, input: { bodyJson: unknown }): Promise<TodoView> {
  assertCan(ctx, "workspace:view", { workspaceId });
  assertValidBody(input.bodyJson);
  const [row] = await db.insert(todos).values({ workspaceId, userId: ctx.userId, bodyJson: input.bodyJson }).returning(columns);
  if (!row) throw new Error("Could not create the to-do");
  return toView(row);
}

export async function updateTodo(ctx: Ctx, workspaceId: string, input: { todoId: string; bodyJson: unknown }): Promise<TodoView> {
  await loadTodo(ctx, workspaceId, input.todoId);
  assertValidBody(input.bodyJson);
  const [row] = await db
    .update(todos)
    .set({ bodyJson: input.bodyJson })
    .where(and(ownedBy(ctx, workspaceId), eq(todos.id, input.todoId)))
    .returning(columns);
  if (!row) throw new NotFoundError({ key: "todos.notFound" });
  return toView(row);
}

async function openTodoFor(ctx: Ctx, workspaceId: string, source: Pick<Row, "sourceType" | "sourceId">): Promise<Row | undefined> {
  if (!source.sourceType || !source.sourceId) return undefined;
  const [row] = await db
    .select(columns)
    .from(todos)
    .where(
      and(ownedBy(ctx, workspaceId), eq(todos.sourceType, source.sourceType), eq(todos.sourceId, source.sourceId), isNull(todos.doneAt)),
    )
    .limit(1);
  return row;
}

/**
 * "Add to to-do": one open item per source. An open one is returned instead of adding
 * another; once it is done, a new one is made.
 */
export async function addSourceTodo(
  ctx: Ctx,
  workspaceId: string,
  input: { sourceType: TodoSourceType; sourceId: string },
  locale: string,
): Promise<AddSourceTodoResult> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const [source] = await loadSources(ctx, workspaceId, input.sourceType, [input.sourceId]);
  if (!source) throw new NotFoundError({ key: "todos.sourceNotFound" });
  const key = { sourceType: input.sourceType, sourceId: input.sourceId };

  const existing = await openTodoFor(ctx, workspaceId, key);
  if (existing) return { todo: toView(existing), created: false };
  try {
    const [row] = await db
      .insert(todos)
      .values({ workspaceId, userId: ctx.userId, ...key, bodyJson: defaultTodoBody(locale, input.sourceType, source) })
      .returning(columns);
    if (!row) throw new Error("Could not create the to-do");
    return { todo: toView(row), created: true };
  } catch (error) {
    // A double click can race past the check above; the unique index decides.
    const open = isUniqueViolation(error) ? await openTodoFor(ctx, workspaceId, key) : undefined;
    if (open) return { todo: toView(open), created: false };
    throw error;
  }
}

/** One item by id, or null when the caller has no visible item with that id. */
export async function findTodo(ctx: Ctx, workspaceId: string, todoId: string): Promise<TodoView | null> {
  try {
    return toView(await loadTodo(ctx, workspaceId, todoId));
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** Finishes or reopens an item. A source keeps at most one open item, so reopening may return that one instead. */
export async function setTodoDone(ctx: Ctx, workspaceId: string, input: { todoId: string; done: boolean }): Promise<SetTodoDoneResult> {
  const current = await loadTodo(ctx, workspaceId, input.todoId);
  if (input.done === (current.doneAt !== null)) return { todo: toView(current), alreadyOpen: false };

  if (!input.done) {
    const open = await openTodoFor(ctx, workspaceId, current);
    if (open) return { todo: toView(open), alreadyOpen: true };
  }
  try {
    const [row] = await db
      .update(todos)
      .set({ doneAt: input.done ? now() : null })
      .where(and(ownedBy(ctx, workspaceId), eq(todos.id, current.id)))
      .returning(columns);
    if (!row) throw new NotFoundError({ key: "todos.notFound" });
    return { todo: toView(row), alreadyOpen: false };
  } catch (error) {
    // Two reopen requests can race past the check above; the unique index decides.
    const open = !input.done && isUniqueViolation(error) ? await openTodoFor(ctx, workspaceId, current) : undefined;
    if (open) return { todo: toView(open), alreadyOpen: true };
    throw error;
  }
}

/** Removes the item only; its source is never touched. */
export async function deleteTodo(ctx: Ctx, workspaceId: string, todoId: string): Promise<{ id: string }> {
  await loadTodo(ctx, workspaceId, todoId);
  await db.delete(todos).where(and(ownedBy(ctx, workspaceId), eq(todos.id, todoId)));
  return { id: todoId };
}
