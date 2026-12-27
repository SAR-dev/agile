"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { LARGEST_CHAT_FILE_BYTES } from "@/lib/ai/chat-file-limits";
import * as chatFiles from "@/lib/ai/chat-files";
import * as folders from "@/lib/ai/chat-folders";
import * as history from "@/lib/ai/chat-history";
import * as references from "@/lib/ai/chat-references";
import { chatProjects } from "@/lib/ai/chat-workspace";
import { AI_RATE_LIMITS } from "@/lib/ai/constants";
import { referenceFileLookup } from "@/lib/ai/reference-files";
import type { ChatReference, ChatSubject, ReferenceFile, TicketContextView } from "@/lib/ai/reference-types";
import { buildSubjectContext } from "@/lib/ai/subject-context";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { findUserById } from "@/lib/auth/user";
import { assertCan } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { REACTION_EMOJI_PALETTE } from "@/lib/projects/reaction-emojis";
import { getScoped } from "@/lib/projects/service";
import { listTickets } from "@/lib/tickets/read-model";
import type { TicketFilters } from "@/lib/tickets/types";
import { formatTicketKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { requireCtx, runAction } from "./_result";

const sampleTicketSchema = z.object({ ws: z.string().min(1).max(64), projectKey: z.string().min(1).max(12) });

/** Open work in the active sprint first, then any open ticket. */
const PREFERENCE: TicketFilters[] = [{ sprintState: "active", openOnly: true }, { openOnly: true }];

/** The ticket key for the chat panel's "Summarize ..." suggested prompt, or null when nothing is open. */
export async function chatSampleTicketAction(input: unknown): Promise<ActionResult<string | null>> {
  return runAction(async () => {
    const data = sampleTicketSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const project = await getScoped(ctx, workspace.id, data.projectKey);
    for (const filters of PREFERENCE) {
      const [ticket] = await listTickets(ctx, workspace.id, project.key, { ...filters, limit: 1 });
      if (ticket) return formatTicketKey(ticket.projectKey, ticket.number);
    }
    return null;
  });
}

/** A null project key means the chats of no project. */
const chatListSchema = sampleTicketSchema.extend({ projectKey: sampleTicketSchema.shape.projectKey.nullable() });
const chatSchema = chatListSchema.extend({ chatId: z.string().uuid() });

/** `getScoped` hides restricted and foreign projects before any chat is read. */
async function chatScope(
  data: z.infer<typeof chatListSchema>,
  kind: "chatData" | "chatSearch" = "chatData",
): Promise<references.ReferenceScope> {
  const ctx = await requireCtx();
  const { limit, windowMs } = AI_RATE_LIMITS[kind];
  await checkRateLimit(`ai:${kind}:user:${ctx.userId}`, limit, windowMs);
  const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
  const project = data.projectKey === null ? null : await getScoped(ctx, workspace.id, data.projectKey);
  if (!project) assertCan(ctx, "ai:use", { workspaceId: workspace.id });
  return { ctx, workspaceId: workspace.id, projectId: project?.id ?? null, projectKey: project?.key ?? null };
}

export async function listChatsAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof history.listChats>>>> {
  return runAction(async () => history.listChats(await chatScope(chatListSchema.parse(input))));
}

const workspaceSchema = z.object({ ws: sampleTicketSchema.shape.ws });

async function workspaceScope(input: unknown) {
  const { ws } = workspaceSchema.parse(input);
  const ctx = await requireCtx();
  const { limit, windowMs } = AI_RATE_LIMITS.chatData;
  await checkRateLimit(`ai:chatData:user:${ctx.userId}`, limit, windowMs);
  const workspace = await workspaceService.getBySlugScoped(ctx, ws);
  assertCan(ctx, "ai:use", { workspaceId: workspace.id });
  return { ctx, workspaceId: workspace.id };
}

/** What the full screen chat needs before it can show a conversation. */
export type ChatWorkspace = {
  workspaceId: string;
  projects: Awaited<ReturnType<typeof chatProjects>>;
  pdfUploads: boolean;
  imageUploads: boolean;
  user?: { id: string; name: string; avatarUrl: string | null };
};

export async function chatWorkspaceAction(input: unknown): Promise<ActionResult<ChatWorkspace>> {
  return runAction(async () => {
    const { ctx, workspaceId } = await workspaceScope(input);
    const settings = await history.assertEnabled({ ctx, workspaceId, projectId: null });
    const [projects, user] = await Promise.all([chatProjects(ctx, workspaceId), findUserById(ctx.userId)]);
    return {
      workspaceId,
      projects,
      pdfUploads: Boolean(settings.allowPdfUploads),
      imageUploads: Boolean(settings.supportsImages),
      user: user ? { id: ctx.userId, name: user.name, avatarUrl: avatarSrc(ctx.userId, user.avatarKey) ?? null } : undefined,
    };
  });
}

export async function listWorkspaceChatsAction(
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof history.listWorkspaceChats>>>> {
  return runAction(async () => {
    const { ctx, workspaceId } = await workspaceScope(input);
    return history.listWorkspaceChats(ctx, workspaceId);
  });
}

type SavedChat = Awaited<ReturnType<typeof history.getChat>>;
export type LoadedChat = Omit<SavedChat, "messages" | "subjectKind" | "subjectId"> & {
  subject: ChatSubject | null;
  messages: (Omit<SavedChat["messages"][number], "references"> & { references: ChatReference[]; referenceFiles: ReferenceFile[] })[];
  references: ChatReference[];
};

/** Reference names are resolved here, so lost access also hides them in old answers. */
export async function getChatAction(input: unknown): Promise<ActionResult<LoadedChat>> {
  return runAction(async () => {
    const data = chatSchema.parse(input);
    const scope = await chatScope(data);
    const { subjectKind, subjectId, ...chat } = await history.getChat(scope, data.chatId);
    const [about] = subjectKind && subjectId ? await references.lookupReferences(scope, [{ kind: subjectKind, id: subjectId }]) : [];
    const attached = await references.storedReferences(chat.id);
    const all = [...attached, ...chat.messages.flatMap((message) => message.references ?? [])];
    const unique = [...new Map(all.map((ref) => [`${ref.kind}:${ref.id}`, ref])).values()];
    const found = new Map(
      (await references.lookupReferences(scope, unique)).map((ref) => [`${ref.kind}:${ref.id}`, references.publicReference(ref)]),
    );
    const named = (refs: { kind: string; id: string }[]) => refs.flatMap((ref) => found.get(`${ref.kind}:${ref.id}`) ?? []);
    // Only for references the reader can still see, so lost access hides their files too.
    const filesFor = await referenceFileLookup([...found.values()]);
    return {
      ...chat,
      subject: about ? { kind: about.kind, id: about.id, label: about.label } : null,
      messages: chat.messages.map((message) => {
        const visible = named(message.references ?? []);
        return { ...message, references: visible, referenceFiles: filesFor(visible) };
      }),
      references: named(attached),
    };
  });
}

const subjectSchema = chatListSchema.extend({ subject: z.object({ kind: z.enum(["ticket", "page"]), id: z.string().uuid() }) });

/** The chat to continue when the chat is opened on a ticket or page. */
export async function latestSubjectChatAction(input: unknown): Promise<ActionResult<string | null>> {
  return runAction(async () => {
    const data = subjectSchema.parse(input);
    return history.latestChatAbout(await chatScope(data), data.subject);
  });
}

/** What the AI would read about a ticket or page, without the text itself. */
export async function subjectContextAction(input: unknown): Promise<ActionResult<TicketContextView>> {
  return runAction(async () => {
    const data = subjectSchema.parse(input);
    const scope = await chatScope(data);
    await history.assertEnabled(scope);
    const { items, cut, commentsCut } = await buildSubjectContext(scope, data.subject);
    return { items, cut, commentsCut };
  });
}

export async function removeChatSubjectAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = chatSchema.parse(input);
    await history.removeSubject(await chatScope(data), data.chatId);
    return null;
  });
}

