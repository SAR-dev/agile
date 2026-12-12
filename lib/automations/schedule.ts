import { and, eq, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules, automationRuns } from "@/db/schema/api";
import { projects as P, issueTemplates as T } from "@/db/schema/projects";
import { ValidationError } from "@/lib/errors";
import { createIssueFromTemplate } from "@/lib/issues/create";
import { logger } from "@/lib/logger";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { computeNextRuns, type ScheduleValue } from "@/lib/wave0";
import type { Condition } from "./evaluate";

/**
 * Recurring-issue schedules (B4): a `schedule` trigger rule carries its
 * cadence in a `{ field: "schedule", op: "eq", value: ScheduleValue }`
 * condition (the same special-condition pattern the due scan uses for
 * `dueWithinDays`) and `create_from_template` actions. The worker scans
 * hourly; each due run date is *claimed* by advancing `next_run_at` before
 * creating, so concurrent scans cannot double-create and a missed date
 * creates one catch-up issue per missed date (capped per scan).
 */
export const SCHEDULE_CONDITION_FIELD = "schedule";
export const SCHEDULE_CATCHUP_CAP = 10;

const CADENCES = ["daily", "weekly", "monthly"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validates/normalizes an untrusted schedule payload into a `ScheduleValue`. */
export function parseSchedule(raw: unknown): ScheduleValue {
  if (!isRecord(raw)) throw new ValidationError("Schedule must be an object", { schedule: "invalid" });
  const cadence = raw.cadence;
  if (!(CADENCES as readonly unknown[]).includes(cadence)) {
    throw new ValidationError("Schedule cadence must be daily, weekly or monthly", { schedule: "invalid" });
  }
  const startDate = typeof raw.startDate === "string" ? raw.startDate : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || Number.isNaN(Date.parse(`${startDate}T00:00:00Z`))) {
    throw new ValidationError("Schedule start date must be an ISO date", { schedule: "invalid" });
  }
  const monthDay = raw.monthDay === undefined ? 1 : Number(raw.monthDay);
  if (!Number.isInteger(monthDay) || monthDay < 1 || monthDay > 31) {
    throw new ValidationError("Schedule month day must be between 1 and 31", { schedule: "invalid" });
  }
  const weekdaysRaw = Array.isArray(raw.weekdays) ? raw.weekdays : [];
  const weekdays = [...new Set(weekdaysRaw.map(Number))]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
  if (cadence === "weekly" && weekdays.length === 0) {
    throw new ValidationError("A weekly schedule needs at least one weekday", { schedule: "invalid" });
  }
  return { cadence: cadence as ScheduleValue["cadence"], weekdays, monthDay, startDate };
}

/** The schedule carried by a rule's conditions, or null when it has none. */
export function scheduleFromConditions(conditions: Condition[]): ScheduleValue | null {
  const found = conditions.find((condition) => condition.field === SCHEDULE_CONDITION_FIELD);
  return found ? parseSchedule(found.value) : null;
}

/** First run date (UTC midnight) on or after `from`; null when none exists in range. */
export function firstRunOnOrAfter(schedule: ScheduleValue, from: Date): Date | null {
  return computeNextRuns(schedule, from, 1)[0] ?? null;
}

/** First run date strictly after `after` (run dates are UTC midnights, so +1 day is safe). */
export function nextRunAfter(schedule: ScheduleValue, after: Date): Date | null {
  return firstRunOnOrAfter(schedule, new Date(after.getTime() + 86_400_000));
}

function startOfTomorrowUtc(from: Date): Date {
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + 1));
  return day;
}

type RuleRow = typeof automationRules.$inferSelect;

/** Run-log row for a scheduled creation (A11b), mirroring the engine recorder. */
async function recordScheduleRun(
  rule: RuleRow,
  issueId: string | null,
  issueKey: string | null,
  outcomes: { type: string; ok: boolean; error?: string }[],
) {
  try {
    const succeeded = outcomes.filter((outcome) => outcome.ok).length;
    await db.insert(automationRuns).values({
      workspaceId: rule.workspaceId,
      ruleId: rule.id,
      ruleName: rule.name,
      trigger: "schedule",
      issueId,
      issueKey,
      status: succeeded === outcomes.length ? "succeeded" : succeeded === 0 ? "failed" : "partial",
      detail: { actions: outcomes },
    });
  } catch (error) {
    logger.error({ err: error, ruleId: rule.id }, "schedule run log write failed");
  }
}

/** Runs due schedule rules up to `asOf` (worker → /api/jobs/automation-schedule). Returns created-issue count. */
export async function scanScheduledRules(asOf = now()): Promise<{ fired: number }> {
  const horizon = startOfTomorrowUtc(asOf);
  const rules = await db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.trigger, "schedule"),
        eq(automationRules.enabled, true),
        isNotNull(automationRules.nextRunAt),
        lt(automationRules.nextRunAt, horizon),
      ),
    );
  let fired = 0;
  for (const rule of rules) {
    try {
      const schedule = (() => {
        try {
          return scheduleFromConditions(rule.conditions as Condition[]);
        } catch {
          return null;
        }
      })();
      if (!schedule) {
        logger.error({ ruleId: rule.id }, "schedule rule has no valid schedule condition; skipping");
        continue;
      }
      const ownerCtx = await loadCtxForUser(rule.createdBy);
      if (!ownerCtx.memberships.has(rule.workspaceId)) {
        logger.error({ ruleId: rule.id }, "schedule rule creator is no longer a workspace member; skipping");
        continue;
      }
      let due = rule.nextRunAt;
      for (let step = 0; due && due < horizon && step < SCHEDULE_CATCHUP_CAP; step += 1) {
        const upcoming = nextRunAfter(schedule, due);
        // Claim first: advance next_run_at atomically (a second scan loses the race).
        const [claimed] = await db
          .update(automationRules)
          .set({ lastRunAt: now(), nextRunAt: upcoming })
          .where(and(eq(automationRules.id, rule.id), eq(automationRules.nextRunAt, due), eq(automationRules.enabled, true)))
          .returning({ id: automationRules.id });
        if (!claimed) break;
        for (const action of rule.actions as { type: string; templateId?: unknown }[]) {
          if (action.type !== "create_from_template" || typeof action.templateId !== "string") continue;
          try {
            const [template] = await db
              .select({ projectKey: P.key })
              .from(T)
              .innerJoin(P, eq(P.id, T.projectId))
              .where(eq(T.id, action.templateId))
              .limit(1);
            if (!template) {
              logger.error(
                { ruleId: rule.id, templateId: action.templateId },
                "schedule rule template no longer exists; occurrence skipped",
              );
              continue;
            }
            const created = await createIssueFromTemplate(ownerCtx, rule.workspaceId, template.projectKey, action.templateId);
            fired += 1;
            await recordScheduleRun(rule, created.id, created.key, [{ type: "create_from_template", ok: true }]);
          } catch (error) {
            logger.error(
              { err: error, ruleId: rule.id, templateId: action.templateId },
              "scheduled issue creation failed; occurrence skipped",
            );
            await recordScheduleRun(rule, null, null, [
              { type: "create_from_template", ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "failed" },
            ]);
          }
        }
        due = upcoming;
        if (!due) break;
      }
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id }, "schedule scan failed for rule");
    }
  }
  return { fired };
}

export type { RuleRow as ScheduleRuleRow };
