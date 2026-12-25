import { sql } from "drizzle-orm";
import type { Tx } from "@/lib/tickets/types";

/** Serializes role and restriction changes per project, so the last-lead check cannot race. */
export async function lockProjectMembers(tx: Tx, projectId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`project-members:${projectId}`}))`);
}
