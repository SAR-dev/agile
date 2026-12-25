import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { and, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { AI_RATE_LIMITS } from "@/lib/ai/constants";
import { chatProject } from "@/lib/ai/service";
import { authError, jsonFail, originGuard, parseBody, rateLimitGuard } from "@/lib/auth/http";
import { NotFoundError } from "@/lib/errors";
import { assertCan } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { getScoped as getProjectScoped } from "@/lib/projects/service";

export const maxDuration = 120;

const AI_ERROR_KEYS = new Set([
  "ai.notEnabled",
  "ai.rejectedCredentials",
  "ai.notFound",
  "ai.tooLong",
  "ai.badRequest",
  "ai.rateLimited",
  "ai.unavailable",
  "ai.unreachable",
  "ai.timeout",
  "ai.redirected",
  "ai.badResponse",
  "ai.notConfigured",
  "ai.url.invalid",
  "ai.url.scheme",
  "ai.url.userinfo",
  "ai.url.query",
  "ai.url.fragment",
  "ai.url.host",
  "ai.url.endpoint",
  "ai.url.blocked",
  "ai.url.privateNetwork",
  "ai.url.cleartextPublic",
  "ai.url.unresolved",
]);

/** Restricted or missing resources stay indistinguishable from a 404. */
function accessError(error: unknown) {
  if (error instanceof NotFoundError) return jsonFail("not_found", "Not found", 404);
  return authError(error);
}

function findAiErrorKey(error: unknown): string {
  const seen = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < 8 && typeof current === "object" && current !== null && !seen.has(current); depth += 1) {
    seen.add(current);
    const candidate = current as { key?: unknown; cause?: unknown; error?: unknown };
    if (typeof candidate.key === "string" && AI_ERROR_KEYS.has(candidate.key)) {
      return candidate.key;
    }
    current = candidate.cause ?? candidate.error;
  }
  return "ai.unavailable";
}

const messageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(20_000),
  })
  .refine((value) => value.content.trim().length > 0, {
    message: "Message cannot be empty",
    path: ["content"],
  })
  .refine((value) => (value.role === "user" ? value.content.length <= 4_000 : true), {
    message: "Message too long",
    path: ["content"],
  });

const schema = z.object({
  projectId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  locale: z.enum(["en", "ja"]).default("en"),
  messages: z.array(messageSchema).min(1).max(10),
});

export async function POST(request: Request) {
  // 1. Origin guard & sign-in check.
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);

  // 2. Strict payload validation (never accepts `system` messages).
  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "Invalid request");

  // 3. Workspace-level AI permission check before querying project rows.
  try {
    assertCan(ctx, "ai:use", { workspaceId: body.data.workspaceId });
  } catch (error) {
    return accessError(error);
  }

  // 4. Load the project through getScoped so restricted projects stay hidden.
  const [project] = await db
    .select({ id: projects.id, key: projects.key })
    .from(projects)
    .where(and(eq(projects.id, body.data.projectId), eq(projects.workspaceId, body.data.workspaceId)))
    .limit(1);
  if (!project) return jsonFail("not_found", "Project not found", 404);

  let scoped: Awaited<ReturnType<typeof getProjectScoped>>;
  try {
    scoped = await getProjectScoped(ctx, body.data.workspaceId, project.key);
    assertCan(ctx, "ai:use", { workspaceId: body.data.workspaceId, projectId: scoped.id });
  } catch (error) {
    return accessError(error);
  }

  // 5. Apply user and workspace rate limits once using shared constants.
  const userLimited = await rateLimitGuard(`ai:use:user:${ctx.userId}`, AI_RATE_LIMITS.useUser.limit, AI_RATE_LIMITS.useUser.windowMs);
  if (userLimited) return userLimited;
  const workspaceLimited = await rateLimitGuard(
    `ai:use:workspace:${body.data.workspaceId}`,
    AI_RATE_LIMITS.useWorkspace.limit,
    AI_RATE_LIMITS.useWorkspace.windowMs,
  );
  if (workspaceLimited) return workspaceLimited;

  // 6. Build context and stream the reply.
  let chat: Awaited<ReturnType<typeof chatProject>>;
  try {
    chat = await chatProject({
      workspaceId: body.data.workspaceId,
      projectKey: scoped.key,
      userId: ctx.userId,
      messages: body.data.messages,
      locale: body.data.locale,
      abortSignal: request.signal,
      verified: { ctx, projectId: scoped.id },
    });
  } catch (error) {
    return accessError(error);
  }

  const t = await getTranslations("errors");
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const uiStream = chat.result.toUIMessageStream({
        messageMetadata: ({ part }) => {
          if (part.type === "start") return { omitted: chat.omitted };
          if (part.type === "finish") return { omitted: chat.omitted, finishReason: part.finishReason };
          return undefined;
        },
      });
      const reader = uiStream.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        writer.write(value);
      }
    },
    onError: (error) => {
      const key = findAiErrorKey(error);
      return t(key as Parameters<typeof t>[0]);
    },
  });

  // Wrap the body to send an SSE ping comment every 15 s so proxies do not
  // close the connection while the model thinks.
  const response = createUIMessageStreamResponse({
    stream,
    headers: {
      "x-accel-buffering": "no",
      "cache-control": "no-cache, no-transform",
    },
  });
  const original = response.body;
  if (!original) return response;

  const reader = original.getReader();
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval> | null = null;
  const wrapped = new ReadableStream<Uint8Array>({
    start(controller) {
      interval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          if (interval) {
            clearInterval(interval);
            interval = null;
          }
        }
      }, 15_000);
      const pump = async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) controller.enqueue(value);
          }
          controller.close();
        } catch (error) {
          controller.error(error);
        } finally {
          if (interval) {
            clearInterval(interval);
            interval = null;
          }
        }
      };
      void pump();
    },
    cancel() {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
      void reader.cancel();
    },
  });
  return new Response(wrapped, { status: response.status, headers: response.headers });
}
