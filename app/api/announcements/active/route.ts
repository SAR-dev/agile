import { and, desc, eq, gt, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db/index";
import { announcements } from "@/db/schema/announcements";
import { getCtx } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";

export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return Response.json({ announcement: null });
  const [row] = await db
    .select()
    .from(announcements)
    .where(
      and(
        eq(announcements.active, true),
        lte(announcements.startsAt, now()),
        or(isNull(announcements.endsAt), gt(announcements.endsAt, now())),
      ),
    )
    .orderBy(desc(announcements.createdAt))
    .limit(1);
  return Response.json({
    announcement: row ? { message: row.message, kind: row.kind } : null,
  });
}
