import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { ticketDevLinks, webhookReceipts } from "@/db/schema/api";
import { rateLimits } from "@/db/schema/identity";
import { upsertDevLink } from "@/lib/devlinks/service";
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

const failNextGenericDispatch = vi.hoisted(() => ({ value: false }));
vi.mock("@/lib/integrations/generic", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/integrations/generic")>();
  return {
    ...actual,
    dispatchGenericWebhook: (...args: Parameters<typeof actual.dispatchGenericWebhook>) => {
      if (failNextGenericDispatch.value) {
        failNextGenericDispatch.value = false;
        throw new Error("simulated dispatch crash");
      }
      return actual.dispatchGenericWebhook(...args);
    },
  };
});

async function setup(provider: "github" | "generic" = "github") {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: owner.id, role: "owner" }).catch(() => undefined);
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const endpoint = await createIntegrationEndpoint(ownerCtx, workspace.id, { provider, name: "Review" });
  return { owner, workspace, ownerCtx, endpoint };
}

const route = (provider: string) => ({ params: Promise.resolve({ provider }) });

beforeEach(async () => {
  failNextGenericDispatch.value = false;
  await resetTestDb();
});

describe("branch events link by ticket key (exit criterion: pushing a branch)", () => {
  const repo = { full_name: "x/y", html_url: "https://github.com/x/y" };

  it("GitHub create events carry the bare branch name, not refs/heads/", () => {
    const event = normalizeEvent("github", { ref: "ENG-5-fix-paste", ref_type: "branch", repository: repo });
    expect(event).toMatchObject({ action: "created" });
    expect(event?.devLinks).toEqual([
      expect.objectContaining({
        kind: "branch",
        ticketKey: "ENG-5",
        externalId: "x/y:ENG-5-fix-paste",
        state: "active",
        url: "https://github.com/x/y/tree/ENG-5-fix-paste",
      }),
    ]);
    expect(normalizeEvent("github", { ref: "ENG-5", ref_type: "tag", repository: repo })).toBeNull();
  });

  it("a push links the branch name even when commit messages carry no key", () => {
    const event = normalizeEvent("github", {
      ref: "refs/heads/ENG-5-fix",
      commits: [{ id: "abc1234", message: "wip" }],
      repository: repo,
    });
    expect(event?.devLinks).toEqual([expect.objectContaining({ kind: "branch", ticketKey: "ENG-5" })]);
  });

  it("a push links both the branch and commits that name keys", () => {
    const event = normalizeEvent("github", {
      ref: "refs/heads/ENG-5-fix",
      commits: [{ id: "abc1234", message: "Fix ENG-7 crash" }],
      repository: repo,
    });
    expect(event?.devLinks.map((link) => [link.kind, link.ticketKey])).toEqual([
      ["branch", "ENG-5"],
      ["commit", "ENG-7"],
    ]);
  });

  it("reports branch deletions without creating links, and ignores tag pushes", () => {
    const deleted = { provider: expect.any(String), action: "branch_deleted", devLinks: [], ticketKeys: [] };
    expect(normalizeEvent("github", { ref: "refs/heads/ENG-5-fix", deleted: true, commits: [], repository: repo })).toMatchObject(deleted);
    expect(
      normalizeEvent("gitlab", {
        object_kind: "push",
        ref: "refs/heads/ENG-5-fix",
        after: "0000000000000000000000000000000000000000",
        commits: [],
        project: { path_with_namespace: "x/y", web_url: "https://gitlab.example/x/y" },
      }),
    ).toMatchObject(deleted);
    expect(normalizeEvent("github", { ref: "refs/tags/ENG-5", commits: [{ id: "a1", message: "x" }], repository: repo })).toBeNull();
  });

  it("GitLab push (no create event exists) links the branch with a GitLab tree URL", () => {
    const event = normalizeEvent("gitlab", {
      object_kind: "push",
      ref: "refs/heads/ENG-6-x",
      after: "abc123",
      commits: [{ id: "def4567", message: "wip" }],
      project: { path_with_namespace: "x/y", web_url: "https://gitlab.example/x/y" },
    });
    expect(event?.devLinks).toEqual([
      expect.objectContaining({
        kind: "branch",
        ticketKey: "ENG-6",
        externalId: "x/y:ENG-6-x",
        url: "https://gitlab.example/x/y/-/tree/ENG-6-x",
      }),
    ]);
  });
});

describe("branch names match ticket keys case-insensitively", () => {
  it("links lowercased branches but keeps titles, bodies and commit messages strict", () => {
    const push = normalizeEvent("github", {
      ref: "refs/heads/user/eng-42-fix",
      commits: [{ id: "abc1234", message: "fix eng-43" }],
      repository: { full_name: "x/y" },
    });
    expect(push?.devLinks.map((link) => [link.kind, link.ticketKey])).toEqual([["branch", "ENG-42"]]);
    const pr = normalizeEvent("github", {
      action: "opened",
      pull_request: { id: 2, number: 2, title: "see eng-9", body: "", head: { ref: "eng-8-x" }, user: {} },
      repository: { full_name: "x/y" },
    });
    expect(pr?.devLinks.map((link) => link.ticketKey)).toEqual(["ENG-8"]);
  });
});

