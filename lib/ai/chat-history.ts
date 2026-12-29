import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { aiChatFolders, aiChatMessages, aiChatReferences, aiChats } from "@/db/schema/ai-chat";
import { tickets } from "@/db/schema/tickets";
import { pages } from "@/db/schema/wiki";
import * as aiSettings from "@/lib/ai/settings-service";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { formatTicketKey } from "@/lib/utils";
import { attachFiles, filesByMessage, uploadsOf } from "./chat-files";
import { cleanChatTitle, MAX_PINNED_CHATS } from "./chat-limits";
import { isSubject, subjectVisible } from "./chat-subject";
import { chatProjects } from "./chat-workspace";
import type { ReferenceId } from "./reference-types";

export const MAX_CHATS_PER_PROJECT = 50;
const CONTEXT_MESSAGES = 10;

/** The caller must already have loaded a project through `getScoped`. Null is the chats of no project. */
export type ChatScope = { ctx: Ctx; workspaceId: string; projectId: string | null };
export type ChatFinishReason = "stop" | "length" | "aborted" | "error";

export function assertMayUse({ ctx, workspaceId, projectId }: ChatScope): void {
  assertCan(ctx, "ai:use", { workspaceId, projectId: projectId ?? undefined });
}

/** Matches one project's rows, or the rows without a project. */
export function inProject(column: AnyPgColumn, projectId: string | null) {
  return projectId ? eq(column, projectId) : isNull(column);
}

export async function assertEnabled(scope: ChatScope): Promise<aiSettings.AiSettingsView> {
  assertMayUse(scope);
  const settings = await aiSettings.getSettings(scope.workspaceId);
  if (!settings.enabled) throw new ValidationError({ key: "ai.notEnabled" });
  return settings;
}

function ownedBy({ ctx, workspaceId, projectId }: ChatScope) {
  return and(eq(aiChats.userId, ctx.userId), eq(aiChats.workspaceId, workspaceId), inProject(aiChats.projectId, projectId));
}

export async function listChats(scope: ChatScope) {
  await assertEnabled(scope);
  const columns = {
    id: aiChats.id,
    title: aiChats.title,
    updatedAt: aiChats.updatedAt,
    pinnedAt: aiChats.pinnedAt,
    folderId: aiChats.folderId,
    emoji: aiChats.emoji,
  };
  // Two queries, so old pinned chats are never pushed out by the limit on the others.
  const [pinned, recent] = await Promise.all([
    db
      .select(columns)
      .from(aiChats)
      .where(and(ownedBy(scope), subjectVisible(scope), isNotNull(aiChats.pinnedAt)))
      .orderBy(desc(aiChats.pinnedAt)),
    db
      .select(columns)
      .from(aiChats)
      .where(and(ownedBy(scope), subjectVisible(scope), isNull(aiChats.pinnedAt)))
      .orderBy(desc(aiChats.updatedAt))
      .limit(MAX_CHATS_PER_PROJECT),
  ]);
  return [...pinned, ...recent];
}

/**
 * Every chat of the person in the workspace that they may still open, each with its
 * project and what to call it: the ticket, the page, or else the project. A chat of no
 * project has neither. No limit of its own: the caps are applied when chats are saved.
 */
export async function listWorkspaceChats(ctx: Ctx, workspaceId: string) {
  await assertEnabled({ ctx, workspaceId, projectId: null });
  const projects = new Map((await chatProjects(ctx, workspaceId)).map((project) => [project.id, project.key]));
  const rows = await db
    .select({
      id: aiChats.id,
      title: aiChats.title,
      updatedAt: aiChats.updatedAt,
      pinnedAt: aiChats.pinnedAt,
      folderId: aiChats.folderId,
      emoji: aiChats.emoji,
      projectId: aiChats.projectId,
      subjectKind: aiChats.subjectKind,
      subjectId: aiChats.subjectId,
    })
    .from(aiChats)
    .where(
      and(
        eq(aiChats.userId, ctx.userId),
        eq(aiChats.workspaceId, workspaceId),
        or(isNull(aiChats.projectId), projects.size > 0 ? inArray(aiChats.projectId, [...projects.keys()]) : undefined),
        subjectVisible({ ctx, workspaceId, projectId: null }),
      ),
    )
    .orderBy(desc(aiChats.updatedAt));

  // `subjectVisible` has already checked access, so the names can be read by id.
  const idsOf = (kind: "ticket" | "page") => rows.flatMap((row) => (row.subjectKind === kind && row.subjectId ? [row.subjectId] : []));
  const ticketIds = idsOf("ticket");
  const pageIds = idsOf("page");
  const [ticketRows, pageRows] = await Promise.all([
    ticketIds.length > 0 ? db.select({ id: tickets.id, number: tickets.number }).from(tickets).where(inArray(tickets.id, ticketIds)) : [],
    pageIds.length > 0 ? db.select({ id: pages.id, title: pages.title }).from(pages).where(inArray(pages.id, pageIds)) : [],
  ]);
  const numbers = new Map(ticketRows.map((row) => [row.id, row.number]));
  const titles = new Map(pageRows.map((row) => [row.id, row.title]));

  const chats = rows.map(({ projectId, subjectKind, subjectId, ...chat }) => {
    const projectKey = projectId ? (projects.get(projectId) ?? null) : null;
    const number = subjectKind === "ticket" && subjectId ? numbers.get(subjectId) : undefined;
    const page = subjectKind === "page" && subjectId ? titles.get(subjectId) : undefined;
    const label = projectKey && number !== undefined ? formatTicketKey(projectKey, number) : (page ?? projectKey);
    return { ...chat, projectKey, label };
  });
  const pinnedFirst = chats.filter((chat) => chat.pinnedAt).sort((a, b) => Number(b.pinnedAt) - Number(a.pinnedAt));
  return [...pinnedFirst, ...chats.filter((chat) => !chat.pinnedAt)];
}

