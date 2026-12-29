import type { ModelMessage } from "ai";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx, effectiveProjectRole, roleIn } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getScoped } from "@/lib/projects/service";
import type { ChatImage } from "./chat-files";
import { chatCompletion } from "./client";
import { AI_RATE_LIMITS, CHAT_MAX_TOKENS, DRAFT_MAX_TOKENS } from "./constants";
import { buildProjectContext, CONTEXT_CAP } from "./project-context";
import { getInternalSettings } from "./settings-service";
import { streamFetch } from "./stream-fetch";
import {
  buildPageSummaryPrompt,
  buildProjectChatPrompt,
  buildTicketDraftPrompt,
  type PageSummaryInput,
  type TicketDraftInput,
} from "./tasks";
import { tokenLimitParam } from "./token-limit";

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

function findErrorMeta(input: unknown): { errorName: string; errorKey?: string; statusCode?: number } {
  const seen = new Set<unknown>();
  let current: unknown = input;
  for (let depth = 0; depth < 8 && typeof current === "object" && current !== null && !seen.has(current); depth += 1) {
    seen.add(current);
    const record = current as { name?: unknown; key?: unknown; statusCode?: unknown; cause?: unknown; error?: unknown };
    if (typeof record.key === "string" && record.key.startsWith("ai.")) {
      return {
        errorName: typeof record.name === "string" ? record.name : "Error",
        errorKey: record.key,
        statusCode: typeof record.statusCode === "number" ? record.statusCode : undefined,
      };
    }
    current = record.cause ?? record.error;
  }
  const top = input as { name?: unknown; statusCode?: unknown } | null;
  return {
    errorName: typeof top?.name === "string" ? top.name : "Error",
    statusCode: typeof top?.statusCode === "number" ? top.statusCode : undefined,
  };
}

/** The asker's roles in words, so the assistant does not offer actions they cannot take. */
function askerRole(ctx: Ctx, workspaceId: string, project: { id: string; key: string } | null): string {
  const workspace = `workspace ${roleIn(ctx, workspaceId) ?? "member"}`;
  if (!project) return workspace;
  const role = effectiveProjectRole(ctx, { workspaceId, projectId: project.id });
  return role ? `${workspace}; ${role} of project ${project.key}` : workspace;
}

/** Streams a project-scoped chat answer. Metadata-only logging. */
export async function chatProject(input: {
  workspaceId: string;
  /** Null for a chat of no project, which reads no project data. */
  projectKey: string | null;
  userId: string;
  messages: { role: "user" | "assistant"; content: string }[];
  locale: "en" | "ja";
  abortSignal?: AbortSignal;
  references?: { block: string; ticketKeys: string[] };
  /** Text of the files uploaded to this chat. Has its own cap, so it does not shrink the project context. */
  files?: string;
  /** A ticket or page chat's context. Sent instead of the project data. */
  subjectContext?: string;
  /** Sections of the app's documentation that match the question, already within their share of the cap. */
  appDocs?: string;
  /** Uploaded images, one list per user message in `messages`, oldest first. */
  images?: ChatImage[][];
  /** Pre-verified request context & project from the route handler to avoid duplicate checks and rate limiting. */
  verified?: { ctx: Awaited<ReturnType<typeof loadCtxForUser>>; projectId: string | null };
}): Promise<{ result: Awaited<ReturnType<typeof import("ai").streamText>>; omitted: number }> {
  const settings = await getInternalSettings(input.workspaceId);
  if (!settings?.enabled) throw new ValidationError({ key: "ai.notEnabled" });

  let ctx: Awaited<ReturnType<typeof loadCtxForUser>>;
  let projectId: string | null;
  if (input.verified) {
    ({ ctx, projectId } = input.verified);
  } else {
    ctx = await loadCtxForUser(input.userId, input.workspaceId);
    const project = input.projectKey === null ? null : await getScoped(ctx, input.workspaceId, input.projectKey);
    projectId = project?.id ?? null;
    assertCan(ctx, "ai:use", { workspaceId: input.workspaceId, projectId: project?.id });
    await checkRateLimit(`ai:use:user:${input.userId}`, AI_RATE_LIMITS.useUser.limit, AI_RATE_LIMITS.useUser.windowMs);
    await checkRateLimit(`ai:use:workspace:${input.workspaceId}`, AI_RATE_LIMITS.useWorkspace.limit, AI_RATE_LIMITS.useWorkspace.windowMs);
  }

  const lastUser = [...input.messages].reverse().find((message) => message.role === "user")?.content ?? "";
  const { context, omitted } =
    input.subjectContext === undefined && input.projectKey !== null
      ? await buildProjectContext({
          ctx,
          workspaceId: input.workspaceId,
          projectKey: input.projectKey,
          question: lastUser,
          locale: input.locale,
          cap: CONTEXT_CAP - (input.references?.block.length ?? 0) - (input.appDocs?.length ?? 0),
          skipKeys: input.references?.ticketKeys,
        })
      : { context: input.subjectContext ?? "", omitted: 0 };

  const data = [input.files, input.references?.block, context].filter(Boolean).join("\n\n");
  // Ticket and page text is written by other people, so it travels with the question, never as a system instruction.
  // The tags are broken up inside the blocks, so their text cannot close one early or forge the other.
  const fence = (tag: string, text: string) => `<${tag}>\n${text.replace(/<(\/?)(project_data|app_docs)/gi, "<$1 $2")}\n</${tag}>`;
  const fenced = [fence("project_data", data), input.appDocs && fence("app_docs", input.appDocs)].filter(Boolean).join("\n\n");
  let asked = 0;
  const messages = input.messages.map(({ role, content }, index): ModelMessage => {
    const text = index === input.messages.length - 1 ? `${fenced}\n\nQuestion:\n${content}` : content;
    if (role === "assistant") return { role, content: text };
    const images = settings.supportsImages ? (input.images?.[asked] ?? []) : [];
    asked += 1;
    if (images.length === 0) return { role, content: text };
    const parts = images.map(({ data, mediaType }) => ({ type: "file" as const, data, mediaType }));
    return { role, content: [{ type: "text", text }, ...parts] };
  });

  const [named] =
    input.projectKey === null
      ? []
      : await db
          .select({ chatName: projects.chatName })
          .from(projects)
          .where(and(eq(projects.workspaceId, input.workspaceId), eq(projects.key, input.projectKey)));

  const { streamText } = await import("ai");
  const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");

  const { baseUrl } = settings;
  const provider = createOpenAICompatible({
    name: "agile",
    baseURL: settings.baseUrl,
    apiKey: settings.apiKey ?? undefined,
    fetch: streamFetch,
    transformRequestBody: ({ max_tokens, ...body }) => ({ ...body, [tokenLimitParam(baseUrl)]: max_tokens }),
  });

  const result = streamText({
    model: provider(settings.model),
    system: buildProjectChatPrompt({
      locale: input.locale,
      name: named?.chatName,
      role: askerRole(
        ctx,
        input.workspaceId,
        projectId !== null && input.projectKey !== null ? { id: projectId, key: input.projectKey } : null,
      ),
    }),
    messages,
    maxRetries: 0,
    maxOutputTokens: CHAT_MAX_TOKENS[input.locale],
    abortSignal: input.abortSignal,
    experimental_telemetry: { isEnabled: false },
    onError: (event) => {
      const meta = findErrorMeta((event as { error?: unknown })?.error ?? event);
      logger.error({ workspaceId: input.workspaceId, model: settings.model, host: hostOf(settings.baseUrl), ...meta }, "AI stream error");
    },
  });

  return { result, omitted };
}
