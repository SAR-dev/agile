import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { now } from "@/lib/time";

/**
 * Existing account for an email; with --create-users, a deactivated
 * placeholder account with a membership (decision D2); otherwise the operator.
 */
export async function resolveAuthor(
  email: string | undefined,
  displayName: string,
  fallbackId: string,
  options: { createUsers: boolean; workspaceId: string },
): Promise<string> {
  const normalised = email?.trim().toLowerCase();
  if (!normalised) return fallbackId;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalised)).limit(1);
  if (user) return user.id;
  if (!options.createUsers) return fallbackId;

  const [created] = await db
    .insert(users)
    .values({ email: normalised, name: displayName.slice(0, 80) || "Imported user", deactivatedAt: now() })
    .onConflictDoNothing()
    .returning({ id: users.id });
  const id = created?.id ?? (await db.select({ id: users.id }).from(users).where(eq(users.email, normalised)).limit(1))[0]?.id;
  if (!id) return fallbackId;
  await db
    .insert(memberships)
    .values({ workspaceId: options.workspaceId, userId: id, role: "member", joinedAt: now() })
    .onConflictDoNothing();
  return id;
}
