import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { flushErrorReporting, initErrorReporting, reportLogCall, scrubText } from "@/lib/jobs/error-reporting.mjs";

const bodies: string[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      bodies.push((request.headers["content-encoding"] === "gzip" ? gunzipSync(body) : body).toString());
      response.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  initErrorReporting({ dsn: `http://key@127.0.0.1:${port}/1`, environment: "test", runtime: "app" });
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("error reporting", () => {
  it("scrubs email addresses and query values", () => {
    expect(scrubText("no user a@example.test\nparams: secret-value")).toBe("no user [email]");
  });

  it("sends the error and log message, but no other log fields", async () => {
    const error = new Error("boom for a@example.test");
    reportLogCall([{ err: error, userId: "user-123-private" }, "job failed"]);
    await flushErrorReporting();
    const sent = bodies.join("\n");
    expect(sent).toContain("boom for [email]");
    expect(sent).toContain("job failed");
    expect(sent).not.toContain("a@example.test");
    expect(sent).not.toContain("user-123-private");
  });
});
