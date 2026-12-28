import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectReportsPage from "@/app/w/[ws]/p/[key]/reports/page";
import { projects } from "@/db/schema/projects";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { resetTestDb, testDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));

const actor = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("@/lib/permissions/ctx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/permissions/ctx")>()),
  getCtx: async () => actor.ctx,
}));

describe("project Reports page access", () => {
  let slug: string;
  let ownerId: string;
  let memberId: string;

  beforeEach(async () => {
    await resetTestDb();
    ownerId = (await createUser()).id;
    memberId = (await createUser()).id;
    const workspace = await createWorkspace({ ownerId });
    slug = workspace.slug;
    await createMembership({ workspaceId: workspace.id, userId: memberId, role: "member" });
    await createProject({ workspaceId: workspace.id, key: "OPEN" });
    const secret = await createProject({ workspaceId: workspace.id, key: "SECRET" });
    await testDb.update(projects).set({ restricted: true }).where(eq(projects.id, secret.id));
  });

  const open = async (userId: string | null, key: string) => {
    actor.ctx = userId ? await loadCtxForUser(userId) : null;
    return ProjectReportsPage({ params: Promise.resolve({ ws: slug, key }), searchParams: Promise.resolve({}) });
  };

  it("sends signed-out visitors to sign in", async () => {
    await expect(open(null, "OPEN")).rejects.toThrow("REDIRECT /login");
  });

  it("lets a member open a visible project but not a restricted or missing one", async () => {
    await expect(open(memberId, "OPEN")).resolves.toBeTruthy();
    await expect(open(memberId, "SECRET")).rejects.toThrow("NOT_FOUND");
    await expect(open(memberId, "NOPE")).rejects.toThrow("NOT_FOUND");
    await expect(open(ownerId, "SECRET")).resolves.toBeTruthy();
  });

  it("is not found for someone outside the workspace", async () => {
    const outsider = (await createUser()).id;
    await expect(open(outsider, "OPEN")).rejects.toThrow("NOT_FOUND");
  });
});
