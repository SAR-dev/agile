import { env } from "@/lib/env";
/**
 * Local OpenAI-compatible mock provider for the AI e2e specs and manual demos.
 * Returns a canned, deterministic completion in the same shape as a real server;
 * it never calls out and holds no secrets.
 */
export async function POST(request: Request): Promise<Response> {
  if (env.NODE_ENV === "production" && !env.ALLOW_MOCK_API)
    return Response.json({ error: { code: "not_found", message: "Unknown mock endpoint" } }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { messages?: { role: string; content: string }[] } | null;
  const lastUser = body?.messages?.filter((message) => message.role === "user").at(-1)?.content ?? "";
  const content = /reply with ok/i.test(lastUser) ? "OK" : `Mock draft for: ${lastUser.slice(0, 120)}`;
  return Response.json({ choices: [{ message: { role: "assistant", content } }] });
}
