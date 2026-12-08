import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships } from "@/db/schema/workspaces";
import { getSession } from "@/lib/auth/session";
import type { Ctx, WorkspaceRole } from "./can";

/** Loads the session and the user's memberships once per request. */
export async function getCtx(): Promise<Ctx | null> {
  const session = await getSession();
  if (!session || session.mfaPending) return null;

  const [rows, account] = await Promise.all([
    db
      .select({ workspaceId: memberships.workspaceId, role: memberships.role })
      .from(memberships)
      .where(eq(memberships.userId, session.userId)),
    db.select({ systemRole: users.systemRole }).from(users).where(eq(users.id, session.userId)).limit(1),
  ]);

  const map = new Map<string, WorkspaceRole>();
  for (const row of rows) {
    if (row.role === "owner" || row.role === "member") {
      map.set(row.workspaceId, row.role);
    }
  }
  return { userId: session.userId, memberships: map, systemRole: account[0]?.systemRole ?? "user" };
}
