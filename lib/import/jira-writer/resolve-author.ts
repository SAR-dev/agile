import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { now } from "@/lib/time";

/**
 * Existing account for an email; with --create-users, a deactivated
 * placeholder account with a membership (decision D2); otherwise the operator.
 * A system admin keeps no membership — their system role governs only /admin
 * (docs/decisions.md) — so the import records their authorship alone.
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
  let id = created?.id;
  if (!id) {
    // The insert lost a race with an existing account: re-read it and check
    // its role before granting a membership.
    const [existing] = await db
      .select({ id: users.id, systemRole: users.systemRole })
      .from(users)
      .where(eq(users.email, normalised))
      .limit(1);
    if (!existing) return fallbackId;
    if (existing.systemRole === "admin") return existing.id;
    id = existing.id;
  }
  await db
    .insert(memberships)
    .values({ workspaceId: options.workspaceId, userId: id, role: "member", joinedAt: now() })
    .onConflictDoNothing();
  return id;
}
