import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { env } from "@/lib/env";
import { RateLimitError, UpstreamError, ValidationError } from "@/lib/errors";
import { mapStatus, pinnedLookup } from "./client";
import { MAX_RESPONSE_BYTES } from "./constants";
import { type Resolve, type ValidatedUrl, validateAiBaseUrl } from "./url-policy";

const IDLE_TIMEOUT_MS = 120_000;

type HeadersInit = Record<string, string>;

function defaultResolve(hostname: string) {
  return lookup(hostname, { all: true }).then((addresses) => addresses.map((entry) => ({ address: entry.address, family: entry.family })));
}

function toHeaders(init?: RequestInit): Record<string, string> {
  const headers: Record<string, string> = {};
  if (init?.headers) {
    const h = init.headers as Record<string, string> | Headers;
    if (typeof h.forEach === "function") {
      h.forEach((value, key) => {
        headers[key] = value;
      });
    } else {
      for (const [key, value] of Object.entries(h)) headers[key] = String(value);
    }
  }
  return headers;
}

/**
 * Custom fetch for the AI SDK provider. Reuses the URL policy and DNS pinning
 * from chatCompletion, never follows redirects, enforces MAX_RESPONSE_BYTES and
 * a 120 s idle timeout, honours the SDK's abort signal, and turns a plain JSON
 * reply into a one-chunk SSE stream with a finish_reason.
 */
export async function streamFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const fullUrl = input instanceof Request ? input.url : String(input);
  const base = fullUrl.replace(/\/chat\/completions\/?$/, "");
  const target: ValidatedUrl = await validateAiBaseUrl(base, {
    allowPrivateNetwork: env.AI_ALLOW_PRIVATE_NETWORK,
    resolve: defaultResolve,
  });
  const endpoint = new URL(fullUrl);
  const transport = endpoint.protocol === "https:" ? https : http;
  const body = typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : undefined;
  const headers = toHeaders(init);
  if (body && !headers["content-length"]) headers["content-length"] = String(Buffer.byteLength(body));

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const request = transport.request(
      {
        hostname: target.hostname,
        port: endpoint.port || undefined,
        path: `${endpoint.pathname}${endpoint.search}`,
        method: init?.method ?? "POST",
        headers: { "content-type": "application/json", ...headers },
        lookup: pinnedLookup(target) as never,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          response.resume();
          reject(new UpstreamError({ key: "ai.redirected" }));
          return;
        }
        if (status < 200 || status >= 300) {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_RESPONSE_BYTES) {
              response.destroy(new Error("oversized"));
              return;
            }
            chunks.push(chunk);
          });
          response.on("end", () => {
            try {
              mapStatus(status, Buffer.concat(chunks).toString("utf8"));
            } catch (error) {
              reject(error);
            }
          });
          response.on("error", reject);
          return;
        }

        const contentType = response.headers["content-type"] ?? "";
        if (contentType.includes("text/event-stream")) {
          // Pass through, but enforce the size limit and idle timeout while
          // streaming, and honour the abort signal.
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              let total = 0;
              let idle: NodeJS.Timeout | null = null;
              const resetIdle = () => {
                if (idle) clearTimeout(idle);
                idle = setTimeout(() => {
                  request.destroy(new Error("timeout"));
                }, IDLE_TIMEOUT_MS);
              };
              resetIdle();
              const onAbort = () => request.destroy(new Error("aborted"));
              init?.signal?.addEventListener("abort", onAbort, { once: true });
              response.on("data", (chunk: Buffer) => {
                resetIdle();
                total += chunk.length;
                if (total > MAX_RESPONSE_BYTES) {
                  if (!settled) {
                    settled = true;
                    reject(new UpstreamError({ key: "ai.badResponse" }));
                  }
                  response.destroy();
                  return;
                }
                controller.enqueue(new Uint8Array(chunk));
              });
              response.on("end", () => {
                if (idle) clearTimeout(idle);
                init?.signal?.removeEventListener("abort", onAbort);
                controller.close();
              });
              response.on("error", (error) => {
                if (idle) clearTimeout(idle);
                init?.signal?.removeEventListener("abort", onAbort);
                controller.error(error);
              });
            },
          });
          const headers = new Headers();
          for (const [key, value] of Object.entries(response.headers)) {
            if (typeof value === "string") headers.set(key, value);
          }
          resolve(new Response(stream, { status, headers }));
          return;
        }

        // Plain JSON (or anything else): buffer, then synthesize a one-chunk SSE stream.
        const chunks: Buffer[] = [];
        let size = 0;
        let idle: NodeJS.Timeout | null = setTimeout(() => request.destroy(new Error("timeout")), IDLE_TIMEOUT_MS);
        const onAbort = () => request.destroy(new Error("aborted"));
        init?.signal?.addEventListener("abort", onAbort, { once: true });
        response.on("data", (chunk: Buffer) => {
          if (idle) {
            clearTimeout(idle);
            idle = null;
          }
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            if (!settled) {
              settled = true;
              reject(new UpstreamError({ key: "ai.badResponse" }));
            }
            response.destroy();
            return;
          }
          chunks.push(chunk);
          idle = setTimeout(() => request.destroy(new Error("timeout")), IDLE_TIMEOUT_MS);
        });
        response.on("end", () => {
          if (idle) clearTimeout(idle);
          init?.signal?.removeEventListener("abort", onAbort);
          const bodyText = Buffer.concat(chunks).toString("utf8");
          let content = "";
          try {
            const data = JSON.parse(bodyText) as { choices?: { message?: { content?: unknown } }[] };
            const raw = data?.choices?.[0]?.message?.content;
            content = Array.isArray(raw)
              ? raw
                  .map((part) => (typeof part === "object" && part && "text" in part && typeof part.text === "string" ? part.text : ""))
                  .join("")
              : typeof raw === "string"
                ? raw
                : "";
          } catch {
            // Fall through to an empty chunk; the SDK surfaces the missing finish_reason.
          }
          const encoder = new TextEncoder();
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ choices: [{ delta: { role: "assistant", content }, finish_reason: null }] })}\n\n`,
                ),
              );
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`));
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              controller.close();
            },
          });
          const headers = new Headers();
          headers.set("content-type", "text/event-stream");
          resolve(new Response(stream, { status, headers }));
        });
        response.on("error", (error) => {
          if (idle) clearTimeout(idle);
          init?.signal?.removeEventListener("abort", onAbort);
          reject(error instanceof Error ? error : new Error(String(error)));
        });
      },
    );

    request.on("error", (error) => {
      const message = error.message;
      if (message === "timeout") reject(new UpstreamError({ key: "ai.timeout" }));
      else if (message === "oversized") reject(new UpstreamError({ key: "ai.badResponse" }));
      else if (message === "aborted") {
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      } else reject(new UpstreamError({ key: "ai.unreachable" }));
    });
    if (init?.signal?.aborted) {
      request.destroy(new Error("aborted"));
      return;
    }
    init?.signal?.addEventListener("abort", () => request.destroy(new Error("aborted")), { once: true });
    request.end(body);
  });
}

export type StreamFetch = typeof streamFetch;
