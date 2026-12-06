import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { memberships } from "@/db/schema/workspaces";
import { getSession } from "@/lib/auth/session";
import type { Ctx, WorkspaceRole } from "./can";

/** Loads the session and the user's memberships once per request. */
export async function getCtx(): Promise<Ctx | null> {
  const session = await getSession();
  if (!session || session.mfaPending) return null;

  const rows = await db
    .select({ workspaceId: memberships.workspaceId, role: memberships.role })
    .from(memberships)
    .where(eq(memberships.userId, session.userId));

  const map = new Map<string, WorkspaceRole>();
  for (const row of rows) {
    if (row.role === "owner" || row.role === "member") {
      map.set(row.workspaceId, row.role);
    }
  }
  return { userId: session.userId, memberships: map };
}
