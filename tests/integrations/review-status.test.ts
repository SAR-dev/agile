import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { automationRuns, ticketDevLinks } from "@/db/schema/api";
import { createRule } from "@/lib/automations/service";
import { extractBranchKeys } from "@/lib/devlinks/keys";
import { applyReviewOps, summarizeReview } from "@/lib/devlinks/review";
import { createIntegrationEndpoint } from "@/lib/integrations/endpoints";
import { normalizeEvent } from "@/lib/integrations/normalize";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { signPayload } from "@/lib/webhooks/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup(provider: "github" | "gitlab" = "github") {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: owner.id, role: "owner" }).catch(() => undefined);
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const endpoint = await createIntegrationEndpoint(ctx, workspace.id, { provider, name: "Repo" });
  const ticket = await create(ctx, workspace.id, { projectKey: "ENG", title: "Review me", type: "task" });
  let delivery = 0;
  const send = async (event: string, payload: Record<string, unknown>) => {
    const body = JSON.stringify(payload);
    const id = `d-${++delivery}`;
    const headers: Record<string, string> =
      provider === "github"
        ? { "x-hub-signature-256": `sha256=${signPayload(endpoint.secret, body)}`, "x-github-delivery": id, "x-github-event": event }
        : { "x-gitlab-token": endpoint.secret, "x-gitlab-event-uuid": id, "x-gitlab-event": event };
    const request = new Request(`http://localhost/api/integrations/${provider}`, { method: "POST", headers, body });
    const response = await POST(request, { params: Promise.resolve({ provider }) });
    expect(response.status).toBe(200);
  };
  const link = async () => (await db.select().from(ticketDevLinks).where(eq(ticketDevLinks.ticketId, ticket.id)))[0];
  return { ctx, workspace, ticket, send, link };
}

const pr = (key: string, extra: Record<string, unknown> = {}) => ({
  pull_request: {
    id: 1,
    number: 1,
    title: `${key} change`,
    html_url: "https://github.com/x/y/pull/1",
    state: "open",
    head: { ref: "topic", sha: "a".repeat(40) },
    user: { login: "author" },
  },
  repository: { full_name: "x/y" },
  ...extra,
});
const request = (key: string, login: string) => pr(key, { action: "review_requested", requested_reviewer: { login } });
const verdict = (key: string, login: string, state: string, action = "submitted") =>
  pr(key, { action, review: { state, user: { login } } });

const mr = (key: string, action: string, user: string, extra: Record<string, unknown> = {}) => ({
  object_kind: "merge_request",
  user: { username: user },
  project: { path_with_namespace: "x/y" },
  object_attributes: { iid: 2, title: `${key} change`, state: "opened", action, source_branch: "topic" },
  ...extra,
});

beforeEach(async () => {
  await resetTestDb();
});

describe("review summary", () => {
  it("ranks verdicts and only clears what it should", () => {
    const reviewers = applyReviewOps({ a: "approved", b: "changes_requested" }, [
      { op: "clear", who: "b", only: "requested" },
      { op: "request", who: "a" },
    ]);
    expect(reviewers).toEqual({ a: "approved", b: "changes_requested" });
    expect(summarizeReview(reviewers)).toBe("changes_requested");
    expect(summarizeReview(applyReviewOps(reviewers, [{ op: "clear", who: "b" }, { op: "reset_approvals" }]))).toBe("review_requested");
    expect(summarizeReview({})).toBeNull();
  });
});

describe("GitHub reviews", () => {
  it("tracks request, changes, re-request, approval and dismissal, firing on changes only", async () => {
    const s = await setup();
    for (const trigger of ["pr.review_requested", "pr.changes_requested", "pr.approved"] as const) {
      await createRule(s.ctx, s.workspace.id, {
        name: trigger,
        trigger,
        conditions: [],
        actions: [{ type: "add_comment", body: trigger }],
      });
    }
    const key = s.ticket.key;
    await s.send("pull_request", request(key, "ann"));
    expect((await s.link())?.detail).toMatchObject({ review: "review_requested", author: "author" });
    await s.send("pull_request_review", verdict(key, "ann", "changes_requested"));
    expect((await s.link())?.detail).toMatchObject({ review: "changes_requested" });
    await s.send("pull_request_review", verdict(key, "bob", "commented"));
    await s.send("pull_request_review", verdict(key, "bob", "approved"));
    expect((await s.link())?.detail).toMatchObject({ review: "changes_requested" });
    await s.send("pull_request", request(key, "ann"));
    expect((await s.link())?.detail).toMatchObject({ review: "approved" });
    await s.send("pull_request_review", verdict(key, "bob", "dismissed", "dismissed"));
    expect((await s.link())?.detail).toMatchObject({ review: "review_requested", reviewers: { ann: "requested" } });

    const fired = (await db.select().from(automationRuns)).map((run) => run.trigger).sort();
    expect(fired).toEqual(["pr.approved", "pr.changes_requested", "pr.review_requested", "pr.review_requested"]);
  });
});

