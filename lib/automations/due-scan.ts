import { and, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRuleFires, automationRules } from "@/db/schema/api";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { logger } from "@/lib/logger";
import { getByKey } from "@/lib/tickets/read-model";
import { formatTicketKey } from "@/lib/utils";
import { checkActor } from "./actor";
import { evaluableFor, executeRuleActions } from "./engine";
import { type Condition, matchesConditions } from "./evaluate";
import { type ConditionEntry, isGroup } from "./tree";

/**
 * Daily due-date scan (worker → /api/jobs/automation-due): for each enabled
 * `due_date_approaching` rule, evaluate its conditions against open tickets
 * due within the rule's window (`dueWithinDays` condition, default 3) and
 * run its actions as the rule's actor. Each (rule, ticket, due date) fires at
 * most once — claims live in `automation_rule_fires` (A11a) — while a changed
 * due date refires. Returns how many rule/ticket pairs fired.
 */
export async function scanDueDateRules(today = new Date()): Promise<{ fired: number }> {
  const rules = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.trigger, "due_date_approaching"), eq(automationRules.enabled, true)));
  let fired = 0;
  for (const rule of rules) {
    try {
      const conditions = rule.conditions as ConditionEntry[];
      const isWindow = (entry: ConditionEntry): entry is Condition => !isGroup(entry) && entry.field === "dueWithinDays";
      const windowCondition = conditions.find(isWindow);
      const withinDays = typeof windowCondition?.value === "number" && windowCondition.value >= 0 ? windowCondition.value : 3;
      const rest = conditions.filter((entry) => !isWindow(entry));

      const start = today.toISOString().slice(0, 10);
      const endDate = new Date(today);
      endDate.setUTCDate(endDate.getUTCDate() + withinDays);
      const end = endDate.toISOString().slice(0, 10);

      const actor = await checkActor(rule, "due_date_approaching");
      if (!actor.ok) continue;

      const candidates = await db
        .select({ id: I.id, projectKey: P.key, number: I.number, dueDate: I.dueDate })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .innerJoin(ST, eq(ST.id, I.statusId))
        .where(
          and(
            eq(P.workspaceId, rule.workspaceId),
            rule.projectId ? eq(P.id, rule.projectId) : undefined,
            isNull(I.deletedAt),
            ne(ST.category, "done"),
            gte(I.dueDate, start),
            lte(I.dueDate, end),
          ),
        );
      for (const candidate of candidates) {
        if (!candidate.dueDate) continue;
        const key = formatTicketKey(candidate.projectKey, candidate.number);
        const detail = await getByKey(actor.ctx, rule.workspaceId, key).catch(() => null);
        if (!detail) continue;
        const evaluable = await evaluableFor(rule.workspaceId, detail);
        if (!matchesConditions(evaluable, rest)) continue;
        // Dedupe (A11a): claim this (rule, ticket, due date) firing atomically;
        // the unique constraint makes concurrent scans fire at most once. A
        // changed due date is a new claim, so it legitimately refires.
        const [claimed] = await db
          .insert(automationRuleFires)
          .values({ ruleId: rule.id, ticketId: candidate.id, dueDate: candidate.dueDate })
          .onConflictDoNothing()
          .returning({ id: automationRuleFires.id });
        if (!claimed) continue;
        try {
          await executeRuleActions(rule.workspaceId, rule, detail, "due_date_approaching");
          fired += 1;
        } catch (error) {
          // Release the dedupe claim so the next scan retries this ticket
          // instead of silently never firing for this due date.
          await db
            .delete(automationRuleFires)
            .where(
              and(
                eq(automationRuleFires.ruleId, rule.id),
                eq(automationRuleFires.ticketId, candidate.id),
                eq(automationRuleFires.dueDate, candidate.dueDate),
              ),
            )
            .catch(() => undefined);
          logger.error({ err: error, ruleId: rule.id, ticketId: candidate.id }, "due-date automation action failed; claim released");
        }
      }
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id }, "due-date automation scan failed for rule");
    }
  }
  return { fired };
}
