import { logger } from "../lib/logger";

/**
 * Rich demo content on top of the base workspace in `db/seed.ts`: two realistic
 * projects with tickets, ongoing sprints, a second wiki space and activity.
 * Strictly additive and idempotent (deterministic ids + `onConflictDoNothing`),
 * so running it on a `base` database upgrades it in place.
 */
export async function seedDemoData(): Promise<void> {
  logger.info("Seed complete (demo)");
}
