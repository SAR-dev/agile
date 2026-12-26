import "server-only";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChatMessages, aiChatReferences, aiChats } from "@/db/schema/ai-chat";
import * as aiSettings from "@/lib/ai/settings-service";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import type { ReferenceId } from "./reference-types";

export const MAX_CHATS_PER_PROJECT = 50;
const MAX_TITLE_LENGTH = 80;
const CONTEXT_MESSAGES = 10;

/** The caller must already have loaded the project through `getScoped`. */
export type ChatScope = { ctx: Ctx; workspaceId: string; projectId: string };
export type ChatFinishReason = "stop" | "length" | "aborted" | "error";

function assertMayUse({ ctx, workspaceId, projectId }: ChatScope): void {
  assertCan(ctx, "ai:use", { workspaceId, projectId });
}

async function assertEnabled(scope: ChatScope): Promise<void> {
  assertMayUse(scope);
  const settings = await aiSettings.getSettings(scope.workspaceId);
  if (!settings.enabled) throw new ValidationError({ key: "ai.notEnabled" });
}

function ownedBy({ ctx, workspaceId, projectId }: ChatScope) {
  return and(eq(aiChats.userId, ctx.userId), eq(aiChats.workspaceId, workspaceId), eq(aiChats.projectId, projectId));
}

export async function listChats(scope: ChatScope) {
  await assertEnabled(scope);
  return db
    .select({ id: aiChats.id, title: aiChats.title, updatedAt: aiChats.updatedAt })
    .from(aiChats)
    .where(ownedBy(scope))
    .orderBy(desc(aiChats.updatedAt))
    .limit(MAX_CHATS_PER_PROJECT);
}

export async function getChat(scope: ChatScope, chatId: string) {
  await assertEnabled(scope);
  const [chat] = await db
    .select({ id: aiChats.id, title: aiChats.title, updatedAt: aiChats.updatedAt })
    .from(aiChats)
    .where(and(eq(aiChats.id, chatId), ownedBy(scope)));
  if (!chat) throw new NotFoundError("Chat not found");
  const messages = await db
    .select({
      id: aiChatMessages.id,
      clientMessageId: aiChatMessages.clientMessageId,
      role: aiChatMessages.role,
      content: aiChatMessages.content,
      finishReason: aiChatMessages.finishReason,
      references: aiChatMessages.references,
    })
    .from(aiChatMessages)
    .where(eq(aiChatMessages.chatId, chatId))
    .orderBy(asc(aiChatMessages.seq));
  // A question keeps the browser's id, so it can still be retried after a reload.
  return { ...chat, messages: messages.map(({ clientMessageId, ...message }) => ({ ...message, id: clientMessageId ?? message.id })) };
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
 * conversation ending with it. Sending the latest question again (retry) reuses
 * the saved row. Its reply stays until `saveReply` overwrites it, so a retry
 * that fails before any text arrives loses nothing.
 */
export async function saveQuestion(
  scope: ChatScope,
  input: { chatId: string; messageId: string; content: string },
): Promise<{ replySeq: number; messages: { role: "user" | "assistant"; content: string }[] }> {
  await assertEnabled(scope);
  const at = now();
  return db.transaction(async (tx) => {
    const created = await tx
      .insert(aiChats)
      .values({
        id: input.chatId,
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        userId: scope.ctx.userId,
        title: Array.from(input.content.trim().replace(/\s+/g, " ")).slice(0, MAX_TITLE_LENGTH).join(""),
        createdAt: at,
        updatedAt: at,
      })
      .onConflictDoNothing()
      .returning({ id: aiChats.id });

    // The row lock keeps two tabs from taking the same number. Someone else's id is "not found".
    const [chat] = await tx
      .select({ id: aiChats.id })
      .from(aiChats)
      .where(and(eq(aiChats.id, input.chatId), ownedBy(scope)))
      .for("update");
    if (!chat) throw new NotFoundError("Chat not found");

    const [lastQuestion] = await tx
      .select({ seq: aiChatMessages.seq, clientMessageId: aiChatMessages.clientMessageId })
      .from(aiChatMessages)
      .where(and(eq(aiChatMessages.chatId, chat.id), eq(aiChatMessages.role, "user")))
      .orderBy(desc(aiChatMessages.seq))
      .limit(1);

    const retry = lastQuestion?.clientMessageId === input.messageId;
    const seq = retry ? lastQuestion.seq : (lastQuestion?.seq ?? -1) + 2;
    if (!retry) {
      // An older question sent again hits the unique client id and is refused.
      const inserted = await tx
        .insert(aiChatMessages)
        .values({ chatId: chat.id, seq, role: "user", content: input.content, clientMessageId: input.messageId, createdAt: at })
        .onConflictDoNothing()
        .returning({ id: aiChatMessages.id });
      if (inserted.length === 0) throw new ValidationError("This message was already sent");
    }
    await tx.update(aiChats).set({ updatedAt: at }).where(eq(aiChats.id, chat.id));

    if (created.length > 0) {
      const extra = await tx
        .select({ id: aiChats.id })
        .from(aiChats)
        .where(ownedBy(scope))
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
      .select({ role: aiChatMessages.role, content: aiChatMessages.content })
      .from(aiChatMessages)
      .where(and(eq(aiChatMessages.chatId, chat.id), lte(aiChatMessages.seq, seq)))
      .orderBy(desc(aiChatMessages.seq))
      .limit(CONTEXT_MESSAGES);
    return { replySeq: seq + 1, messages: recent.reverse() };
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
