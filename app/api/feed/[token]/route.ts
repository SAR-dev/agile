import { getFeedCalendar, resolveFeedUserId } from "@/lib/feeds/service";

/**
 * Public personal calendar feed (D7): the token in the path is the only
 * credential (hashed at rest, rotatable in account settings). Accepts both
 * `/api/feed/<token>` and the subscription-friendly `/api/feed/<token>.ics`.
 * Unknown tokens 404 without revealing anything.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.endsWith(".ics") ? raw.slice(0, -4) : raw;
  const userId = await resolveFeedUserId(token);
  if (!userId) return new Response("Not found", { status: 404 });
  const body = await getFeedCalendar(userId);
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="agile-calendar.ics"',
      "cache-control": "private, max-age=300",
    },
  });
}