export async function getChat(scope: ChatScope, chatId: string) {
  await assertEnabled(scope);
  const [chat] = await db
    .select({
      id: aiChats.id,
      title: aiChats.title,
      updatedAt: aiChats.updatedAt,
      subjectKind: aiChats.subjectKind,
      subjectId: aiChats.subjectId,
    })
    .from(aiChats)
    .where(and(eq(aiChats.id, chatId), ownedBy(scope), subjectVisible(scope)));
  if (!chat) throw new NotFoundError("Chat not found");
  const messages = await db
    .select({
      id: aiChatMessages.id,
      clientMessageId: aiChatMessages.clientMessageId,
      role: aiChatMessages.role,
      content: aiChatMessages.content,
      finishReason: aiChatMessages.finishReason,
      references: aiChatMessages.references,
      createdAt: aiChatMessages.createdAt,
    })
    .from(aiChatMessages)
    .where(eq(aiChatMessages.chatId, chatId))
    .orderBy(asc(aiChatMessages.seq));
  const files = await filesByMessage(messages.map((message) => message.id));
  // A question keeps the browser's id, so it can still be retried after a reload.
  return {
    ...chat,
    messages: messages.map(({ clientMessageId, ...message }) => ({
      ...message,
      id: clientMessageId ?? message.id,
      files: files.get(message.id) ?? [],
    })),
  };
}

/** The person's most recently used chat about a ticket or page, or null. */
export async function latestChatAbout(scope: ChatScope, subject: ReferenceId): Promise<string | null> {
  await assertEnabled(scope);
  const [chat] = await db
    .select({ id: aiChats.id })
    .from(aiChats)
    .where(and(ownedBy(scope), subjectVisible(scope), eq(aiChats.subjectKind, subject.kind), eq(aiChats.subjectId, subject.id)))
    .orderBy(desc(aiChats.updatedAt))
    .limit(1);
  return chat?.id ?? null;
}

/** Turns a ticket or page chat into a plain chat. Does nothing for a chat that is not the caller's. */
export async function removeSubject(scope: ChatScope, chatId: string): Promise<void> {
  assertMayUse(scope);
  await db
    .update(aiChats)
    .set({ subjectKind: null, subjectId: null })
    .where(and(eq(aiChats.id, chatId), ownedBy(scope)));
}

/** Allowed while AI is switched off, so people can still remove what they wrote. */
export async function deleteChat(scope: ChatScope, chatId: string): Promise<void> {
  assertMayUse(scope);
  const removed = await db
    .delete(aiChats)
    .where(and(eq(aiChats.id, chatId), ownedBy(scope)))
    .returning({ id: aiChats.id });
  if (removed.length === 0) throw new NotFoundError("Chat not found");
}

/** Leaves `updatedAt` alone, so the list keeps its order and retention does not restart. Allowed while AI is off. */
export async function renameChat(scope: ChatScope, chatId: string, title: string): Promise<string> {
  assertMayUse(scope);
  const cleaned = cleanChatTitle(title);
  if (!cleaned) throw new ValidationError({ key: "ai.titleRequired" });
  const renamed = await db
    .update(aiChats)
    .set({ title: cleaned })
    .where(and(eq(aiChats.id, chatId), ownedBy(scope)))
    .returning({ id: aiChats.id });
  if (renamed.length === 0) throw new NotFoundError("Chat not found");
  return cleaned;
}

