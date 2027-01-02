import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as backfillPOST } from "@/app/api/jobs/git-backfill/route";
import { POST as commentPOST } from "@/app/api/jobs/git-comment/route";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const AUTH = { authorization: "Bearer test-only-job-secret-for-vitest", "content-type": "application/json" };

function jobRequest(body: unknown, headers: Record<string, string> = AUTH): Request {
  return new Request("http://localhost/api/jobs/git-comment", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("git job routes", () => {
  it("rejects unauthorized comment jobs and invalid payloads", async () => {
    const valid = {
      workspaceId: crypto.randomUUID(),
      provider: "github",
      links: [{ kind: "pr", externalId: "1", ticketKey: "ENG-1", state: "open", url: null, detail: { repository: "x/y", number: 1 } }],
    };
    const unauthorized = await commentPOST(jobRequest(valid, { "content-type": "application/json" }));
    expect(unauthorized.status).toBe(401);

    const invalid = await commentPOST(jobRequest({ workspaceId: "nope" }));
    expect(invalid.status).toBe(400);
  });

  it("comments nothing for unmapped links in an authorized job", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const response = await commentPOST(
      jobRequest({
        workspaceId: workspace.id,
        provider: "github",
        links: [{ kind: "pr", externalId: "1", ticketKey: "ENG-1", state: "open", url: null, detail: { repository: "x/y", number: 1 } }],
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ commented: 0, failed: 0 });
  });

  it("validates backfill jobs: unauthorized, missing id, unknown connection", async () => {
    const unauthorized = await backfillPOST(
      new Request("http://localhost/api/jobs/git-backfill", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(unauthorized.status).toBe(401);

    const missing = await backfillPOST(jobRequest({}));
    expect(missing.status).toBe(400);

    const unknown = await backfillPOST(jobRequest({ connectionId: crypto.randomUUID() }));
    expect(unknown.status).toBe(200);
    await expect(unknown.json()).resolves.toMatchObject({ mappings: 0, linked: 0, failures: 0 });
  });
});
