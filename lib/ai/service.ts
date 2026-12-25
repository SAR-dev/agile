import { checkRateLimit } from "@/lib/auth/rate-limit";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertCan } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getScoped } from "@/lib/projects/service";
import { chatCompletion } from "./client";
import { AI_RATE_LIMITS, DRAFT_MAX_TOKENS } from "./constants";
import { buildProjectContext } from "./project-context";
import { getInternalSettings } from "./settings-service";
import { streamFetch } from "./stream-fetch";
import {
  buildPageSummaryPrompt,
  buildProjectChatPrompt,
  buildTicketDraftPrompt,
  type PageSummaryInput,
  type TicketDraftInput,
} from "./tasks";

function hostOf(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

/**
 * One provider call with the workspace's configuration. Metadata-only logging:
 * never the prompt, the completion or the key.
 */
async function complete(workspaceId: string, prompt: { system: string; user: string }, maxTokens: number): Promise<{ text: string }> {
  const settings = await getInternalSettings(workspaceId);
  if (!settings?.enabled) throw new ValidationError({ key: "ai.notEnabled" });

  const started = Date.now();
  try {
    const result = await chatCompletion({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      maxTokens,
    });
    logger.info(
      {
        workspaceId,
        model: settings.model,
        host: hostOf(settings.baseUrl),
        status: result.status,
        durationMs: Date.now() - started,
        outcome: "ok",
      },
      "AI completion",
    );
    return { text: result.text };
  } catch (error) {
    logger.info(
      { workspaceId, model: settings.model, host: hostOf(settings.baseUrl), durationMs: Date.now() - started, outcome: "error" },
      "AI completion failed",
    );
    throw error;
  }
}

/** Drafts an ticket description. */
export async function draftTicketDescription(workspaceId: string, input: TicketDraftInput): Promise<{ text: string }> {
  const { system, user } = buildTicketDraftPrompt(input);
  return complete(workspaceId, { system, user }, DRAFT_MAX_TOKENS[input.outputLocale]);
}

/** Summarises a wiki page. */
export async function summariseWikiPage(workspaceId: string, input: PageSummaryInput): Promise<{ text: string }> {
  const { system, user } = buildPageSummaryPrompt(input);
  return complete(workspaceId, { system, user }, DRAFT_MAX_TOKENS[input.outputLocale]);
}

/** Streams a project-scoped chat answer. Metadata-only logging. */
export async function chatProject(input: {
  workspaceId: string;
  projectKey: string;
  userId: string;
  messages: { role: "user" | "assistant"; content: string }[];
  locale: "en" | "ja";
  abortSignal?: AbortSignal;
}): Promise<{ result: Awaited<ReturnType<typeof import("ai").streamText>>; omitted: number }> {
  const settings = await getInternalSettings(input.workspaceId);
  if (!settings?.enabled) throw new ValidationError({ key: "ai.notEnabled" });

  const ctx = await loadCtxForUser(input.userId, input.workspaceId);
  const project = await getScoped(ctx, input.workspaceId, input.projectKey);
  assertCan(ctx, "ai:use", { workspaceId: input.workspaceId, projectId: project.id });

  await checkRateLimit(`ai:use:user:${input.userId}`, AI_RATE_LIMITS.useUser.limit, AI_RATE_LIMITS.useUser.windowMs);
  await checkRateLimit(`ai:use:workspace:${input.workspaceId}`, AI_RATE_LIMITS.useWorkspace.limit, AI_RATE_LIMITS.useWorkspace.windowMs);

  const lastUser = [...input.messages].reverse().find((message) => message.role === "user")?.content ?? "";
  const { context, omitted } = await buildProjectContext({
    ctx,
    workspaceId: input.workspaceId,
    projectKey: input.projectKey,
    question: lastUser,
    locale: input.locale,
  });

  const system = `${buildProjectChatPrompt({ locale: input.locale })}\n\nProject data:\n${context}`;

  const { streamText } = await import("ai");
  const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");
  const provider = createOpenAICompatible({
    name: "agile",
    baseURL: settings.baseUrl,
    apiKey: settings.apiKey ?? undefined,
    fetch: streamFetch,
  });
  const result = streamText({
    model: provider(settings.model),
    system,
    messages: input.messages.map((message) => ({ role: message.role, content: message.content })),
    maxRetries: 0,
    maxOutputTokens: DRAFT_MAX_TOKENS[input.locale],
    abortSignal: input.abortSignal,
    onError: (error) => {
      logger.error({ workspaceId: input.workspaceId, err: String((error as { error?: unknown })?.error ?? error) }, "AI stream error");
    },
  });
  return { result, omitted };
}
