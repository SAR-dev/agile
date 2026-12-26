import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createTicket } from "@/app/api/v1/workspaces/[ws]/projects/[key]/tickets/route";
import { POST as createProject, GET as listProjects } from "@/app/api/v1/workspaces/[ws]/projects/route";
import { db } from "@/db/index";
import { apiTokens } from "@/db/schema/api";
import { getApiCtx } from "@/lib/api/auth";
import { createToken, listTokens, revokeToken, verifyToken } from "@/lib/api/tokens";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { can } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace, createProject as mkProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await mkProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: member.id });
  const ctxFor = (userId: string, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    otherWorkspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    outsiderCtx: ctxFor(member.id, "owner", otherWorkspace.id),
  };
}

function bearer(plain: string): Request {
  return new Request("http://localhost/api/v1/workspaces/demo/projects", {
    headers: { authorization: `Bearer ${plain}` },
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("api tokens service", () => {
  it("mints hashed tokens shown once, and lists them without the plaintext", async () => {
    const s = await setup();
    const created = await createToken(s.ownerCtx, s.workspace.id, { name: "CI", scopes: ["read"] });
    expect(created.plainToken.startsWith("agt_")).toBe(true);
    expect(created.token).toMatchObject({ name: "CI", scopes: ["read"], prefix: created.plainToken.slice(0, 12) });
    expect(JSON.stringify(created.token)).not.toContain(created.plainToken);

    const listed = await listTokens(s.ownerCtx, s.workspace.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: created.token.id, name: "CI" });
  });

  it("restricts minting/listing/revoking to workspace owners", async () => {
    const s = await setup();
    await expect(createToken(s.memberCtx, s.workspace.id, { name: "Nope", scopes: ["read"] })).rejects.toBeInstanceOf(ForbiddenError);
    const { token } = await createToken(s.ownerCtx, s.workspace.id, { name: "CI", scopes: ["read"] });
    await expect(listTokens(s.memberCtx, s.workspace.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(revokeToken(s.memberCtx, s.workspace.id, token.id)).rejects.toBeInstanceOf(ForbiddenError);
    // A user with no membership in this workspace gets not-found, not forbidden.
    await expect(createToken(s.outsiderCtx, s.workspace.id, { name: "Nope", scopes: ["read"] })).rejects.toBeInstanceOf(NotFoundError);
    await expect(listTokens(s.outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("revokes immediately and scoped lookups miss other workspaces' tokens", async () => {
    const s = await setup();
    const { token, plainToken } = await createToken(s.ownerCtx, s.workspace.id, { name: "CI", scopes: ["write"] });
    expect(await verifyToken(plainToken)).not.toBeNull();

    // Wrong-workspace revoke target does not leak or delete.
    await expect(revokeToken(s.ownerCtx, s.otherWorkspace.id, token.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await verifyToken(plainToken)).not.toBeNull();

    const revoked = await revokeToken(s.ownerCtx, s.workspace.id, token.id);
    expect(revoked.revokedAt).not.toBeNull();
    expect(await verifyToken(plainToken)).toBeNull();
  });

  it("expires new tokens after 90 days (F12)", async () => {
    const s = await setup();
    const { token, plainToken } = await createToken(s.ownerCtx, s.workspace.id, { name: "CI", scopes: ["read"] });
    expect(token.expiresAt).not.toBeNull();
    const days = (new Date(token.expiresAt!).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89);
    expect(days).toBeLessThan(91);
    expect(await getApiCtx(bearer(plainToken))).not.toBeNull();

    await db
      .update(apiTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiTokens.id, token.id));
    expect(await verifyToken(plainToken)).toBeNull();
    expect(await getApiCtx(bearer(plainToken))).toBeNull();
  });
});

describe("token contexts enforce scopes inside can()", () => {
  it("confines the context to the token workspace and gates writes on the write scope", async () => {
    const s = await setup();
    const read = await createToken(s.ownerCtx, s.workspace.id, { name: "reader", scopes: ["read"] });
    const write = await createToken(s.ownerCtx, s.workspace.id, { name: "writer", scopes: ["write"] });

    const readCtx = await getApiCtx(bearer(read.plainToken));
    expect(readCtx).not.toBeNull();
    if (!readCtx) throw new Error("expected ctx");
    expect(readCtx.memberships.size).toBe(1);
    expect(can(readCtx, "ticket:view", { workspaceId: s.workspace.id })).toBe(true);
    expect(can(readCtx, "ticket:create", { workspaceId: s.workspace.id })).toBe(false);
    expect(can(readCtx, "ticket:view", { workspaceId: s.otherWorkspace.id })).toBe(false);

    const writeCtx = await getApiCtx(bearer(write.plainToken));
    if (!writeCtx) throw new Error("expected ctx");
    expect(can(writeCtx, "ticket:create", { workspaceId: s.workspace.id })).toBe(true);
    expect(can(writeCtx, "ticket:view", { workspaceId: s.workspace.id })).toBe(true);
  });

  it("rejects missing and unknown bearer tokens", async () => {
    await setup();
    expect(await getApiCtx(new Request("http://localhost/api/v1/x"))).toBeNull();
    expect(await getApiCtx(bearer("agt_doesnotexist"))).toBeNull();
  });
});

describe("v1 route handlers", () => {
  const params = (value: { ws: string; key: string }) => ({ params: Promise.resolve(value) });

  it("lists projects for a valid token and 401s without one", async () => {
    const s = await setup();
    const { plainToken } = await createToken(s.ownerCtx, s.workspace.id, { name: "CI", scopes: ["read"] });

    const unauthenticated = await listProjects(
      new Request("http://localhost/api/v1/workspaces/demo/projects"),
      params({ ws: "demo", key: "ENG" }),
    );
    expect(unauthenticated.status).toBe(401);

    const ok = await listProjects(bearer(plainToken), params({ ws: s.workspace.slug, key: "ENG" }));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { key: string }[];
    expect(body.map((project) => project.key)).toContain("ENG");
  });

  it("blocks read-token writes with 403 and allows write-token creates with 201", async () => {
    const s = await setup();
    const read = await createToken(s.ownerCtx, s.workspace.id, { name: "reader", scopes: ["read"] });
    const write = await createToken(s.ownerCtx, s.workspace.id, { name: "writer", scopes: ["write"] });
    const post = (plain: string) =>
      createTicket(
        new Request("http://localhost/api/v1/x", {
          method: "POST",
          headers: { authorization: `Bearer ${plain}`, "content-type": "application/json" },
          body: JSON.stringify({ title: "Via API" }),
        }),
        params({ ws: s.workspace.slug, key: "ENG" }),
      );

    const forbidden = await post(read.plainToken);
    expect(forbidden.status).toBe(403);

    const created = await post(write.plainToken);
    expect(created.status).toBe(201);
    const body = (await created.json()) as { title: string; key: string };
    expect(body).toMatchObject({ title: "Via API" });
    expect(body.key).toMatch(/^ENG-\d+$/);
  });

  it("rejects a write attempt on a project creation by project (owner-only) check", async () => {
    const s = await setup();
    // Owner-created write token may create projects (owner-only action + write scope)…
    const write = await createToken(s.ownerCtx, s.workspace.id, { name: "writer", scopes: ["write"] });
    const created = await createProject(
      new Request("http://localhost/api/v1/x", {
        method: "POST",
        headers: { authorization: `Bearer ${write.plainToken}`, "content-type": "application/json" },
        body: JSON.stringify({ key: "OPS", name: "Ops" }),
      }),
      params({ ws: s.workspace.slug, key: "ENG" }),
    );
    expect(created.status).toBe(201);

    // …but tokens never leak across workspaces: the same token on another slug 404s.
    const cross = await listProjects(bearer(write.plainToken), params({ ws: s.otherWorkspace.slug, key: "ENG" }));
    expect(cross.status).toBe(404);
  });
});

describe("token management from an API-token context", () => {
  it("refuses to mint, list or revoke tokens with a write-scoped bearer token", async () => {
    const s = await setup();
    const apiCtx: Ctx = {
      ...s.ownerCtx,
      apiTokenId: "leaked-token-id",
      apiWorkspaceId: s.workspace.id,
      apiScopes: ["write"],
    };
    await expect(createToken(apiCtx, s.workspace.id, { name: "escape", scopes: ["write"] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listTokens(apiCtx, s.workspace.id)).rejects.toBeInstanceOf(ForbiddenError);
    const mine = await createToken(s.ownerCtx, s.workspace.id, { name: "legit", scopes: ["read"] });
    await expect(revokeToken(apiCtx, s.workspace.id, mine.token.id)).rejects.toBeInstanceOf(ForbiddenError);
    // The legitimate token is untouched by the refused revoke.
    expect((await listTokens(s.ownerCtx, s.workspace.id)).map((t) => t.id)).toContain(mine.token.id);
  });
});