describe("GitLab reviews", () => {
  it("reads reviewer states, approvals and system resets", async () => {
    const s = await setup("gitlab");
    const key = s.ticket.key;
    await s.send("Merge Request Hook", mr(key, "open", "author", { reviewers: [{ username: "ann", state: "unreviewed" }] }));
    expect((await s.link())?.detail).toMatchObject({ review: "review_requested", author: "author" });
    await s.send("Merge Request Hook", mr(key, "update", "ann", { reviewers: [{ username: "ann", state: "requested_changes" }] }));
    expect((await s.link())?.detail).toMatchObject({ review: "changes_requested", author: "author" });
    await s.send("Merge Request Hook", mr(key, "approval", "ann", { reviewers: [{ username: "ann", state: "approved" }] }));
    expect((await s.link())?.detail).toMatchObject({ review: "approved", author: "author" });
    await s.send("Merge Request Hook", mr(key, "unapproved", "author", { system: true }));
    expect((await s.link())?.detail).toMatchObject({ review: "review_requested" });
  });

  it("works without reviewer states (older GitLab)", async () => {
    const s = await setup("gitlab");
    const key = s.ticket.key;
    const reviewers = [{ username: "ann" }];
    await s.send("Merge Request Hook", mr(key, "open", "author", { reviewers }));
    await s.send("Merge Request Hook", mr(key, "approved", "ann", { reviewers }));
    await s.send("Merge Request Hook", mr(key, "update", "author", { reviewers }));
    expect((await s.link())?.detail).toMatchObject({ review: "approved" });
    await s.send("Merge Request Hook", mr(key, "update", "author", { changes: { reviewers: { previous: reviewers, current: [] } } }));
    expect((await s.link())?.detail).toMatchObject({ reviewers: {} });
    expect((await s.link())?.detail).not.toHaveProperty("review");
  });
});

describe("quick fixes", () => {
  it("matches keys next to underscores in branch names", () => {
    expect(extractBranchKeys(["feature_ENG-42", "eng-7_fix", "xeng-1abc"])).toEqual(["ENG-42", "ENG-7"]);
  });

  it.each([
    ["github", "push", (ref: string) => ({ ref, deleted: true, after: "0".repeat(40), repository: { full_name: "x/y" }, commits: [] })],
    [
      "gitlab",
      "Push Hook",
      (ref: string) => ({ object_kind: "push", ref, after: "0".repeat(40), project: { path_with_namespace: "x/y" } }),
    ],
  ] as const)("closes a deleted %s branch and reopens it on the next push", async (provider, event, deletion) => {
    const s = await setup(provider);
    const ref = `refs/heads/${s.ticket.key}-fix`;
    // An unknown branch creates nothing.
    await s.send(event, deletion(ref));
    expect(await s.link()).toBeUndefined();
    const push = { ...deletion(ref), deleted: false, after: "b".repeat(40), commits: [] };
    await s.send(event, push);
    await s.send(event, deletion(ref));
    expect((await s.link())?.state).toBe("closed");
    await s.send(event, push);
    expect((await s.link())?.state).toBe("active");
  });

  it("treats a GitHub delete event as a deletion, not a branch creation", () => {
    const payload = { ref: "ENG-1", ref_type: "branch", repository: { full_name: "x/y" } };
    expect(normalizeEvent("github", payload, "delete")).toMatchObject({ action: "branch_deleted", deletedBranch: "x/y:ENG-1" });
    expect(normalizeEvent("github", payload, "create")).toMatchObject({ action: "created" });
  });
});
