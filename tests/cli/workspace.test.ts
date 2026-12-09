import { execFileSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { invites, workspaces } from "@/db/schema/workspaces";
import { env } from "@/lib/env";
import { resetTestDb } from "../factories/test-db";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

describe("cli create-workspace", () => {
  it("records the owner as creator and inviter", async () => {
    const email = `cli-owner-${Date.now()}@example.test`;
    execFileSync("node", ["cli.js", "create-workspace", "--name", "CLI Workspace", "--owner-email", email, "--owner-name", "CLI Owner"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: env.TEST_DATABASE_URL,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "11025",
      },
      encoding: "utf8",
    });

    const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, "cli-workspace")).limit(1);
    const [owner] = await db.select({ id: invites.invitedBy }).from(invites).where(eq(invites.email, email)).limit(1);
    expect(workspace?.createdBy).toBeTruthy();
    expect(owner?.id).toBe(workspace?.createdBy);
  });
});
