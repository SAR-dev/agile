import { spawnSync } from "node:child_process";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { env } from "@/lib/env";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

function cliEnv(): NodeJS.ProcessEnv {
  // NODE_ENV=development keeps the CLI logger audible so failure reasons can be asserted.
  return { ...process.env, DATABASE_URL: env.TEST_DATABASE_URL, NODE_ENV: "development" };
}

function runCli(...args: string[]): string {
  const result = spawnSync("node", ["cli.js", ...args], {
    cwd: process.cwd(),
    env: cliEnv(),
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(result.stdout || result.stderr || `cli.js ${args[0]} exited ${result.status}`);
  return result.stdout;
}

/** Run the CLI expecting failure; returns combined output so the logged reason can be asserted. */
function runCliExpectFailure(...args: string[]): string {
  const result = spawnSync("node", ["cli.js", ...args], {
    cwd: process.cwd(),
    env: cliEnv(),
    encoding: "utf8",
  });
  expect(result.status).not.toBe(0);
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}

async function systemRole(email: string): Promise<string | undefined> {
  const [user] = await db.select({ systemRole: users.systemRole }).from(users).where(eq(users.email, email)).limit(1);
  return user?.systemRole;
}

async function auditActionsFor(userId: string): Promise<string[]> {
  const rows = await db
    .select({ action: adminAudit.action })
    .from(adminAudit)
    .where(and(eq(adminAudit.targetId, userId), eq(adminAudit.targetType, "user")));
  return rows.map((row) => row.action);
}

describe("cli promote-admin / demote-admin", () => {
  it("promotes a user to system admin and writes an audit row", async () => {
    const user = await createUser({ name: "Cli Admin" });

    runCli("promote-admin", "--email", user.email);

    expect(await systemRole(user.email)).toBe("admin");
    expect(await auditActionsFor(user.id)).toEqual(["admin:promote"]);
  });

  it("rejects promoting someone who already is a system admin", async () => {
    const user = await createUser({ name: "Cli Admin" });
    runCli("promote-admin", "--email", user.email);

    expect(runCliExpectFailure("promote-admin", "--email", user.email)).toMatch(/Already a system admin/);
    expect(await auditActionsFor(user.id)).toEqual(["admin:promote"]);
  });

  it("refuses to demote the last system admin but allows it once a second admin exists", async () => {
    const first = await createUser({ name: "First Admin" });
    const second = await createUser({ name: "Second Admin" });
    runCli("promote-admin", "--email", first.email);

    expect(runCliExpectFailure("demote-admin", "--email", first.email)).toMatch(/last system admin/);
    expect(await systemRole(first.email)).toBe("admin");

    runCli("promote-admin", "--email", second.email);
    runCli("demote-admin", "--email", first.email);

    expect(await systemRole(first.email)).toBe("user");
    expect(await auditActionsFor(first.id)).toEqual(["admin:promote", "admin:demote"]);
  });

  it("rejects unknown emails without writing anything", async () => {
    const missing = `nobody-${Date.now()}@example.test`;

    expect(runCliExpectFailure("promote-admin", "--email", missing)).toMatch(/No user with that email/);
    expect(await systemRole(missing)).toBeUndefined();
    const audits = await db.select({ id: adminAudit.id }).from(adminAudit);
    expect(audits).toHaveLength(0);
  });

  it("refuses to promote a user who still holds workspace memberships", async () => {
    const member = await createUser({ name: "Workspace Member" });
    await createWorkspace({ ownerId: member.id });

    expect(runCliExpectFailure("promote-admin", "--email", member.email)).toMatch(/memberships first/);
    expect(await systemRole(member.email)).toBe("user");
    expect(await auditActionsFor(member.id)).toHaveLength(0);
  });
});
