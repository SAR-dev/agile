import { env } from "@/lib/env";

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "object" && part !== null && "text" in part && typeof part.text === "string" ? part.text : ""))
      .join("");
  }
  return "";
}

/**
 * Local OpenAI-compatible mock provider for the AI e2e specs and manual demos.
 * Returns a canned, deterministic completion in the same shape as a real server;
 * it never calls out and holds no secrets. A streamed question containing "[slow]" keeps the
 * reply open after its first chunk, so Stop can be tested against a half-finished answer.
 */
export async function POST(request: Request): Promise<Response> {
  if (env.NODE_ENV === "production" && !env.ALLOW_MOCK_API)
    return Response.json({ error: { code: "not_found", message: "Unknown mock endpoint" } }, { status: 404 });
  const body = (await request.json().catch(() => null)) as {
    messages?: unknown;
    stream?: boolean;
  } | null;
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const lastUserMessage = [...messages]
    .reverse()
    .find(
      (message): message is { role: string; content?: unknown } =>
        typeof message === "object" && message !== null && (message as { role?: unknown }).role === "user",
    );
  // Project chat puts its data and matched app docs ahead of the question; answer the question only.
  let lastUser = extractText(lastUserMessage?.content);
  let fenced = /^<(project_data|app_docs)>[\s\S]*?<\/\1>\s*/.exec(lastUser);
  while (fenced) {
    lastUser = lastUser.slice(fenced[0].length);
    fenced = /^<(project_data|app_docs)>[\s\S]*?<\/\1>\s*/.exec(lastUser);
  }
  lastUser = lastUser.replace(/^Question:\s*/, "");
  const content = /reply with ok/i.test(lastUser) ? "OK" : `Mock draft for: ${lastUser.slice(0, 120)}`;
  if (body?.stream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              object: "chat.completion.chunk",
              choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }],
            })}\n\n`,
          ),
        );
        if (lastUser.includes("[slow]")) await new Promise((resolve) => setTimeout(resolve, 10_000));
        // The caller may have hung up while the reply was held open.
        if (request.signal.aborted) return;
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              object: "chat.completion.chunk",
              choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            })}\n\n`,
          ),
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "x-accel-buffering": "no",
      },
    });
  }
  return Response.json({ choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] });
}
