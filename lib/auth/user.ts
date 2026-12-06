import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  totpEnabled: boolean;
  totpSecretEnc: string | null;
  totpLastUsedStep: number | null;
  deactivatedAt: Date | null;
};

const columns = {
  id: users.id,
  email: users.email,
  name: users.name,
  totpEnabled: users.totpEnabled,
  totpSecretEnc: users.totpSecretEnc,
  totpLastUsedStep: users.totpLastUsedStep,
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

/** Login is only possible for a registered, active user with at least one membership. */
export async function findLoginUserByEmail(email: string): Promise<AuthUser | null> {
  const normalized = email.toLowerCase();
  const [user] = await db
    .select(columns)
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .where(and(eq(users.email, normalized), isNull(users.deactivatedAt)))
    .limit(1);
  return user ?? null;
}
