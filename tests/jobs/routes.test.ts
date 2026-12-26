import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as automationDue } from "@/app/api/jobs/automation-due/route";
import { POST as automationSchedule } from "@/app/api/jobs/automation-schedule/route";
import { POST as cleanup } from "@/app/api/jobs/cleanup/route";
import { POST as emailCatchup } from "@/app/api/jobs/email-catchup/route";
import { POST as sprintCycles } from "@/app/api/jobs/sprint-cycles/route";
import { POST as webhookDeliveries } from "@/app/api/jobs/webhook-deliveries/route";
import { GET as openApi } from "@/app/api/v1/openapi.json/route";
import { resetTestDb } from "../factories/test-db";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

/** Matches the JOB_SECRET vitest.config.mts injects for the test run. */
const JOB_SECRET = "test-only-job-secret-for-vitest";

const routes: Record<string, (request: Request) => Promise<Response>> = {
  cleanup,
  "email-catchup": emailCatchup,
  "webhook-deliveries": webhookDeliveries,
  "automation-due": automationDue,
  "automation-schedule": automationSchedule,
  "sprint-cycles": sprintCycles,
};

function jobRequest(token: string | null): Request {
  return new Request("http://localhost:4000/api/jobs/x", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("/api/jobs/* authorization", () => {
  it.each(Object.entries(routes))("%s rejects missing and wrong secrets with 401", async (_name, handler) => {
    expect((await handler(jobRequest(null))).status).toBe(401);
    expect((await handler(jobRequest("wrong-secret"))).status).toBe(401);
    // AUTH_SECRET is the login-code HMAC key, never a job bearer.
    expect((await handler(jobRequest("dev-only-auth-secret-change-me"))).status).toBe(401);
  });

  it.each(Object.entries(routes))("%s runs successfully with the job secret on an empty database", async (_name, handler) => {
    const response = await handler(jobRequest(JOB_SECRET));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.error).toBeUndefined();
  });
});

describe("GET /api/v1/openapi.json", () => {
  it("serves a 3.1 document covering the v1 surface", async () => {
    const response = await openApi();
    expect(response.status).toBe(200);
    const doc = (await response.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe("3.1.0");
    const paths = Object.keys(doc.paths);
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.some((path) => path.endsWith("/projects/{key}/tickets"))).toBe(true);
    expect(paths.some((path) => path.endsWith("/tickets/{ticketKey}"))).toBe(true);
  });
});
