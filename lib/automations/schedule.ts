import { and, eq, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { projects as P, ticketTemplates as T } from "@/db/schema/projects";
import { ValidationError } from "@/lib/errors";
import { isRecord } from "@/lib/guards";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { computeNextRuns, type ScheduleValue } from "@/lib/schedule";
import { createTicketFromTemplate } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { now } from "@/lib/time";
import { checkActor } from "./actor";
import { executeRuleActions } from "./engine";
import type { Condition } from "./evaluate";
import { recordAutomationRun } from "./record";
import { selectScheduledTickets } from "./scheduled-tickets";
import { type ConditionEntry, isGroup, MAX_FOR_EACH_TICKETS } from "./tree";

/**
 * Schedules (B4): a `schedule` trigger rule carries its
 * cadence in a `{ field: "schedule", op: "eq", value: ScheduleValue }`
 * condition (the same special-condition pattern the due scan uses for
 * `dueWithinDays`). With `create_from_template` actions it creates tickets;
 * otherwise its other conditions select existing tickets to act on. The worker
 * scans hourly; each due run date is *claimed* by advancing `next_run_at`
 * first, so concurrent scans cannot run it twice. Missed dates create one
 * catch-up ticket each (capped per scan); rules on existing tickets run once.
 */
export const SCHEDULE_CONDITION_FIELD = "schedule";
export const SCHEDULE_CATCHUP_CAP = 10;

const CADENCES = ["daily", "weekly", "monthly"] as const;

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
export function scheduleFromConditions(conditions: ConditionEntry[]): ScheduleValue | null {
  // Only a top-level condition: a group cannot hold the schedule.
  const found = conditions.find((entry): entry is Condition => !isGroup(entry) && entry.field === SCHEDULE_CONDITION_FIELD);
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
type StoredAction = { type: string; templateId?: unknown };

/**
 * Claims one run date by advancing `next_run_at` before anything is done, so a
 * second scan loses the race and cannot run it again.
 */
async function claimRun(ruleId: string, due: Date, upcoming: Date | null): Promise<boolean> {
  const [claimed] = await db
    .update(automationRules)
    .set({ lastRunAt: now(), nextRunAt: upcoming })
    .where(and(eq(automationRules.id, ruleId), eq(automationRules.nextRunAt, due), eq(automationRules.enabled, true)))
    .returning({ id: automationRules.id });
  return !!claimed;
}

/** One occurrence of a recurring-ticket rule. Returns the number of tickets created. */
async function createFromTemplates(rule: RuleRow, actorCtx: Ctx): Promise<number> {
  let created = 0;
  for (const action of rule.actions as StoredAction[]) {
    if (action.type !== "create_from_template" || typeof action.templateId !== "string") continue;
    try {
      const [template] = await db
        .select({ projectKey: P.key })
        .from(T)
        .innerJoin(P, eq(P.id, T.projectId))
        .where(eq(T.id, action.templateId))
        .limit(1);
      if (!template) {
        logger.error({ ruleId: rule.id, templateId: action.templateId }, "schedule rule template no longer exists; occurrence skipped");
        continue;
      }
      const ticket = await createTicketFromTemplate(actorCtx, rule.workspaceId, template.projectKey, action.templateId);
      created += 1;
      await recordAutomationRun(rule.workspaceId, rule, "schedule", ticket, [{ type: "create_from_template", ok: true }]);
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id, templateId: action.templateId }, "scheduled ticket creation failed; occurrence skipped");
      await recordAutomationRun(rule.workspaceId, rule, "schedule", null, [
        { type: "create_from_template", ok: false, error: errorText(error) },
      ]);
    }
  }
  return created;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message.slice(0, 200) : "failed");

/** One occurrence of a rule on existing tickets. Returns the number of tickets acted on. */
async function actOnTickets(rule: RuleRow, actorCtx: Ctx): Promise<number> {
  const conditions = (rule.conditions as ConditionEntry[]).filter((entry) => isGroup(entry) || entry.field !== SCHEDULE_CONDITION_FIELD);
  // Saving requires a condition; never let a stored rule without one act on everything.
  if (conditions.length === 0) return 0;
  const { keys, leftOut } = await selectScheduledTickets(actorCtx, rule.workspaceId, rule.projectId, conditions);
  const budget = { left: MAX_FOR_EACH_TICKETS };
  let acted = 0;
  for (const key of keys) {
    try {
      const detail = await getByKey(actorCtx, rule.workspaceId, key);
      await executeRuleActions(rule.workspaceId, rule, detail, "schedule", { budget });
      acted += 1;
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id, ticketKey: key }, "scheduled rule failed on an ticket");
      await recordAutomationRun(rule.workspaceId, rule, "schedule", { key }, [{ type: "rule", ok: false, error: errorText(error) }]);
    }
  }
  // A run that touched nothing, or not everything, still shows in history.
  if (keys.length === 0) await recordAutomationRun(rule.workspaceId, rule, "schedule", null, [{ type: "rule", ok: true, info: "empty" }]);
  if (leftOut > 0) {
    await recordAutomationRun(rule.workspaceId, rule, "schedule", null, [{ type: "rule", ok: false, info: "limit", count: leftOut }]);
  }
  return acted;
}

/** Runs due schedule rules up to `asOf` (worker → /api/jobs/automation-schedule). `fired` counts tickets created or acted on. */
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
          return scheduleFromConditions(rule.conditions as ConditionEntry[]);
        } catch {
          return null;
        }
      })();
      if (!schedule) {
        logger.error({ ruleId: rule.id }, "schedule rule has no valid schedule condition; skipping");
        continue;
      }
      const actor = await checkActor(rule, "schedule");
      if (!actor.ok) continue;
      const createsTickets = (rule.actions as StoredAction[]).some((action) => action.type === "create_from_template");
      if (!createsTickets) {
        // Missed dates are not replayed: acting on the same tickets again would only repeat the work.
        if (rule.nextRunAt && (await claimRun(rule.id, rule.nextRunAt, firstRunOnOrAfter(schedule, horizon)))) {
          fired += await actOnTickets(rule, actor.ctx);
        }
        continue;
      }
      let due = rule.nextRunAt;
      for (let step = 0; due && due < horizon && step < SCHEDULE_CATCHUP_CAP; step += 1) {
        const upcoming = nextRunAfter(schedule, due);
        if (!(await claimRun(rule.id, due, upcoming))) break;
        fired += await createFromTemplates(rule, actor.ctx);
        due = upcoming;
      }
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id }, "schedule scan failed for rule");
    }
  }
  return { fired };
}

export type { RuleRow as ScheduleRuleRow };
