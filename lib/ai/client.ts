import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { env } from "@/lib/env";
import { RateLimitError, UpstreamError, ValidationError } from "@/lib/errors";
import { ASSIST_TIMEOUT_MS, MAX_OUTPUT_CHARS, MAX_RESPONSE_BYTES, TEST_TIMEOUT_MS } from "./constants";
import { tokenLimitParam } from "./token-limit";
import { type Resolve, type ValidatedUrl, validateAiBaseUrl } from "./url-policy";

export type ChatMessage = { role: "system" | "user"; content: string };

export type ChatCompletionInput = {
  baseUrl: string;
  apiKey?: string | null;
  model: string;
  messages: ChatMessage[];
  maxTokens: number;
  timeoutMs?: number;
  allowPrivateNetwork?: boolean;
  resolve?: Resolve;
};

export type ChatCompletionResult = { text: string; status: number };

const defaultResolve: Resolve = async (hostname) => lookup(hostname, { all: true });

/**
 * Connects to the address validated by the URL policy, never re-resolving: this
 * closes the DNS-rebinding race between validation and connection. Host header
 * and TLS SNI still use the hostname.
 */
export function pinnedLookup(target: ValidatedUrl) {
  return (
    _hostname: string,
    options: { all?: boolean },
    callback: (err: NodeJS.ErrnoException | null, address: string | { address: string; family: number }[], family?: number) => void,
  ) => {
    if (options.all) callback(null, [{ address: target.address, family: target.family }]);
    else callback(null, target.address, target.family);
  };
}

function postJson(
  target: ValidatedUrl,
  endpoint: URL,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const transport = endpoint.protocol === "https:" ? https : http;
    const request = transport.request(
      {
        hostname: target.hostname,
        port: endpoint.port || undefined,
        path: `${endpoint.pathname}${endpoint.search}`,
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), ...headers },
        lookup: pinnedLookup(target),
        timeout: timeoutMs,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            request.destroy(new Error("oversized"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
    request.end(body);
  });
}

function mapNetworkError(error: Error): never {
  if (error.message === "timeout") throw new UpstreamError({ key: "ai.timeout" });
  if (error.message === "oversized") throw new UpstreamError({ key: "ai.badResponse" });
  throw new UpstreamError({ key: "ai.unreachable" });
}

/** Provider error bodies are classified here and never returned or logged verbatim. */
export function mapStatus(status: number, body: string): never {
  if (status >= 300 && status < 400) throw new UpstreamError({ key: "ai.redirected" });
  if (status === 401 || status === 403) throw new ValidationError({ key: "ai.rejectedCredentials" });
  if (status === 404) throw new ValidationError({ key: "ai.notFound" });
  if (status === 400) {
    throw new ValidationError({
      key: /context (length|window)|maximum context|too many tokens/i.test(body) ? "ai.tooLong" : "ai.badRequest",
    });
  }
  if (status === 429) throw new RateLimitError({ key: "ai.rateLimited" });
  if (status >= 500) throw new UpstreamError({ key: "ai.unavailable" });
  throw new UpstreamError({ key: "ai.badResponse" });
}

/** Lenient: `content` may be a string or an array of `{ text }` parts. */
function parseContent(body: string): string {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new UpstreamError({ key: "ai.badResponse" });
  }
  const choices = (data as { choices?: { message?: { content?: unknown } }[] } | null)?.choices;
  const content = choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content
        .map((part) => (typeof part === "object" && part !== null && "text" in part && typeof part.text === "string" ? part.text : ""))
        .join("")
    : typeof content === "string"
      ? content
      : "";
  const trimmed = text.trim();
  if (!trimmed) throw new UpstreamError({ key: "ai.badResponse" });
  return trimmed.slice(0, MAX_OUTPUT_CHARS);
}

/** Sends one non-streaming chat completion; returns the body of a 2xx response. */
async function requestCompletion(input: ChatCompletionInput): Promise<{ status: number; body: string }> {
  const target = await validateAiBaseUrl(input.baseUrl, {
    allowPrivateNetwork: input.allowPrivateNetwork ?? env.AI_ALLOW_PRIVATE_NETWORK,
    resolve: input.resolve ?? defaultResolve,
  });
  const endpoint = new URL(`${target.url}/chat/completions`);
  const body = JSON.stringify({
    model: input.model,
    messages: input.messages,
    [tokenLimitParam(target.url)]: input.maxTokens,
    stream: false,
  });
  const headers: Record<string, string> = {};
  if (input.apiKey) headers.authorization = `Bearer ${input.apiKey}`;

  let response: { status: number; body: string };
  try {
    response = await postJson(target, endpoint, body, headers, input.timeoutMs ?? ASSIST_TIMEOUT_MS);
  } catch (error) {
    mapNetworkError(error as Error);
  }
  if (response.status < 200 || response.status >= 300) mapStatus(response.status, response.body);
  return response;
}

/** One non-streaming chat completion against the workspace's OpenAI-compatible server. */
export async function chatCompletion(input: ChatCompletionInput): Promise<ChatCompletionResult> {
  const response = await requestCompletion(input);
  return { text: parseContent(response.body), status: response.status };
}

/** True for a chat completion envelope, whether or not the model produced any text. */
function isCompletion(body: string): boolean {
  try {
    const data = JSON.parse(body) as { choices?: { message?: unknown }[] } | null;
    const message = data?.choices?.[0]?.message;
    return typeof message === "object" && message !== null;
  } catch {
    return false;
  }
}

/**
 * A small "Reply with OK" request. Empty text still passes: reasoning models can
 * spend the whole token budget before writing any answer.
 */
export async function testConnection(input: {
  baseUrl: string;
  apiKey?: string | null;
  model: string;
  allowPrivateNetwork?: boolean;
  resolve?: Resolve;
}): Promise<{ status: number }> {
  const response = await requestCompletion({
    ...input,
    messages: [{ role: "user", content: "Reply with OK" }],
    maxTokens: 16,
    timeoutMs: TEST_TIMEOUT_MS,
  });
  if (!isCompletion(response.body)) throw new UpstreamError({ key: "ai.badResponse" });
  return { status: response.status };
}