const searchSchema = chatListSchema.extend({ query: z.string().max(100) });

export async function searchReferencesAction(input: unknown): Promise<ActionResult<ChatReference[]>> {
  return runAction(async () => {
    const data = searchSchema.parse(input);
    return references.searchReferences(await chatScope(data, "chatSearch"), data.query);
  });
}

const detachSchema = chatSchema.extend({ reference: z.object({ kind: z.enum(["ticket", "page"]), id: z.string().uuid() }) });

export async function removeChatReferenceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = detachSchema.parse(input);
    await history.detachReference(await chatScope(data), data.chatId, data.reference);
    return null;
  });
}

export async function deleteChatAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = chatSchema.parse(input);
    await history.deleteChat(await chatScope(data), data.chatId);
    return null;
  });
}

const renameSchema = chatSchema.extend({ title: z.string().max(500) });

export async function renameChatAction(input: unknown): Promise<ActionResult<string>> {
  return runAction(async () => {
    const data = renameSchema.parse(input);
    return history.renameChat(await chatScope(data), data.chatId, data.title);
  });
}

const pinSchema = chatSchema.extend({ pinned: z.boolean() });

export async function pinChatAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = pinSchema.parse(input);
    await history.setPinned(await chatScope(data), data.chatId, data.pinned);
    return null;
  });
}

