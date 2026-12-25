"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import * as history from "@/lib/ai/chat-history";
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
async function chatScope(data: z.infer<typeof chatListSchema>): Promise<history.ChatScope> {
  const ctx = await requireCtx();
  const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
  const project = await getScoped(ctx, workspace.id, data.projectKey);
  return { ctx, workspaceId: workspace.id, projectId: project.id };
}

export async function listChatsAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof history.listChats>>>> {
  return runAction(async () => history.listChats(await chatScope(chatListSchema.parse(input))));
}

export async function getChatAction(input: unknown): Promise<ActionResult<Awaited<ReturnType<typeof history.getChat>>>> {
  return runAction(async () => {
    const data = chatSchema.parse(input);
    return history.getChat(await chatScope(data), data.chatId);
  });
}

export async function deleteChatAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = chatSchema.parse(input);
    await history.deleteChat(await chatScope(data), data.chatId);
    return null;
  });
}
