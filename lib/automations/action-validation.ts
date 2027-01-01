import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookSubscriptions } from "@/db/schema/api";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { isPlausibleIsoDate, linkRelation, ticketKeySchema } from "@/lib/tickets/schemas";
import { chatTargetFor } from "@/lib/webhooks/chat-format";
import { ensureDefaultStatuses, resolveStatus } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes, resolveType } from "@/lib/workspaces/ticket-types";
import { LINK_SOURCES, NOTIFY_TARGETS } from "./action-params";
import { unknownInAction } from "./placeholders";
import type { AutomationAction } from "./service";
import { statusRefs } from "./status-refs";
import { type ConditionEntry, flattenActions } from "./tree";

/**
 * Rule actions call the services directly, without the Zod schemas that guard
 * manual edits, so the same limits are enforced here when a rule is saved.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIORITIES = ["highest", "high", "medium", "low", "lowest"];
const MAX_TEXT = 2000;

const isText = (value: unknown, max: number): boolean => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const isOptional = (value: unknown, test: (value: unknown) => boolean): boolean => value === undefined || test(value);
const isUuid = (value: unknown): boolean => typeof value === "string" && UUID.test(value);

function setFieldValid(field: string, value: unknown): boolean {
  switch (field) {
    case "title":
      return isText(value, 255);
    case "description":
      return value === null || (typeof value === "string" && value.length <= 20000);
    case "startDate":
      return value === null || (typeof value === "string" && isPlausibleIsoDate(value));
    case "estimate":
      return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 99999;
    default:
      return true;
  }
}

function invalidSetting(action: AutomationAction): string | null {
  const checks: [string, boolean][] = [];
  switch (action.type) {
    case "set_field":
      checks.push(["value", setFieldValid(String(action.field), action.value)]);
      break;
    case "add_label":
    case "remove_label":
      checks.push(["label", isText(action.label, 255)]);
      break;
    case "create_ticket":
      checks.push(
        ["ticketType", isText(action.ticketType, 64)],
        ["title", isText(action.title, 255)],
        ["description", isOptional(action.description, (value) => typeof value === "string" && value.length <= 20000)],
        ["priority", isOptional(action.priority, (value) => PRIORITIES.includes(String(value)))],
        ["assigneeId", isOptional(action.assigneeId, (value) => value === "reporter" || value === "assignee" || isUuid(value))],
        ["asSubtask", isOptional(action.asSubtask, (value) => typeof value === "boolean")],
      );
      break;
    case "notify":
      checks.push(
        ["to", (NOTIFY_TARGETS as readonly unknown[]).includes(action.to) || isUuid(action.to)],
        ["message", isText(action.message, MAX_TEXT)],
      );
      break;
    case "send_chat_message":
      checks.push(["subscriptionId", isUuid(action.subscriptionId)], ["message", isText(action.message, MAX_TEXT)]);
      break;
    case "link_ticket":
      checks.push(
        ["targetKey", ticketKeySchema.safeParse(action.targetKey).success],
        ["source", isOptional(action.source, (value) => (LINK_SOURCES as readonly unknown[]).includes(value))],
        ["relation", isOptional(action.relation, (value) => linkRelation.safeParse(value).success)],
      );
      break;
  }
  return checks.find(([, ok]) => !ok)?.[0] ?? null;
}

export function checkActionValues(action: AutomationAction, index: number): void {
  const setting = invalidSetting(action);
  if (setting) {
    throw new ValidationError(`Action ${index + 1} (${action.type}) has a missing or invalid ${setting}`, { actions: "invalid" });
  }
  const unknown = unknownInAction(action.type, action);
  if (unknown.length > 0) {
    throw new ValidationError(`Action ${index + 1} (${action.type}) has an unknown placeholder: ${unknown.join(", ")}`, {
      actions: "invalid",
    });
  }
}

const invalid = (message: string) => new ValidationError(message, { actions: "invalid" });

/** Refuses statuses that are unknown or archived. Pass only the parts being saved. */
export async function validateStatusRefs(
  workspaceId: string,
  trigger: string,
  conditions: ConditionEntry[],
  actions: AutomationAction[],
): Promise<void> {
  const refs = statusRefs(trigger, conditions, actions);
  if (refs.actions.length + refs.conditions.length === 0) return;
  await ensureDefaultStatuses(workspaceId);
  for (const part of ["actions", "conditions"] as const) {
    for (const key of new Set(refs[part])) {
      if (!(await resolveStatus(workspaceId, key))) {
        throw new ValidationError(`Unknown or archived status: ${key}`, { [part]: "invalid" });
      }
    }
  }
}

/** Checks that need the database: the ticket type, the chosen people and the chat channel. */
export async function validateActionRefs(workspaceId: string, actions: AutomationAction[], allowChat = true): Promise<void> {
  const people: string[] = [];
  for (const action of flattenActions(actions)) {
    if (action.type === "notify" && isUuid(action.to)) people.push(String(action.to));
    if (action.type === "create_ticket") {
      if (isUuid(action.assigneeId)) people.push(String(action.assigneeId));
      await ensureDefaultTypes(workspaceId);
      const type = await resolveType(workspaceId, String(action.ticketType));
      if (!type) throw invalid("A create_ticket action names an unknown ticket type");
      if (type.parentRule === "subtask" && action.asSubtask !== true) {
        throw invalid(`${type.name} tickets must be created under the trigger ticket`);
      }
      if (type.parentRule === "none" && action.asSubtask === true) {
        throw invalid(`${type.name} tickets cannot be created under another ticket`);
      }
    }
    if (action.type === "send_chat_message") {
      if (!allowChat) throw invalid("Only workspace owners can send chat messages from an automation");
      const [channel] = await db
        .select({ url: webhookSubscriptions.url })
        .from(webhookSubscriptions)
        .where(and(eq(webhookSubscriptions.id, String(action.subscriptionId)), eq(webhookSubscriptions.workspaceId, workspaceId)))
        .limit(1);
      if (!channel || !chatTargetFor(channel.url)) throw invalid("A send_chat_message action names an unknown chat channel");
    }
  }
  if (people.length === 0) return;
  const found = await db
    .select({ id: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), inArray(memberships.userId, people)));
  if (found.length !== new Set(people).size) throw invalid("A rule names a person outside this workspace");
}