const emojiSchema = z.enum(REACTION_EMOJI_PALETTE).nullable();
const folderInputSchema = chatListSchema.extend({ name: z.string().max(200), emoji: emojiSchema });
const folderSchema = chatListSchema.extend({ folderId: z.string().uuid() });

export async function listFoldersAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof folders.listFolders>>>> {
  return runAction(async () => folders.listFolders(await chatScope(chatListSchema.parse(input))));
}

export async function createFolderAction(input: unknown): Promise<ActionResult<string>> {
  return runAction(async () => {
    const data = folderInputSchema.parse(input);
    return folders.createFolder(await chatScope(data), data);
  });
}

export async function updateFolderAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = folderInputSchema.extend(folderSchema.shape).parse(input);
    await folders.updateFolder(await chatScope(data), data.folderId, data);
    return null;
  });
}

export async function deleteFolderAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = folderSchema.parse(input);
    await folders.deleteFolder(await chatScope(data), data.folderId);
    return null;
  });
}

const moveSchema = chatSchema.extend({ folderId: z.string().uuid().nullable() });

export async function moveChatAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = moveSchema.parse(input);
    await history.moveChat(await chatScope(data), data.chatId, data.folderId);
    return null;
  });
}

const chatEmojiSchema = chatSchema.extend({ emoji: emojiSchema });

export async function setChatEmojiAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = chatEmojiSchema.parse(input);
    await history.setChatEmoji(await chatScope(data), data.chatId, data.emoji);
    return null;
  });
}

const requestFileSchema = chatListSchema.extend({
  filename: z.string().min(1).max(200),
  sizeBytes: z.number().int().positive().max(LARGEST_CHAT_FILE_BYTES),
});
const fileSchema = chatListSchema.extend({ fileId: z.string().uuid() });

export async function requestChatFileAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof chatFiles.requestChatFile>>>> {
  return runAction(async () => {
    const data = requestFileSchema.parse(input);
    return chatFiles.requestChatFile(await chatScope(data), data);
  });
}

export async function confirmChatFileAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof chatFiles.confirmChatFile>>>> {
  return runAction(async () => {
    const data = fileSchema.parse(input);
    return chatFiles.confirmChatFile(await chatScope(data), data.fileId);
  });
}

export async function removeChatFileAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = fileSchema.parse(input);
    await chatFiles.removeChatFile(await chatScope(data), data.fileId);
    return null;
  });
}
