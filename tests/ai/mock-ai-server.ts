import http from "node:http";

export type MockRequest = { method: string; url: string; headers: http.IncomingHttpHeaders; body: string };
export type MockReply = { status?: number; body?: string; headers?: Record<string, string>; delayMs?: number };

/** A real local HTTP server standing in for the AI provider; tests never mock query results. */
export async function startMockAiServer(reply: (request: MockRequest) => MockReply | Promise<MockReply> = () => ({})) {
  const requests: MockRequest[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", async () => {
      const request = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body };
      requests.push(request);
      const result = await reply(request);
      if (result.delayMs) await new Promise((resolve) => setTimeout(resolve, result.delayMs));
      res.writeHead(result.status ?? 200, { "content-type": "application/json", ...result.headers });
      res.end(result.body ?? "{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export type MockAiServer = Awaited<ReturnType<typeof startMockAiServer>>;

export function completion(content: unknown): string {
  return JSON.stringify({ choices: [{ message: { content } }] });
}
