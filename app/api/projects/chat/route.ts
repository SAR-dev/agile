import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { and, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { chatProject } from "@/lib/ai/service";
import { authError, jsonFail, originGuard, parseBody, rateLimitGuard } from "@/lib/auth/http";
import { logger } from "@/lib/logger";
import { assertCan } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { getScoped as getProjectScoped } from "@/lib/projects/service";

export const maxDuration = 120;

const messageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(20000),
  })
  .refine((value) => (value.role === "user" ? value.content.length <= 4000 : true), {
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
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;

  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);

  const body = await parseBody(request, schema);
  if (!body.ok) return jsonFail("validation", "Invalid request");

  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, body.data.projectId), eq(projects.workspaceId, body.data.workspaceId)))
    .limit(1);
  if (!project) return jsonFail("not_found", "Project not found", 404);

  try {
    const scoped = await getProjectScoped(ctx, body.data.workspaceId, project.key);
    assertCan(ctx, "ai:use", { workspaceId: body.data.workspaceId, projectId: scoped.id });
  } catch (error) {
    return authError(error);
  }

  const limited = await rateLimitGuard(`ai:chat:${ctx.userId}`, 20, 5 * 60 * 1000);
  if (limited) return limited;

  let chat: Awaited<ReturnType<typeof chatProject>>;
  try {
    chat = await chatProject({
      workspaceId: body.data.workspaceId,
      projectKey: project.key,
      userId: ctx.userId,
      messages: body.data.messages,
      locale: body.data.locale,
      abortSignal: request.signal,
    });
  } catch (error) {
    return authError(error);
  }

  const t = await getTranslations("errors");
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: "data-omitted", data: { omitted: chat.omitted } });
      const reader = chat.result.toUIMessageStream().getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        writer.write(value);
      }
    },
    onError: (error) => {
      const cause = (error as { cause?: unknown })?.cause ?? error;
      const key = (cause as { key?: string })?.key ?? "ai.unavailable";
      return (t as any)(key) ?? "Something went wrong";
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
          controller.enqueue(encoder.encode(": ping\\n\\n"));
        } catch {
          // Stream already closed.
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
          if (interval) clearInterval(interval);
        }
      };
      void pump();
    },
    cancel() {
      if (interval) clearInterval(interval);
      void reader.cancel();
    },
  });
  return new Response(wrapped, { status: response.status, headers: response.headers });
}
