import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { createProjectSchema, updateProjectSchema } from "@/lib/projects/schemas";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

beforeEach(async () => {
  await resetTestDb();
});

describe("project name 15-character limit", () => {
  it("accepts 15 characters and rejects 16 in the schemas", () => {
    const base = { workspaceId: crypto.randomUUID(), key: "ENG" };
    expect(createProjectSchema.safeParse({ ...base, name: "123456789012345" }).success).toBe(true);
    expect(createProjectSchema.safeParse({ ...base, name: "1234567890123456" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ ...base, name: "1234567890123456" }).success).toBe(false);
  });

  it("enforces the limit in the database even on raw SQL writes", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });

    const tooLong = await db
      .update(projects)
      .set({ name: sql`'1234567890123456'` })
      .where(eq(projects.id, project.id))
      .then(
        () => "accepted",
        (error: { cause?: Error; message: string }) => error.cause?.message ?? error.message,
      );
    expect(tooLong).toContain("projects_name_length_check");

    const ok = await db.update(projects).set({ name: "123456789012345" }).where(eq(projects.id, project.id)).returning();
    expect(ok[0]?.name).toBe("123456789012345");
  });
});
