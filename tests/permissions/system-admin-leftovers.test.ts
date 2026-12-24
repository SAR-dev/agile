import { spawnSync } from "node:child_process";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { memberships } from "@/db/schema/workspaces";
import { actorProblem } from "@/lib/automations/actor";
import { env } from "@/lib/env";
import { notifyUser } from "@/lib/notifications/bus";
import { resetTestDb, testDb, testPool } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

function cli(...args: string[]) {
  const result = spawnSync("node", ["cli.js", ...args], {
    env: { ...process.env, DATABASE_URL: env.TEST_DATABASE_URL, NODE_ENV: "development" },
    encoding: "utf8",
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

/** A row the triggers would refuse today, as left by an older release or a restored backup. */
async function makeLeftoverAdmin(userId: string) {
  // Session-local: disabling a trigger with ALTER TABLE would affect other
  // test files running concurrently against the same test database.
  await testDb.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL session_replication_role = replica`);
    await tx.update(users).set({ systemRole: "admin" }).where(eq(users.id, userId));
  });
}

describe("system admin leftovers", () => {
  it("refuses a membership inserted while the user is being promoted", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id, name: "Acme" });
    const user = await createUser({ name: "Racer" });
    const promotion = await testPool.connect();
    try {
      await promotion.query("BEGIN");
      await promotion.query("UPDATE users SET system_role = 'admin' WHERE id = $1", [user.id]);
      const insert = testPool
        .query("INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, 'member')", [workspace.id, user.id])
        .then(
          () => "inserted",
          (error: { code?: string }) => error.code,
        );
      await new Promise((resolve) => setTimeout(resolve, 300));
      await promotion.query("COMMIT");
      expect(await insert).toBe("23514");
    } finally {
      promotion.release();
    }
  });

  it("does not run automations as an admin with a leftover membership", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id, name: "Acme" });
    await makeLeftoverAdmin(owner.id);
    expect(await actorProblem(workspace.id, owner.id, null)).toBe("actor_left");
  });

  it("sends an admin with a leftover membership no notifications", async () => {
    const owner = await createUser({ name: "Owner" });
    const actor = await createUser({ name: "Actor" });
    const workspace = await createWorkspace({ ownerId: owner.id, name: "Acme" });
    await makeLeftoverAdmin(owner.id);

    await notifyUser({ userId: owner.id, workspaceId: workspace.id, actorId: actor.id, type: "mentioned" });

    expect(await testDb.select().from(notifications).where(eq(notifications.userId, owner.id))).toEqual([]);
  });

  it("cleans up through the CLI without orphaning a workspace", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id, name: "Acme" });
    await makeLeftoverAdmin(owner.id);

    expect(cli("admin-memberships").output).toContain("run set-owner first");
    const refused = cli("remove-admin-memberships", "--email", owner.email);
    expect(refused.status).not.toBe(0);
    expect(refused.output).toContain(workspace.slug);

    expect(cli("set-owner", "--workspace", workspace.slug, "--email", "second@example.test", "--name", "Second").status).toBe(0);
    expect(cli("remove-admin-memberships", "--email", owner.email).status).toBe(0);
    expect(await testDb.select().from(memberships).where(eq(memberships.userId, owner.id))).toEqual([]);
    expect(cli("admin-memberships").output).toContain("No system admin");
  });
});
