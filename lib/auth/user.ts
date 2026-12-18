import { and, eq, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  avatarKey: string | null;
  oidcSubject: string | null;
  totpEnabled: boolean;
  totpSecretEnc: string | null;
  totpLastUsedStep: number | null;
  systemRole: "user" | "admin";
  deactivatedAt: Date | null;
};

const columns = {
  id: users.id,
  email: users.email,
  name: users.name,
  avatarKey: users.avatarKey,
  oidcSubject: users.oidcSubject,
  totpEnabled: users.totpEnabled,
  totpSecretEnc: users.totpSecretEnc,
  totpLastUsedStep: users.totpLastUsedStep,
  systemRole: users.systemRole,
  deactivatedAt: users.deactivatedAt,
};

export async function findUserByEmail(email: string): Promise<AuthUser | null> {
  const [user] = await db.select(columns).from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return user ?? null;
}

export async function findUserById(id: string): Promise<AuthUser | null> {
  const [user] = await db.select(columns).from(users).where(eq(users.id, id)).limit(1);
  return user ?? null;
}

/** A registered, active user with a membership, or a system admin without one, can log in. */
export async function findLoginUserByEmail(email: string): Promise<AuthUser | null> {
  const normalized = email.toLowerCase();
  const [row] = await db
    .select({ user: columns })
    .from(users)
    .leftJoin(memberships, eq(memberships.userId, users.id))
    .where(and(eq(users.email, normalized), isNull(users.deactivatedAt), or(eq(users.systemRole, "admin"), isNotNull(memberships.userId))))
    .limit(1);
  return row?.user ?? null;
}

/** The user's configured timezone (userSettings), validated, UTC when unset/invalid. */
export async function getUserTimeZone(userId: string): Promise<string> {
  const [row] = await db.select({ timezone: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  const timezone = row?.timezone ?? "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return timezone;
  } catch {
    return "UTC";
  }
}
