"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import * as history from "@/lib/ai/chat-history";
import * as references from "@/lib/ai/chat-references";
import { AI_RATE_LIMITS } from "@/lib/ai/constants";
import type { ChatReference } from "@/lib/ai/reference-types";
import { checkRateLimit } from "@/lib/auth/rate-limit";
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

const chatListSchema = sampleTicketSchema;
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
  const project = await getScoped(ctx, workspace.id, data.projectKey);
  return { ctx, workspaceId: workspace.id, projectId: project.id, projectKey: project.key };
}

export async function listChatsAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof history.listChats>>>> {
  return runAction(async () => history.listChats(await chatScope(chatListSchema.parse(input))));
}

type SavedChat = Awaited<ReturnType<typeof history.getChat>>;
export type LoadedChat = Omit<SavedChat, "messages"> & {
  messages: (Omit<SavedChat["messages"][number], "references"> & { references: ChatReference[] })[];
  references: ChatReference[];
};

/** Reference names are resolved here, so lost access also hides them in old answers. */
export async function getChatAction(input: unknown): Promise<ActionResult<LoadedChat>> {
  return runAction(async () => {
    const data = chatSchema.parse(input);
    const scope = await chatScope(data);
    const chat = await history.getChat(scope, data.chatId);
    const attached = await references.storedReferences(chat.id);
    const all = [...attached, ...chat.messages.flatMap((message) => message.references ?? [])];
    const unique = [...new Map(all.map((ref) => [`${ref.kind}:${ref.id}`, ref])).values()];
    const found = new Map(
      (await references.lookupReferences(scope, unique)).map((ref) => [`${ref.kind}:${ref.id}`, references.publicReference(ref)]),
    );
    const named = (refs: { kind: string; id: string }[]) => refs.flatMap((ref) => found.get(`${ref.kind}:${ref.id}`) ?? []);
    return {
      ...chat,
      messages: chat.messages.map((message) => ({ ...message, references: named(message.references ?? []) })),
      references: named(attached),
    };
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