describe("PR + CI adapters follow the G6 mapping", () => {
  const pr = (action: string, extra: Record<string, unknown> = {}) => ({
    action,
    pull_request: {
      id: 1,
      number: 1,
      title: "Ship ENG-1",
      body: "",
      html_url: "https://github.com/x/y/pull/1",
      draft: false,
      merged: false,
      state: "open",
      head: { ref: "ship" },
      user: { login: "dev" },
      ...extra,
    },
    repository: { full_name: "x/y" },
  });

  it("pr.ready fires only when a draft is cleared, not on every added reviewer", () => {
    expect(normalizeEvent("github", pr("review_requested"))).toMatchObject({ action: "synchronized" });
    expect(normalizeEvent("github", pr("ready_for_review"))).toMatchObject({ action: "ready" });
  });

  it("GitLab clearing the draft flag is pr.ready", () => {
    const event = normalizeEvent("gitlab", {
      object_kind: "merge_request",
      project: { path_with_namespace: "x/y", web_url: "https://gitlab.example/x/y" },
      user: { username: "dev" },
      changes: { draft: { previous: true, current: false } },
      object_attributes: {
        iid: 5,
        title: "Repair ENG-3",
        description: "",
        state: "opened",
        draft: false,
        action: "update",
        source_branch: "x",
      },
    });
    expect(event).toMatchObject({ action: "ready" });
  });

  it("real GitHub check_run payloads only carry head refs, so the suite branch is used too", () => {
    const event = normalizeEvent("github", {
      action: "completed",
      check_run: {
        conclusion: "failure",
        check_suite: { head_branch: "ENG-12-fix" },
        pull_requests: [{ number: 3, head: { ref: "ENG-13-other" } }],
      },
    });
    expect(event).toMatchObject({ action: "checks_failed", ticketKeys: ["ENG-13", "ENG-12"] });
  });

  it("commit status failures map to checks_failed via branch names", () => {
    const failed = normalizeEvent("github", { state: "failure", branches: [{ name: "ENG-14-x" }], commit: { commit: { message: "wip" } } });
    expect(failed).toMatchObject({ action: "checks_failed", ticketKeys: ["ENG-14"] });
    expect(normalizeEvent("github", { state: "success", branches: [{ name: "ENG-14-x" }] })).toBeNull();
  });
});

describe("receiver robustness", () => {
  it("accepts GitHub's default form-encoded delivery (signature is over the raw body)", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    const json = JSON.stringify({ ref: `${ticket.key}-fix`, ref_type: "branch", repository: { full_name: "x/y" } });
    const body = new URLSearchParams({ payload: json }).toString();
    const res = await POST(
      new Request("http://localhost/api/integrations/github", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "x-hub-signature-256": `sha256=${signPayload(s.endpoint.secret, body)}`,
          "x-github-delivery": "form-1",
        },
        body,
      }),
      route("github"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, linked: 1 });
  });

  it("rejects oversized bodies from the declared content-length before reading them", async () => {
    const s = await setup();
    const res = await POST(
      new Request("http://localhost/api/integrations/github", {
        method: "POST",
        headers: { "content-length": String(2_000_000), "x-hub-signature-256": `sha256=${signPayload(s.endpoint.secret, "{}")}` },
        body: "{}",
      }),
      route("github"),
    );
    expect(res.status).toBe(413);
  });

  it("generic deliveries without a delivery header dedupe on the payload id", async () => {
    const s = await setup("generic");
    const send = () =>
      POST(
        new Request("http://localhost/api/integrations/generic", {
          method: "POST",
          headers: { "content-type": "application/json", "x-agile-token": s.endpoint.secret },
          body: JSON.stringify({ id: "evt-1", source: "monitor" }),
        }),
        route("generic"),
      );
    expect((await (await send()).json()) as Record<string, unknown>).not.toHaveProperty("deduplicated");
    expect(await (await send()).json()).toMatchObject({ deduplicated: true });
  });

  it("a rate-limited delivery is not consumed: its retry is processed once the window clears", async () => {
    const s = await setup("generic");
    const send = () =>
      POST(
        new Request("http://localhost/api/integrations/generic", {
          method: "POST",
          headers: { "content-type": "application/json", "x-agile-token": s.endpoint.secret, "x-agile-delivery-id": "rl-1" },
          body: JSON.stringify({ source: "monitor" }),
        }),
        route("generic"),
      );
    await db.insert(rateLimits).values({ key: `webhook:${s.endpoint.id}`, count: 300, windowStart: new Date() });
    expect((await send()).status).toBe(429);
    expect(await db.select().from(webhookReceipts)).toEqual([]);

    await db.delete(rateLimits).where(eq(rateLimits.key, `webhook:${s.endpoint.id}`));
    const retry = await send();
    expect(retry.status).toBe(200);
    expect(await retry.json()).not.toHaveProperty("deduplicated");
  });

  it("an unexpected processing crash releases the receipt so the provider retry is not swallowed", async () => {
    const s = await setup("generic");
    const send = () =>
      POST(
        new Request("http://localhost/api/integrations/generic", {
          method: "POST",
          headers: { "content-type": "application/json", "x-agile-token": s.endpoint.secret, "x-agile-delivery-id": "crash-1" },
          body: JSON.stringify({ source: "monitor" }),
        }),
        route("generic"),
      );
    failNextGenericDispatch.value = true;
    await expect(send()).rejects.toThrow("simulated dispatch crash");
    expect(await db.select().from(webhookReceipts)).toEqual([]);
    const retry = await send();
    expect(retry.status).toBe(200);
    expect(await retry.json()).not.toHaveProperty("deduplicated");
  });
});

describe("dev-link upsert under concurrency (G1)", () => {
  it("two simultaneous first deliveries for the same PR both succeed and leave one row", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Race", type: "task" });
    const input = {
      workspaceId: s.workspace.id,
      provider: "github",
      kind: "pr" as const,
      externalId: "999",
      ticketKey: ticket.key,
      title: "Race PR",
      actorId: s.owner.id,
    };
    const [a, b] = await Promise.all([upsertDevLink({ ...input, state: "open" }), upsertDevLink({ ...input, state: "merged" })]);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(await db.select().from(ticketDevLinks)).toHaveLength(1);
  });
});
