import { sql } from "drizzle-orm";
import pg from "pg";
import { db } from "@/db/index";
import { sessionDatabaseUrl } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Realtime fan-out for the notifications SSE stream (B2), carried over
 * Postgres LISTEN/NOTIFY: `notifyUser` publishes, any app process holding an
 * open stream forwards to that user's subscribers. (An in-process emitter
 * would not cross Next's per-route bundles.) Payloads carry ids only —
 * clients refetch through authorized actions. Delivery is best-effort: the
 * bell also poll-refetches, so a missed ping never loses a notification.
 */

export type NotificationStreamEvent = {
  id: string;
  workspaceId: string;
  type: string;
  createdAt: string;
};

const CHANNEL = "agile_notifications";
type Subscriber = (event: NotificationStreamEvent) => void;

const subscribers = new Map<string, Set<Subscriber>>();

export function subscribeNotifications(userId: string, subscriber: Subscriber): () => void {
  const set = subscribers.get(userId) ?? new Set<Subscriber>();
  set.add(subscriber);
  subscribers.set(userId, set);
  return () => {
    set.delete(subscriber);
    if (set.size === 0) subscribers.delete(userId);
  };
}

export function notificationStreamSubscribers(userId: string): number {
  return subscribers.get(userId)?.size ?? 0;
}

function dispatch(userId: string, event: NotificationStreamEvent): void {
  const set = subscribers.get(userId);
  if (!set) return;
  for (const subscriber of set) {
    try {
      subscriber(event);
    } catch {
      // A broken stream must never fail notification creation.
    }
  }
}

let listenerPromise: Promise<void> | null = null;

/** Opens the LISTEN connection (once per process); safe to call on every stream. */
export function ensureNotificationListener(): Promise<void> {
  if (!listenerPromise) {
    listenerPromise = (async () => {
      // LISTEN needs a session-mode connection; transaction-mode poolers
      // (Neon/Supabase pooled URLs) cannot hold one — use the direct URL.
      const client = new pg.Client({ connectionString: sessionDatabaseUrl });
      client.on("notification", (message) => {
        if (!message.payload) return;
        try {
          const parsed = JSON.parse(message.payload) as { userId?: unknown } & NotificationStreamEvent;
          if (typeof parsed.userId === "string") {
            const { userId, ...event } = parsed;
            dispatch(userId, event);
          }
        } catch {
          // Malformed payload: ignore (clients poll-refetch anyway).
        }
      });
      client.on("error", (error) => {
        logger.warn({ err: error }, "notification listener connection lost");
        listenerPromise = null;
      });
      await client.connect();
      await client.query(`LISTEN "${CHANNEL}"`);
    })();
    listenerPromise.catch(() => {
      listenerPromise = null;
    });
  }
  return listenerPromise;
}

/** Broadcasts one created notification to every app process holding that user's stream. */
export async function publishNotification(userId: string, event: NotificationStreamEvent): Promise<void> {
  try {
    await db.execute(sql`SELECT pg_notify(${CHANNEL}, ${JSON.stringify({ userId, ...event })})`);
  } catch (error) {
    logger.warn({ err: error, userId }, "could not publish notification stream event");
  }
}
