import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChatFolders } from "@/db/schema/ai-chat";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertEnabled, assertMayUse, type ChatScope, inProject } from "./chat-history";
import { cleanFolderName, MAX_CHAT_FOLDERS } from "./chat-limits";

export type FolderInput = { name: string; emoji: string | null };

function ownedBy({ ctx, workspaceId, projectId }: ChatScope) {
  return and(
    eq(aiChatFolders.userId, ctx.userId),
    eq(aiChatFolders.workspaceId, workspaceId),
    inProject(aiChatFolders.projectId, projectId),
  );
}

function cleanName(value: string): string {
  const name = cleanFolderName(value);
  if (!name) throw new ValidationError({ key: "ai.folderNameRequired" });
  return name;
}

export async function listFolders(scope: ChatScope) {
  await assertEnabled(scope);
  const folders = await db
    .select({ id: aiChatFolders.id, name: aiChatFolders.name, emoji: aiChatFolders.emoji })
    .from(aiChatFolders)
    .where(ownedBy(scope));
  return folders.sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

export async function createFolder(scope: ChatScope, input: FolderInput): Promise<string> {
  assertMayUse(scope);
  const name = cleanName(input.name);
  return db.transaction(async (tx) => {
    // Without this, two tabs could both pass the count.
    const lock = `ai-chat-folder:${scope.ctx.userId}:${scope.projectId}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
    const [row] = await tx.select({ total: count() }).from(aiChatFolders).where(ownedBy(scope));
    if ((row?.total ?? 0) >= MAX_CHAT_FOLDERS) {
      throw new ValidationError({ key: "ai.folderLimit", values: { count: MAX_CHAT_FOLDERS } });
    }
    const [folder] = await tx
      .insert(aiChatFolders)
      .values({ workspaceId: scope.workspaceId, projectId: scope.projectId, userId: scope.ctx.userId, name, emoji: input.emoji })
      .returning({ id: aiChatFolders.id });
    if (!folder) throw new Error("Folder was not saved");
    return folder.id;
  });
}

export async function updateFolder(scope: ChatScope, folderId: string, input: FolderInput): Promise<void> {
  assertMayUse(scope);
  const updated = await db
    .update(aiChatFolders)
    .set({ name: cleanName(input.name), emoji: input.emoji })
    .where(and(eq(aiChatFolders.id, folderId), ownedBy(scope)))
    .returning({ id: aiChatFolders.id });
  if (updated.length === 0) throw new NotFoundError("Folder not found");
}

/** The chats stay and become unfiled. */
export async function deleteFolder(scope: ChatScope, folderId: string): Promise<void> {
  assertMayUse(scope);
  const removed = await db
    .delete(aiChatFolders)
    .where(and(eq(aiChatFolders.id, folderId), ownedBy(scope)))
    .returning({ id: aiChatFolders.id });
  if (removed.length === 0) throw new NotFoundError("Folder not found");
}
