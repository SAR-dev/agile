import PgBoss from "pg-boss";
import { sessionDatabaseUrl } from "@/lib/env";

/**
 * The app process's single pg-boss client, started lazily once and shared
 * by every enqueue (notifications, webhooks). Previously each producer
 * module kept its own instance and called start() per enqueue.
 */
let starting: Promise<PgBoss> | null = null;

async function startedBoss(): Promise<PgBoss> {
  starting ??= (async () => {
    const boss = new PgBoss(sessionDatabaseUrl);
    await boss.start();
    return boss;
  })();
  try {
    return await starting;
  } catch (error) {
    starting = null;
    throw error;
  }
}

/** Queues one job on the shared boss instance. */
export async function sendJob(queue: string, data: object, options?: Parameters<PgBoss["send"]>[2]): Promise<string | null> {
  const boss = await startedBoss();
  return options ? boss.send(queue, data, options) : boss.send(queue, data);
}
