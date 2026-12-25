import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { env } from "@/lib/env";
import { UpstreamError, ValidationError } from "@/lib/errors";
import { mapStatus, pinnedLookup } from "./client";
import { MAX_RESPONSE_BYTES } from "./constants";
import { type Resolve, type ValidatedUrl, validateAiBaseUrl } from "./url-policy";

const DEFAULT_IDLE_TIMEOUT_MS = 120_000;
const ERROR_BODY_LIMIT_BYTES = 64 * 1024;
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "content-encoding",
]);

export type StreamFetchOptions = {
  allowPrivateNetwork?: boolean;
  resolve?: Resolve;
  idleTimeoutMs?: number;
  maxResponseBytes?: number;
};

const defaultResolve: Resolve = async (hostname) => lookup(hostname, { all: true });

function createAbortError(signal?: AbortSignal | null): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(typeof signal?.reason === "string" ? signal.reason : "The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function toHeaders(source?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!source) return headers;
  if (source instanceof Headers)
    source.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
  else if (Array.isArray(source)) for (const [key, value] of source) headers[key.toLowerCase()] = value;
  else for (const [key, value] of Object.entries(source)) headers[key.toLowerCase()] = String(value);
  return headers;
}

async function readBody(input: RequestInfo | URL, init?: RequestInit): Promise<Buffer | undefined> {
  const bodyInit = init?.body;
  if (bodyInit === null) return undefined;
  if (bodyInit === undefined) {
    return input instanceof Request && input.body !== null ? Buffer.from(await input.clone().arrayBuffer()) : undefined;
  }
  if (typeof bodyInit === "string") return Buffer.from(bodyInit, "utf8");
  if (ArrayBuffer.isView(bodyInit)) return Buffer.from(bodyInit.buffer, bodyInit.byteOffset, bodyInit.byteLength);
  if (bodyInit instanceof ArrayBuffer) return Buffer.from(bodyInit);
  return Buffer.from(await new Response(bodyInit).arrayBuffer());
}

function copyResponseHeaders(incoming: http.IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(incoming)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP.has(lower) || value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(lower, item);
    else headers.set(lower, value);
  }
  return headers;
}

function extractTextContent(raw: unknown): string {
  if (raw === undefined || raw === null) return "";
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => (typeof part === "object" && part && "text" in part && typeof part.text === "string" ? part.text : ""))
      .join("");
  }
  throw new UpstreamError({ key: "ai.badResponse" });
}

function parseJsonCompletion(bodyText: string): { content: string; finishReason: string } {
  let data: unknown;
  try {
    data = JSON.parse(bodyText);
  } catch {
    throw new UpstreamError({ key: "ai.badResponse" });
  }
  const choices = typeof data === "object" && data !== null ? (data as { choices?: unknown }).choices : undefined;
  const first = Array.isArray(choices) && choices.length > 0 ? choices[0] : undefined;
  const message = typeof first === "object" && first !== null ? (first as { message?: unknown }).message : undefined;
  if (typeof message !== "object" || message === null) throw new UpstreamError({ key: "ai.badResponse" });
  const rawFinish = (first as { finish_reason?: unknown }).finish_reason;
  const finishReason = typeof rawFinish === "string" && rawFinish.length > 0 ? rawFinish : "stop";
  return { content: extractTextContent((message as { content?: unknown }).content), finishReason };
}

