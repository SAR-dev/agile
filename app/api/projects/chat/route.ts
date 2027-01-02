import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { and, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { selectAppDocs } from "@/lib/ai/app-docs";
import { MAX_FILES_PER_QUESTION } from "@/lib/ai/chat-file-limits";
import { loadChatImages, loadFileContext } from "@/lib/ai/chat-files";
import { type ChatFinishReason, saveQuestion, saveReply } from "@/lib/ai/chat-history";
import { MAX_QUESTION_CHARS } from "@/lib/ai/chat-limits";
import {
  detectReferences,
  loadReferenceContext,
  lookupReferences,
  publicReference,
  replaceReferences,
  storedReferences,
} from "@/lib/ai/chat-references";
import { AI_RATE_LIMITS } from "@/lib/ai/constants";
import { CONTEXT_CAP } from "@/lib/ai/project-context";
import { referenceFiles } from "@/lib/ai/reference-files";
import { type ChatReference, MAX_REFERENCES, type ReferenceFile, type ReferenceId } from "@/lib/ai/reference-types";
import { chatProject } from "@/lib/ai/service";
import { buildSubjectContext } from "@/lib/ai/subject-context";
import { authError, jsonFail, originGuard, parseBody, rateLimitGuard } from "@/lib/auth/http";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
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

/** The SDK's own errors carry no key: an error event inside the stream, or a reply it cannot parse. */
function classifySdkError(error: unknown): string | undefined {
  const { name, statusCode } = error as { name?: unknown; statusCode?: unknown };
  if (statusCode === 429) return "ai.rateLimited";
  if (statusCode === 401 || statusCode === 403) return "ai.rejectedCredentials";
  if (name === "AI_JSONParseError" || name === "AI_TypeValidationError") return "ai.badResponse";
  return undefined;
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
  return (typeof error === "object" && error !== null ? classifySdkError(error) : undefined) ?? "ai.unavailable";
}

// Only the new question is accepted: earlier turns come from the database, so they cannot be forged.
const schema = z.object({
  // Null for a chat of no project.
  projectId: z.string().uuid().nullable(),
  workspaceId: z.string().uuid(),
  locale: z.enum(["en", "ja"]).default("en"),
  chatId: z.string().uuid(),
  // The chips on screen. Left out, the chat keeps what it had.
  references: z
    .array(z.object({ kind: z.enum(["ticket", "page"]), id: z.string().uuid() }))
    .max(MAX_REFERENCES)
    .optional(),
  // The ticket or page a new chat is about. A saved chat keeps its own.
  subject: z.object({ kind: z.enum(["ticket", "page"]), id: z.string().uuid() }).optional(),
  // Files uploaded for this question.
  fileIds: z.array(z.string().uuid()).max(MAX_FILES_PER_QUESTION).optional(),
  message: z.object({
    id: z.string().min(1).max(64),
    content: z
      .string()
      .max(MAX_QUESTION_CHARS, "Message too long")
      .refine((value) => value.trim().length > 0, "Message cannot be empty")
      // PostgreSQL cannot store it.
      .refine((value) => !value.includes("\u0000"), "Invalid character"),
  }),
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
  let scoped: Awaited<ReturnType<typeof getProjectScoped>> | null = null;
  if (body.data.projectId) {
    const [project] = await db
      .select({ key: projects.key })
      .from(projects)
      .where(and(eq(projects.id, body.data.projectId), eq(projects.workspaceId, body.data.workspaceId)))
      .limit(1);
    if (!project) return jsonFail("not_found", "Project not found", 404);
    try {
      scoped = await getProjectScoped(ctx, body.data.workspaceId, project.key);
      assertCan(ctx, "ai:use", { workspaceId: body.data.workspaceId, projectId: scoped.id });
    } catch (error) {
      return accessError(error);
    }
  }
  const projectId = scoped?.id ?? null;
  const projectKey = scoped?.key ?? null;

  // 5. Apply user and workspace rate limits once using shared constants.
  const userLimited = await rateLimitGuard(`ai:use:user:${ctx.userId}`, AI_RATE_LIMITS.useUser.limit, AI_RATE_LIMITS.useUser.windowMs);
  if (userLimited) return userLimited;
  const workspaceLimited = await rateLimitGuard(
    `ai:use:workspace:${body.data.workspaceId}`,
    AI_RATE_LIMITS.useWorkspace.limit,
    AI_RATE_LIMITS.useWorkspace.windowMs,
  );
  if (workspaceLimited) return workspaceLimited;

  // 6. Save the question, then build context and stream the reply.
  const { chatId } = body.data;
  let chat: Awaited<ReturnType<typeof chatProject>>;
  let replySeq: number;
  let used: ChatReference[] = [];
  let added: ChatReference[] = [];
  let missing: ReferenceId[] = [];
  let shortened: string[] = [];
  let shortenedFiles: string[] = [];
  let files: ReferenceFile[] = [];
  let sentImages = false;
  let contextShortened: string[] = [];
  let contextCommentsCut = false;
  try {
    const saved = await saveQuestion(
      { ctx, workspaceId: body.data.workspaceId, projectId },
      {
        chatId,
        messageId: body.data.message.id,
        content: body.data.message.content,
        fileIds: body.data.fileIds,
        subject: body.data.subject,
      },
    );
    replySeq = saved.replySeq;

    // Access is checked on every question, not only when a reference is picked.
    const scope = { ctx, workspaceId: body.data.workspaceId, projectId, projectKey };
    const chosen = body.data.references ?? (await storedReferences(chatId));
    const keyOf = (ref: ReferenceId) => `${ref.kind}:${ref.id}`;
    const chosenKeys = new Set(chosen.map(keyOf));
    const typed = (await detectReferences(scope, body.data.message.content)).filter(
      // The chat's own ticket or page is already in its context.
      (ref) => !chosenKeys.has(keyOf(ref)) && ref.id !== saved.subject?.id,
    );
    const found = (await lookupReferences(scope, [...chosen, ...typed])).slice(0, MAX_REFERENCES);
    const foundKeys = new Set(found.map(keyOf));
    missing = chosen.filter((ref) => !foundKeys.has(keyOf(ref)));
    used = found.map(publicReference);
    added = used.filter((ref) => !chosenKeys.has(keyOf(ref)));
    await replaceReferences(chatId, used);
    const references = await loadReferenceContext(
      scope,
      found.filter((ref) => ref.id !== saved.subject?.id),
    );
    shortened = references.shortened;
    const uploaded = await loadFileContext(body.data.workspaceId, saved.questionIds);
    shortenedFiles = uploaded.shortened;
    files = await referenceFiles(used);
    const images = await loadChatImages(body.data.workspaceId, saved.questionIds);
    sentImages = images.some((list) => list.length > 0);
    const questions = saved.messages
      .filter((message) => message.role === "user")
      .map((message) => message.content)
      .reverse();
    const appDocs = selectAppDocs({ questions, locale: body.data.locale });
    let subjectContext: string | undefined;
    if (saved.subject) {
      const context = await buildSubjectContext(scope, saved.subject, CONTEXT_CAP - references.block.length - appDocs.length);
      subjectContext = context.block;
      contextShortened = context.cut;
      contextCommentsCut = context.commentsCut;
    }
    chat = await chatProject({
      subjectContext,
      appDocs,
      workspaceId: body.data.workspaceId,
      projectKey,
      userId: ctx.userId,
      messages: saved.messages,
      references: { block: references.block, ticketKeys: used.filter((ref) => ref.kind === "ticket").map((ref) => ref.label) },
      files: uploaded.block,
      images,
      locale: body.data.locale,
      abortSignal: request.signal,
      verified: { ctx, projectId },
    });
  } catch (error) {
    if (error instanceof ValidationError) return jsonFail("validation", error.message);
    return accessError(error);
  }

  const t = await getTranslations("errors");
  const errorText = (error: unknown) => {
    const key = findAiErrorKey(error);
    // A model without image support usually answers 400; say where to turn images off.
    return t((sentImages && key === "ai.badRequest" ? "ai.imagesRejected" : key) as Parameters<typeof t>[0]);
  };
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const uiStream = chat.result.toUIMessageStream({
        // Provider errors arrive as parts of this stream; without this they read "An error occurred."
        onError: errorText,
        messageMetadata: ({ part }) => {
          if (part.type === "start")
            return {
              createdAt: new Date().toISOString(),
              omitted: chat.omitted,
              references: used,
              added,
              missing,
              shortened,
              contextShortened,
              contextCommentsCut,
              shortenedFiles,
              referenceFiles: files,
            };
          if (part.type === "finish") return { omitted: chat.omitted, finishReason: part.finishReason };
          return undefined;
        },
      });
      const reader = uiStream.getReader();
      let text = "";
      let finishReason: ChatFinishReason = "error";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value.type === "text-delta") text += value.delta;
          else if (value.type === "abort") finishReason = "aborted";
          else if (value.type === "finish") {
            finishReason = value.finishReason === "stop" || value.finishReason === "length" ? value.finishReason : "error";
          }
          writer.write(value);
        }
      } finally {
        // Also runs for a stopped or failed reply, keeping what had arrived.
        if (request.signal.aborted && finishReason === "error") finishReason = "aborted";
        await saveReply({
          chatId,
          seq: replySeq,
          content: text,
          finishReason,
          references: used.map(({ kind, id }) => ({ kind, id })),
        }).catch((error) => {
          logger.error({ err: error, chatId }, "Could not save the chat reply");
        });
      }
    },
    onError: errorText,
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