/** Like renaming, does not touch `updatedAt`. */
export async function setPinned(scope: ChatScope, chatId: string, pinned: boolean): Promise<void> {
  assertMayUse(scope);
  await db.transaction(async (tx) => {
    // Without this, two tabs could both count nine pins and save an eleventh.
    const lock = `ai-chat-pin:${scope.ctx.userId}:${scope.projectId}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
    const [chat] = await tx
      .select({ pinnedAt: aiChats.pinnedAt })
      .from(aiChats)
      .where(and(eq(aiChats.id, chatId), ownedBy(scope)))
      .for("update");
    if (!chat) throw new NotFoundError("Chat not found");
    if (pinned === (chat.pinnedAt !== null)) return;
    if (pinned) {
      const [row] = await tx
        .select({ total: count() })
        .from(aiChats)
        .where(and(ownedBy(scope), isNotNull(aiChats.pinnedAt)));
      if ((row?.total ?? 0) >= MAX_PINNED_CHATS) {
        throw new ValidationError({ key: "ai.pinLimit", values: { count: MAX_PINNED_CHATS } });
      }
    }
    await tx
      .update(aiChats)
      .set({ pinnedAt: pinned ? now() : null })
      .where(eq(aiChats.id, chatId));
  });
}

/** Moves a chat into one of the person's folders in this workspace, or out with null. Does not touch `updatedAt`. */
export async function moveChat(scope: ChatScope, chatId: string, folderId: string | null): Promise<void> {
  assertMayUse(scope);
  await db.transaction(async (tx) => {
    if (folderId) {
      // The foreign key accepts anyone's folder, so ownership is checked here. Locked against a delete in between.
      const [folder] = await tx
        .select({ id: aiChatFolders.id })
        .from(aiChatFolders)
        .where(
          and(eq(aiChatFolders.id, folderId), eq(aiChatFolders.userId, scope.ctx.userId), eq(aiChatFolders.workspaceId, scope.workspaceId)),
        )
        .for("share");
      if (!folder) throw new NotFoundError("Folder not found");
    }
    const moved = await tx
      .update(aiChats)
      .set({ folderId })
      .where(and(eq(aiChats.id, chatId), ownedBy(scope)))
      .returning({ id: aiChats.id });
    if (moved.length === 0) throw new NotFoundError("Chat not found");
  });
}

export async function setChatEmoji(scope: ChatScope, chatId: string, emoji: string | null): Promise<void> {
  assertMayUse(scope);
  const updated = await db
    .update(aiChats)
    .set({ emoji })
    .where(and(eq(aiChats.id, chatId), ownedBy(scope)))
    .returning({ id: aiChats.id });
  if (updated.length === 0) throw new NotFoundError("Chat not found");
}

/** Does nothing for a chat that is not saved yet, or is not the caller's. Allowed while AI is off, like deleting. */
export async function detachReference(scope: ChatScope, chatId: string, ref: ReferenceId): Promise<void> {
  assertMayUse(scope);
  const owned = db
    .select({ id: aiChats.id })
    .from(aiChats)
    .where(and(eq(aiChats.id, chatId), ownedBy(scope)));
  await db
    .delete(aiChatReferences)
    .where(and(inArray(aiChatReferences.chatId, owned), eq(aiChatReferences.kind, ref.kind), eq(aiChatReferences.targetId, ref.id)));
}

/**
 * Saves a question, creating the chat on the first one, and returns the recent
 * conversation ending with it. Sending the latest question again reuses the
 * saved row. With the same text (retry), its reply stays until `saveReply`
 * overwrites it, so a retry that fails before any text arrives loses nothing.
 * With different text (edit), the question is rewritten and the old reply,
 * which answered something else, is removed. The title stays. `fileIds` apply to a
 * new question only: a saved one keeps the files it was first sent with.
 * `subject` likewise applies only when this question creates the chat.
 */
export async function saveQuestion(
  scope: ChatScope,
  input: { chatId: string; messageId: string; content: string; fileIds?: string[]; subject?: ReferenceId },
): Promise<{
  subject: ReferenceId | null;
  questionIds: string[];
  replySeq: number;
  messages: { role: "user" | "assistant"; content: string }[];
}> {
  const settings = await assertEnabled(scope);
  const subject = input.subject && (await isSubject(scope, input.subject)) ? input.subject : null;
  const at = now();
  return db.transaction(async (tx) => {
    const created = await tx
      .insert(aiChats)
      .values({
        id: input.chatId,
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        userId: scope.ctx.userId,
        title: cleanChatTitle(input.content),
        ...(subject ? { subjectKind: subject.kind, subjectId: subject.id } : {}),
        createdAt: at,
        updatedAt: at,
      })
      .onConflictDoNothing()
      .returning({ id: aiChats.id });

    // Asked for a ticket or page that cannot be opened: roll the new chat back.
    if (created.length > 0 && input.subject && !subject) {
      throw new NotFoundError(input.subject.kind === "page" ? "Page not found" : "Ticket not found");
    }

    // The row lock keeps two tabs from taking the same number. Someone else's id is "not found".
    const [chat] = await tx
      .select({ id: aiChats.id, subjectKind: aiChats.subjectKind, subjectId: aiChats.subjectId })
      .from(aiChats)
      .where(and(eq(aiChats.id, input.chatId), ownedBy(scope), subjectVisible(scope)))
      .for("update");
    if (!chat) throw new NotFoundError("Chat not found");

    const [lastQuestion] = await tx
      .select({ seq: aiChatMessages.seq, clientMessageId: aiChatMessages.clientMessageId, content: aiChatMessages.content })
      .from(aiChatMessages)
      .where(and(eq(aiChatMessages.chatId, chat.id), eq(aiChatMessages.role, "user")))
      .orderBy(desc(aiChatMessages.seq))
      .limit(1);

    const retry = lastQuestion?.clientMessageId === input.messageId;
    const seq = retry ? lastQuestion.seq : (lastQuestion?.seq ?? -1) + 2;
    if (retry && lastQuestion.content !== input.content) {
      await tx
        .update(aiChatMessages)
        .set({ content: input.content })
        .where(and(eq(aiChatMessages.chatId, chat.id), eq(aiChatMessages.seq, seq)));
      await tx.delete(aiChatMessages).where(and(eq(aiChatMessages.chatId, chat.id), gt(aiChatMessages.seq, seq)));
    } else if (!retry) {
      // An older question sent again hits the unique client id and is refused.
      const inserted = await tx
        .insert(aiChatMessages)
        .values({ chatId: chat.id, seq, role: "user", content: input.content, clientMessageId: input.messageId, createdAt: at })
        .onConflictDoNothing()
        .returning({ id: aiChatMessages.id });
      const [question] = inserted;
      if (!question) throw new ValidationError("This message was already sent");
      await attachFiles(tx, scope, chat.id, question.id, input.fileIds ?? [], uploadsOf(settings));
    }
    await tx.update(aiChats).set({ updatedAt: at }).where(eq(aiChats.id, chat.id));

    if (created.length > 0) {
      const extra = await tx
        .select({ id: aiChats.id })
        .from(aiChats)
        .where(and(ownedBy(scope), isNull(aiChats.pinnedAt)))
        .orderBy(desc(aiChats.updatedAt))
        .offset(MAX_CHATS_PER_PROJECT);
      if (extra.length > 0) {
        await tx.delete(aiChats).where(
          inArray(
            aiChats.id,
            extra.map((row) => row.id),
          ),
        );
      }
    }

    const recent = await tx
      .select({ id: aiChatMessages.id, role: aiChatMessages.role, content: aiChatMessages.content })
      .from(aiChatMessages)
      .where(and(eq(aiChatMessages.chatId, chat.id), lte(aiChatMessages.seq, seq)))
      .orderBy(desc(aiChatMessages.seq))
      .limit(CONTEXT_MESSAGES);
    recent.reverse();
    return {
      subject: chat.subjectKind && chat.subjectId ? { kind: chat.subjectKind, id: chat.subjectId } : null,
      replySeq: seq + 1,
      questionIds: recent.filter((message) => message.role === "user").map((message) => message.id),
      messages: recent.map(({ role, content }) => ({ role, content })),
    };
  });
}

/** Does nothing for an empty reply, or when the chat was deleted while it streamed. */
export async function saveReply(input: {
  chatId: string;
  seq: number;
  content: string;
  finishReason: ChatFinishReason;
  references?: ReferenceId[];
}): Promise<void> {
  if (!input.content.trim()) return;
  const at = now();
  await db.transaction(async (tx) => {
    const [chat] = await tx.update(aiChats).set({ updatedAt: at }).where(eq(aiChats.id, input.chatId)).returning({ id: aiChats.id });
    if (!chat) return;
    const reply = { content: input.content, finishReason: input.finishReason, references: input.references ?? null };
    await tx
      .insert(aiChatMessages)
      .values({ chatId: chat.id, seq: input.seq, role: "assistant", createdAt: at, ...reply })
      .onConflictDoUpdate({ target: [aiChatMessages.chatId, aiChatMessages.seq], set: reply });
  });
}
