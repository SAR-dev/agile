import { ensureNotificationListener, subscribeNotifications } from "@/lib/notifications/realtime";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Long-lived stream: cap the function so serverless platforms reclaim it
 * periodically (EventSource reconnects; the bell also poll-refetches).
 */
export const maxDuration = 60;

/**
 * Per-user realtime notification stream (B2): Server-Sent Events carrying
 * only "something changed for you" pings — clients refetch through the
 * authorized server actions, so stream payloads never contain content.
 * Heartbeat comments keep proxies from closing idle connections.
 */
export async function GET(request: Request) {
  const ctx = await getCtx();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
  await ensureNotificationListener().catch(() => undefined);

  const encoder = new TextEncoder();
  let closed = false;
  let unsubscribe: () => void = () => undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      unsubscribe = subscribeNotifications(ctx.userId, (event) => {
        send(`event: notification\ndata: ${JSON.stringify(event)}\n\n`);
      });
      send(": connected\n\n");
      heartbeat = setInterval(() => send(": ping\n\n"), 25_000);
      request.signal.addEventListener("abort", () => {
        closed = true;
        unsubscribe();
        if (heartbeat) clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Already closed by the runtime.
        }
      });
    },
    cancel() {
      closed = true;
      unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
