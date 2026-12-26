import { NextResponse } from "next/server";
import { pool } from "@/db/index";
import journal from "@/db/migrations/meta/_journal.json";
import { clientIp } from "@/lib/auth/http";
import { checkRateLimit, UNKNOWN_IP } from "@/lib/auth/rate-limit";
import { RateLimitError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { BUCKET, ensureBucket } from "@/lib/storage/s3";

/**
 * Readiness probe used by Compose and uptime checks: 200 only when the
 * database answers, every journal migration is applied, and the bucket
 * is reachable with valid credentials (ensureBucket creates BUCKET on
 * first boot, so fresh stores become ready on the first probe). Worker liveness is
 * probed separately by its own Compose healthcheck (heartbeat file), so
 * a dead worker does not flap the app.
 */
async function checkDatabase(): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

async function checkMigrations(): Promise<boolean> {
  try {
    const result = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations");
    return (result.rows[0]?.n ?? 0) >= journal.entries.length;
  } catch {
    return false;
  }
}

async function checkStorage(): Promise<boolean> {
  try {
    // Idempotent on stores that already have the bucket; creates it on fresh
    // ones (CI mock smoke, new Compose stacks) so readiness is self-healing.
    await Promise.race([
      ensureBucket(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("storage check timed out")), 2_500).unref?.()),
    ]);
    return true;
  } catch (error) {
    logger.warn({ err: error, bucket: BUCKET }, "health storage check failed");
    return false;
  }
}

/**
 * Throttle public probes, but fail open on a rate-limit backend error: an
 * unreachable database must produce the 503 checks below, never a 500.
 */
async function healthRateLimit(request: Request): Promise<NextResponse | null> {
  const ip = clientIp(request);
  if (ip === UNKNOWN_IP) return null;
  try {
    await checkRateLimit(`health:${ip}`, 60, 60_000);
    return null;
  } catch (error) {
    if (error instanceof RateLimitError) {
      return NextResponse.json({ status: "rate_limited" }, { status: 429, headers: { "Cache-Control": "no-store" } });
    }
    return null;
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const limited = await healthRateLimit(request);
  if (limited) return limited;
  const [database, migrations, storage] = await Promise.all([checkDatabase(), checkMigrations(), checkStorage()]);
  const checks = { database, migrations, storage };
  const ready = database && migrations && storage;
  return NextResponse.json(
    { status: ready ? "ok" : "unavailable", checks },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
