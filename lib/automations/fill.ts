import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { statuses as ST } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { dateInTimeZone } from "@/lib/meetings/access";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import { type Destination, hasPlaceholders, type PlaceholderValues, renderPlaceholders } from "./placeholders";

/** `actorId` is whoever caused the trigger; due dates, webhooks and pull requests have nobody. */
export type FillScope = { workspaceId: string; issueId: string; ownerId: string; actorId?: string | undefined };

/** Read when the action runs: an earlier action of the same rule may have changed the issue. */
async function loadValues({ workspaceId, issueId, ownerId, actorId }: FillScope): Promise<PlaceholderValues> {
  const reporter = alias(users, "reporter");
  const assignee = alias(users, "assignee");
  const [issue] = await db
    .select({
      projectKey: P.key,
      number: I.number,
      title: I.title,
      priority: I.priority,
      status: ST.name,
      reporter: reporter.name,
      assignee: assignee.name,
    })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .leftJoin(reporter, eq(reporter.id, I.reporterId))
    .leftJoin(assignee, eq(assignee.id, I.assigneeId))
    .where(and(eq(I.id, issueId), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!issue) throw new ValidationError("The issue no longer exists");
  const [actor] = actorId ? await db.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1) : [];
  const [settings] = await db
    .select({ timezone: userSettings.timezone })
    .from(userSettings)
    .where(eq(userSettings.userId, ownerId))
    .limit(1);
  return {
    "issue.key": formatIssueKey(issue.projectKey, issue.number),
    "issue.title": issue.title,
    "issue.status": issue.status,
    "issue.priority": issue.priority.charAt(0).toUpperCase() + issue.priority.slice(1),
    "reporter.name": issue.reporter ?? "",
    "assignee.name": issue.assignee ?? "",
    "actor.name": actor?.name ?? "",
    // The rule owner's day, so it does not depend on who triggered the rule.
    today: dateInTimeZone(now().toISOString(), settings?.timezone ?? "UTC"),
  };
}

export async function fillText(scope: FillScope, text: string, destination: Destination, max: number): Promise<string> {
  if (!hasPlaceholders(text)) return text;
  const filled = renderPlaceholders(text, await loadValues(scope), destination, max);
  if (!filled.trim()) throw new ValidationError("The text is empty once its placeholders are filled in");
  return filled;
}
