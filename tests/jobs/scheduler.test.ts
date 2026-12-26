import PgBoss from "pg-boss";
import { describe, expect, it } from "vitest";
import { env } from "@/lib/env";

// pg-boss 10 is patched to use cron-parser 5 (patches/pg-boss@10.4.2.patch).
// Nothing else calls the real scheduler, so a lost patch would only show in the worker.
describe("pg-boss cron scheduling", () => {
  it("accepts a schedule, queues it when due and rejects a bad expression", async () => {
    const boss = new PgBoss({ connectionString: env.TEST_DATABASE_URL, schema: "pgboss_scheduler_test" });
    await boss.start();
    try {
      await boss.createQueue("tick");
      await boss.schedule("tick", "* * * * *", {}, { tz: "UTC" });
      expect((await boss.getSchedules()).map((schedule) => schedule.name)).toContain("tick");
      await expect(boss.schedule("tick", "not a cron", {}, { tz: "UTC" })).rejects.toThrow();

      // The same check the worker's timer runs.
      const { default: Timekeeper } = await import("pg-boss/src/timekeeper.js" as string);
      expect(Timekeeper.prototype.shouldSendIt.call({ clockSkew: 0 }, "* * * * *", "UTC")).toBe(true);
    } finally {
      await boss.stop({ graceful: false, wait: true });
    }
  });
});