function buildSseResponse(status: number, content: string, finishReason: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const chunk = (delta: Record<string, string>, finish_reason: string | null) =>
        encoder.encode(`data: ${JSON.stringify({ object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
      controller.enqueue(chunk({ role: "assistant", content }, null));
      controller.enqueue(chunk({}, finishReason));
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform" },
  });
}

function bindTermination(res: http.IncomingMessage, onComplete: () => void, onDrop: () => void) {
  res.on("end", onComplete);
  res.on("error", onDrop);
  res.on("close", () => (res.complete ? onComplete() : onDrop()));
}

/**
 * Custom fetch factory for the AI SDK provider: enforces URL policy and DNS
 * pinning, rejects redirects, bounds response bytes, applies an idle timeout
 * before and during the reply, honours aborts and reader cancellation, and
 * turns plain JSON replies into valid SSE streams preserving finish_reason.
 */
export function createStreamFetch(options: StreamFetchOptions = {}) {
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const maxResponseBytes = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;
  const errorBodyLimit = Math.min(maxResponseBytes, ERROR_BODY_LIMIT_BYTES);

  return async function streamFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (signal?.aborted) throw createAbortError(signal);

    const fullUrl = input instanceof Request ? input.url : String(input);
    let endpoint: URL;
    try {
      endpoint = new URL(fullUrl);
    } catch {
      throw new ValidationError({ key: "ai.url.invalid" });
    }
    const base = fullUrl.replace(/\/chat\/completions\/?$/, "");
    const target: ValidatedUrl = await validateAiBaseUrl(base, {
      allowPrivateNetwork: options.allowPrivateNetwork ?? env.AI_ALLOW_PRIVATE_NETWORK,
      resolve: options.resolve ?? defaultResolve,
    });
    if (signal?.aborted) throw createAbortError(signal);

    const method = init?.method ?? (input instanceof Request ? input.method : "POST");
    const body = await readBody(input, init);
    if (signal?.aborted) throw createAbortError(signal);

    const headers = toHeaders(input instanceof Request ? input.headers : undefined);
    Object.assign(headers, toHeaders(init?.headers));
    delete headers.host;
    if (body !== undefined) {
      if (!headers["content-length"]) headers["content-length"] = String(body.byteLength);
      if (!headers["content-type"]) headers["content-type"] = "application/json";
    }

    const transport = endpoint.protocol === "https:" ? https : http;
    return new Promise<Response>((resolve, reject) => {
      let settled = false;
      let streamFinished = false;
      let idleTimer: NodeJS.Timeout | null = null;
      let activeResponse: http.IncomingMessage | null = null;

      const clearIdle = () => {
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
      };
      let onTimeout = () => {
        fail(new UpstreamError({ key: "ai.timeout" }));
        activeResponse?.destroy();
        request.destroy();
      };
      let onAbort = () => {
        fail(createAbortError(signal));
        activeResponse?.destroy();
        request.destroy();
      };
      const resetIdle = () => {
        clearIdle();
        idleTimer = setTimeout(() => {
          idleTimer = null;
          onTimeout();
        }, idleTimeoutMs);
      };
      const abortHandler = () => onAbort();
      signal?.addEventListener("abort", abortHandler, { once: true });
      const dispose = () => {
        clearIdle();
        signal?.removeEventListener("abort", abortHandler);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        dispose();
        reject(error);
      };

      const request = transport.request(
        {
          hostname: target.hostname,
          port: endpoint.port || undefined,
          path: `${endpoint.pathname}${endpoint.search}`,
          method,
          headers,
          lookup: pinnedLookup(target),
        },
        (response) => {
          activeResponse = response;
          resetIdle();
          const status = response.statusCode ?? 0;

          if (status >= 300 && status < 400) {
            response.destroy();
            fail(new UpstreamError({ key: "ai.redirected" }));
            return;
          }

          if (status < 200 || status >= 300) {
            const chunks: Buffer[] = [];
            let size = 0;
            let classified = false;
            const classifyError = () => {
              if (classified || settled) return;
              classified = true;
              dispose();
              try {
                mapStatus(status, Buffer.concat(chunks).toString("utf8"));
              } catch (error) {
                settled = true;
                reject(error);
              }
            };
            response.on("data", (chunk: Buffer) => {
              resetIdle();
              if (classified || settled) return;
              const remaining = errorBodyLimit - size;
              if (remaining <= 0) {
                classifyError();
                response.destroy();
                return;
              }
              chunks.push(chunk.length >= remaining ? chunk.subarray(0, remaining) : chunk);
              size += Math.min(chunk.length, remaining);
              if (size >= errorBodyLimit) {
                classifyError();
                response.destroy();
              }
            });
            bindTermination(response, classifyError, () => {
              if (!classified) fail(new UpstreamError({ key: "ai.unreachable" }));
            });
            return;
          }

          const contentType = response.headers["content-type"] ?? "";
          if (contentType.toLowerCase().includes("text/event-stream")) {
            const headersOut = copyResponseHeaders(response.headers);
            let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
            const failStream = (error: unknown) => {
              if (streamFinished) return;
              streamFinished = true;
              dispose();
              streamController?.error(error);
            };
            const closeStream = () => {
              if (streamFinished) return;
              streamFinished = true;
              dispose();
              streamController?.close();
            };
            onTimeout = () => {
              failStream(new UpstreamError({ key: "ai.timeout" }));
              response.destroy();
              request.destroy();
            };
            onAbort = () => {
              failStream(createAbortError(signal));
              response.destroy();
              request.destroy();
            };
            const stream = new ReadableStream<Uint8Array>({
              start(controller) {
                streamController = controller;
                let total = 0;
                resetIdle();
                response.on("data", (chunk: Buffer) => {
                  if (streamFinished) return;
                  resetIdle();
                  total += chunk.length;
                  if (total > maxResponseBytes) {
                    failStream(new UpstreamError({ key: "ai.badResponse" }));
                    response.destroy();
                    request.destroy();
                    return;
                  }
                  controller.enqueue(new Uint8Array(chunk));
                });
                bindTermination(response, closeStream, () => failStream(new UpstreamError({ key: "ai.unreachable" })));
              },
              cancel() {
                if (streamFinished) return;
                streamFinished = true;
                dispose();
                response.destroy();
                request.destroy();
              },
            });
            if (!settled) {
              settled = true;
              resolve(new Response(stream, { status, headers: headersOut }));
            }
            return;
          }

          // Plain JSON (or non-SSE 2xx): buffer and synthesize an SSE stream.
          const chunks: Buffer[] = [];
          let size = 0;
          const finishJson = () => {
            if (settled) return;
            dispose();
            try {
              const { content, finishReason } = parseJsonCompletion(Buffer.concat(chunks).toString("utf8"));
              settled = true;
              resolve(buildSseResponse(status, content, finishReason));
            } catch (error) {
              settled = true;
              reject(error);
            }
          };
          response.on("data", (chunk: Buffer) => {
            if (settled) return;
            resetIdle();
            size += chunk.length;
            if (size > maxResponseBytes) {
              fail(new UpstreamError({ key: "ai.badResponse" }));
              response.destroy();
              request.destroy();
              return;
            }
            chunks.push(chunk);
          });
          bindTermination(response, finishJson, () => fail(new UpstreamError({ key: "ai.unreachable" })));
        },
      );

      request.on("error", () => fail(new UpstreamError({ key: "ai.unreachable" })));
      resetIdle();
      request.end(body);
    });
  };
}

const defaultStreamFetch = createStreamFetch();

/** Default streaming fetch reading env.AI_ALLOW_PRIVATE_NETWORK at call time. */
export async function streamFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return defaultStreamFetch(input, init);
}

export type StreamFetch = typeof streamFetch;
