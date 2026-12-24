import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { attachments } from "@/db/schema/attachments";
import { users } from "@/db/schema/identity";
import { tickets } from "@/db/schema/tickets";
import { workspaces } from "@/db/schema/workspaces";
import { env } from "@/lib/env";

export type SystemHealth = {
  database: "ok" | "down";
  latencyMs: number;
  storageReachable: boolean;
  jobs: { name: string; state: string; count: number }[];
  /** Why the queue read failed (pg-boss schema absent, etc.), instead of a silent empty list. */
  jobsError: string | null;
  counts: { users: number; workspaces: number; tickets: number };
  storageBytes: number;
  lastAdminAction: string | null;
};

export async function getSystemHealth(): Promise<SystemHealth> {
  const started = Date.now();
  let database: "ok" | "down" = "ok";
  try {
    await db.execute(sql`select 1`);
  } catch {
    database = "down";
  }
  const latencyMs = Date.now() - started;

  const [userCount, workspaceCount, ticketCount, byteSum, lastAction] = await Promise.all([
    db.select({ n: count() }).from(users),
    db.select({ n: count() }).from(workspaces),
    db.select({ n: count() }).from(tickets).where(isNull(tickets.deletedAt)),
    db
      .select({ n: sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)` })
      .from(attachments)
      .where(and(eq(attachments.status, "ready"), isNull(attachments.deletedAt))),
    db.select({ action: adminAudit.action }).from(adminAudit).orderBy(desc(adminAudit.createdAt)).limit(1),
  ]);

  let jobs: { name: string; state: string; count: number }[] = [];
  let jobsError: string | null = null;
  try {
    const rows = await db.execute(
      sql`select name, state::text as state, count(*)::int as n from pgboss.job group by name, state order by name, state`,
    );
    jobs = rows.rows.map((row) => ({ name: String(row.name), state: String(row.state), count: Number(row.n) }));
  } catch (error) {
    jobsError = error instanceof Error ? error.message : "job queue read failed";
  }

  let storageReachable = false;
  try {
    const response = await fetch(`${env.RUSTFS_ENDPOINT}/minio/health/live`, { signal: AbortSignal.timeout(2000) });
    storageReachable = response.ok;
  } catch {
    storageReachable = false;
  }

  return {
    database,
    latencyMs,
    storageReachable,
    jobs,
    jobsError,
    counts: {
      users: Number(userCount[0]?.n ?? 0),
      workspaces: Number(workspaceCount[0]?.n ?? 0),
      tickets: Number(ticketCount[0]?.n ?? 0),
    },
    storageBytes: Number(byteSum[0]?.n ?? 0),
    lastAdminAction: lastAction[0]?.action ?? null,
  };
}
