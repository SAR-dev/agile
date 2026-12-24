import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DemoResetRefusedError, describeTarget, resetDemo } from "@/db/demo-reset";
import { db, pool } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { loginCodes, rateLimits, sessions, users } from "@/db/schema/identity";
import { tickets } from "@/db/schema/tickets";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { seed } from "@/db/seed";
import { SEED_IDS, seedId } from "@/db/seed-ids";
import { newSessionValues } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { createActiveUser, resetAuthDb } from "../auth/helpers";
import { resetTestDatabase } from "../factories/database";

const SEED_USER_IDS = [SEED_IDS.owner, SEED_IDS.member, SEED_IDS.viewer, SEED_IDS.admin].sort();

async function emptyDatabase() {
  await resetAuthDb(); // refuses anything but the test database
  await resetTestDatabase(pool);
}

describe("demo reset", () => {
  beforeEach(async () => {
    env.DEMO_MODE = true;
    await emptyDatabase();
  });
  afterEach(() => {
    env.DEMO_MODE = false;
  });

  it("refuses when DEMO_MODE is off and leaves the data alone", async () => {
    await seed("base");
    env.DEMO_MODE = false;
    await expect(resetDemo()).rejects.toBeInstanceOf(DemoResetRefusedError);
    expect(await db.select({ id: workspaces.id }).from(workspaces)).toHaveLength(1);
  });

  it("refuses a database that has users but none of the demo accounts", async () => {
    const { user } = await createActiveUser();
    await expect(resetDemo()).rejects.toBeInstanceOf(DemoResetRefusedError);
    expect(await db.select({ id: users.id }).from(users).where(eq(users.id, user.id))).toHaveLength(1);
  });

  it("restores the rich demo profile by default after visitor edits", async () => {
    await seed("demo");
    const lkFiveId = seedId("LK-5");
    await db.update(tickets).set({ title: "Edited by a visitor" }).where(eq(tickets.id, lkFiveId));
    await resetDemo();
    const [edited] = await db.select({ title: tickets.title }).from(tickets).where(eq(tickets.id, lkFiveId));
    expect(edited?.title).toBe("Contract stuck in 'agreed' state when the estimate changes");
    const projectKeys = (await db.execute<{ key: string }>(sql`select key from projects order by key`)).rows.map((row) => row.key);
    expect(projectKeys).toEqual(["ALT", "FOM", "KIKU", "LK"]);
  });

  it("restores the seeded state and removes everything visitors added", async () => {
    await seed("base");

    // What a demo day leaves behind: an edited ticket, a deleted comment, a renamed user, another
    // workspace with its own user, a session, a pending login code and a rate-limit counter.
    await db.update(tickets).set({ title: "Edited by a visitor" }).where(eq(tickets.id, SEED_IDS.story));
    await db.delete(comments).where(eq(comments.id, SEED_IDS.reply));
    await db.delete(comments).where(eq(comments.id, SEED_IDS.comment));
    await db.update(users).set({ name: "Renamed" }).where(eq(users.id, SEED_IDS.owner));
    const visitor = await createActiveUser();
    await db.insert(sessions).values(newSessionValues(SEED_IDS.owner).values);
    await db.insert(loginCodes).values({
      email: "owner@example.test",
      codeHash: "x",
      tokenHash: "y",
      expiresAt: new Date(Date.now() + 60_000),
    });
    await db.insert(rateLimits).values({ key: "login:ip:test", count: 3, windowStart: new Date() });

    await resetDemo("base");

    const ws = await db.select({ id: workspaces.id }).from(workspaces);
    expect(ws.map((row) => row.id)).toEqual([SEED_IDS.workspace]);
    const userRows = await db.select({ id: users.id, name: users.name }).from(users);
    expect(userRows.map((row) => row.id).sort()).toEqual(SEED_USER_IDS);
    expect(userRows.find((row) => row.id === SEED_IDS.owner)?.name).toBe("Demo Owner");
    expect(userRows.some((row) => row.id === visitor.user.id)).toBe(false);
    const [story] = await db.select({ title: tickets.title }).from(tickets).where(eq(tickets.id, SEED_IDS.story));
    expect(story?.title).toBe("Set up the demo workspace");
    expect(await db.select({ id: comments.id }).from(comments)).toHaveLength(2);
    expect(await db.select({ id: memberships.userId }).from(memberships)).toHaveLength(3);
    expect(await db.select().from(sessions)).toHaveLength(0);
    expect(await db.select().from(loginCodes)).toHaveLength(0);
    expect(await db.select().from(rateLimits)).toHaveLength(0);
  });

  it("can be run twice in a row and refills an empty database", async () => {
    await resetDemo("base"); // empty database: nothing to protect, so it just seeds
    await resetDemo("base");
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(4);
  });
});

describe("describeTarget", () => {
  it("keeps host, port and database, and drops credentials", () => {
    expect(describeTarget("postgres://postgres:secret@db.internal:55432/app")).toBe("db.internal:55432/app");
    expect(describeTarget("postgres://u:p@localhost/app")).toBe("localhost:5432/app");
  });
});
