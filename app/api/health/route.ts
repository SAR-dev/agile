import { NextResponse } from "next/server";
import { pool } from "@/db/index";
import { logger } from "@/lib/logger";

/** Liveness + database readability probe used by Compose and uptime checks. */
export async function GET(): Promise<NextResponse> {
  try {
    await pool.query("SELECT 1");
    return NextResponse.json({ status: "ok" }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logger.error({ err: error }, "health check failed");
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
