import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/index";
import { loginCodes, recoveryCodes, sessions, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { codeHash, newToken, recoveryHash, sha256Hex } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { now } from "@/lib/time";

/** Refuses to truncate anything but the dedicated test database. */
export async function resetAuthDb(): Promise<void> {
  const expected = new URL(env.TEST_DATABASE_URL).pathname.slice(1);
  const result = await db.execute(sql`SELECT current_database() AS name`);
  if (result.rows[0]?.name !== expected) throw new Error(`Refusing to reset ${String(result.rows[0]?.name)}`);
  await db.execute(
    sql`TRUNCATE TABLE login_codes, recovery_codes, rate_limits, sessions, invites, memberships, workspaces, users RESTART IDENTITY CASCADE`,
  );
}

export function randomEmail(prefix = "user"): string {
  return `${prefix}-${randomBytes(5).toString("hex")}@example.test`;
}

export async function createActiveUser(email = randomEmail()) {
  const [user] = await db.insert(users).values({ email, name: "Test User" }).returning();
  if (!user) throw new Error("Could not create user");
  const [workspace] = await db
    .insert(workspaces)
    .values({ slug: `ws-${randomBytes(5).toString("hex")}`, name: "Test Workspace", createdBy: user.id })
    .returning();
  if (!workspace) throw new Error("Could not create workspace");
  await db.insert(memberships).values({ workspaceId: workspace.id, userId: user.id, role: "owner", joinedAt: now() });
  return { user, workspace };
}

export async function insertLoginCode(
  email: string,
  code: string,
  options: { ttlMs?: number; createdAt?: Date; usedAt?: Date | null; attempts?: number } = {},
) {
  const token = newToken();
  const [row] = await db
    .insert(loginCodes)
    .values({
      email,
      codeHash: codeHash(email, code),
      tokenHash: sha256Hex(token),
      expiresAt: new Date(now().getTime() + (options.ttlMs ?? 10 * 60 * 1000)),
      createdAt: options.createdAt ?? now(),
      usedAt: options.usedAt ?? null,
      attempts: options.attempts ?? 0,
    })
    .returning();
  if (!row) throw new Error("Could not create login code");
  return { row, token };
}

export async function insertSession(
  userId: string,
  opts: { token?: string; mfaPending?: boolean; ttlMs?: number; revokedAt?: Date | null } = {},
) {
  const token = opts.token ?? newToken();
  const [row] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash: sha256Hex(token),
      mfaPending: opts.mfaPending ?? false,
      expiresAt: new Date(now().getTime() + (opts.ttlMs ?? 30 * 24 * 60 * 60 * 1000)),
      revokedAt: opts.revokedAt ?? null,
    })
    .returning();
  if (!row) throw new Error("Could not create session");
  return { token, row };
}

export async function insertInvite(
  workspaceId: string,
  invitedBy: string,
  token: string,
  options: {
    email?: string;
    role?: "owner" | "member";
    ttlMs?: number;
    acceptedAt?: Date | null;
    revokedAt?: Date | null;
    setup?: boolean;
  } = {},
) {
  const [row] = await db
    .insert(invites)
    .values({
      workspaceId,
      invitedBy,
      email: options.email ?? randomEmail("invite"),
      role: options.role,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(now().getTime() + (options.ttlMs ?? 7 * 24 * 60 * 60 * 1000)),
      acceptedAt: options.acceptedAt ?? null,
      revokedAt: options.revokedAt ?? null,
      setup: options.setup ?? false,
    })
    .returning();
  if (!row) throw new Error("Could not create invite");
  return row;
}

export async function insertRecoveryCode(userId: string, code: string, usedAt: Date | null = null) {
  const [row] = await db
    .insert(recoveryCodes)
    .values({ userId, codeHash: recoveryHash(userId, code), usedAt })
    .returning();
  if (!row) throw new Error("Could not create recovery code");
  return row;
}
