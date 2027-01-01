import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { gitConnections } from "@/db/schema/api";
import { queueLinkComments } from "@/lib/integrations/comment-queue";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

const sendJob = vi.fn(async (..._args: unknown[]) => "job-id");

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/jobs/boss", () => ({ sendJob: (...args: unknown[]) => sendJob(...args) }));

const link = {
  kind: "pr" as const,
  externalId: "1",
  ticketKey: "ENG-1",
  state: "open" as const,
  url: "https://github.com/x/y/pull/1",
  detail: { repository: "x/y", number: 1, branch: "not-needed" },
};

beforeEach(async () => {
  await resetTestDb();
  sendJob.mockClear();
});

describe("queueLinkComments", () => {
  it("queues a job only for workspaces with a connection and PRs that are still open", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const input = { workspaceId: workspace.id, provider: "github", event: { devLinks: [link] } };

    await queueLinkComments(input);
    expect(sendJob).not.toHaveBeenCalled();

    await db.insert(gitConnections).values({
      workspaceId: workspace.id,
      provider: "github",
      name: "GH",
      baseUrl: "https://api.github.com",
      installationId: "1",
      createdBy: owner.id,
    });
    await queueLinkComments({ ...input, event: { devLinks: [{ ...link, state: "merged" as const }] } });
    expect(sendJob).not.toHaveBeenCalled();

    await queueLinkComments(input);
    expect(sendJob).toHaveBeenCalledTimes(1);
    expect(sendJob.mock.calls[0]?.[0]).toBe("git.comment");
    expect(sendJob.mock.calls[0]?.[1]).toMatchObject({ links: [{ detail: { repository: "x/y", number: 1 } }] });
  });
});
