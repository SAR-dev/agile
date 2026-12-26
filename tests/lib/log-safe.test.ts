// @vitest-environment node
import pino from "pino";
import { describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { aiChats } from "@/db/schema/ai-chat";
import { safeError } from "@/lib/log-safe";
import { errorLogging } from "@/lib/logger";

const SECRET = "PRIVATE-CHAT-TEXT";

/** The line a logger with the app's hooks writes; the app's own logger is silent under test. */
function logged(...args: unknown[]): string {
  let line = "";
  const sink = pino(errorLogging, {
    write: (text: string) => {
      line = text;
    },
  });
  (sink.error as (...values: unknown[]) => void)(...args);
  return line;
}

describe("logging errors", () => {
  it("keeps the values of a failed query out of the log", async () => {
    const id = crypto.randomUUID();
    const error = await db
      .insert(aiChats)
      .values({ id, workspaceId: id, projectId: id, userId: id, title: `${SECRET}\n    at ${SECRET} \u0000` })
      .then(() => null)
      .catch((thrown: Error) => thrown);
    expect(error?.message).toContain(SECRET);

    for (const line of [logged({ err: error }, "failed"), logged({ error }, "failed"), logged(error)]) {
      expect(line).not.toContain(SECRET);
      expect(line).toContain("Failed query: insert into");
      expect(line).toContain('"sqlState"');
    }
  });

  it("drops values PostgreSQL quotes, and properties such as the prompt", () => {
    const pgError = Object.assign(new Error(`invalid input syntax for type uuid: "${SECRET}"`), {
      severity: "ERROR",
      code: "22P02",
      detail: SECRET,
    });
    const sdkError = Object.assign(new Error("Provider failed", { cause: pgError }), { requestBodyValues: { prompt: SECRET } });
    const out = safeError(sdkError);
    expect(JSON.stringify(out)).not.toContain(SECRET);
    expect(out).toMatchObject({ message: "Provider failed", cause: { sqlState: "22P02" } });
  });
});
