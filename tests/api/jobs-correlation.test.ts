import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as cleanup } from "@/app/api/jobs/cleanup/route";
import { resetTestDb } from "../factories/test-db";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const SECRET = "test-only-job-secret-for-vitest";

function jobRequest(extraHeaders: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/jobs/cleanup", {
    method: "POST",
    headers: { authorization: `Bearer ${SECRET}`, ...extraHeaders },
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("/api/jobs/* correlation ids", () => {
  it("echoes the caller's x-request-id (the worker sends its pg-boss job id)", async () => {
    const res = await cleanup(jobRequest({ "x-request-id": "job-42" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("job-42");
  });

  it("mints an id when the caller sends none", async () => {
    const res = await cleanup(jobRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("still 401s without the job secret (id echoed either way)", async () => {
    const res = await cleanup(new Request("http://localhost/api/jobs/cleanup", { method: "POST", headers: { "x-request-id": "job-7" } }));
    expect(res.status).toBe(401);
    expect(res.headers.get("x-request-id")).toBe("job-7");
  });
});
