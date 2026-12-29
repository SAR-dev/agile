import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookSubscriptions } from "@/db/schema/api";
import { users } from "@/db/schema/identity";
import { labels, projectComponents, projectFields, projectReleases, projects, ticketTemplates } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { memberships } from "@/db/schema/workspaces";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { chatTargetFor } from "@/lib/webhooks/chat-format";

export type PickerOption = { value: string; label: string };
export type MemberOption = PickerOption & { deactivated?: boolean };
export type CustomFieldOption = { key: string; label: string; kind: string; options: string[] };

export type RuleFormOptions = {
  projects: PickerOption[];
  members: MemberOption[];
  sprints: PickerOption[];
  releases: PickerOption[];
  components: PickerOption[];
  templates: PickerOption[];
  /** Label names across projects; a rule names a label, not one project's id. */
  labels: PickerOption[];
  /** Slack, Discord and Teams webhook subscriptions. */
  chatChannels: PickerOption[];
  customFields: CustomFieldOption[];
};

const CHAT_NAMES = { slack: "Slack", discord: "Discord", teams: "Teams" } as const;

/** `KEY · name`, since rule targets can span projects and names repeat across projects. */
const scoped = (rows: { id: string; name: string; project: string }[]): PickerOption[] =>
  rows.map((row) => ({ value: row.id, label: `${row.project} · ${row.name}` }));

/**
 * Everything the rule builder offers in its pickers, across all projects of the
 * workspace. Finished sprints and releases are included because stored rules
 * may still point at them. Owners only, like all rule management.
 */
export async function listRuleFormOptions(ctx: Ctx, workspaceId: string, managed: string[] | null = null): Promise<RuleFormOptions> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const inWorkspace = and(eq(projects.workspaceId, workspaceId), managed ? inArray(projects.id, managed) : undefined);
  const emptyManaged = managed !== null && managed.length === 0;
  const [projectRows, members, sprintRows, releaseRows, componentRows, templateRows, fieldRows, labelRows, webhookRows] = await Promise.all(
    [
      db.select({ id: projects.id, key: projects.key, name: projects.name }).from(projects).where(inWorkspace).orderBy(asc(projects.key)),
      db
        .select({ value: users.id, label: users.name, deactivatedAt: users.deactivatedAt })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.workspaceId, workspaceId))
        .orderBy(asc(users.name)),
      db
        .select({ id: sprints.id, name: sprints.name, project: projects.key })
        .from(sprints)
        .innerJoin(projects, eq(projects.id, sprints.projectId))
        .where(inWorkspace)
        .orderBy(asc(projects.key), asc(sprints.createdAt)),
      db
        .select({ id: projectReleases.id, name: projectReleases.name, project: projects.key })
        .from(projectReleases)
        .innerJoin(projects, eq(projects.id, projectReleases.projectId))
        .where(inWorkspace)
        .orderBy(asc(projects.key), asc(projectReleases.createdAt)),
      db
        .select({ id: projectComponents.id, name: projectComponents.name, project: projects.key })
        .from(projectComponents)
        .innerJoin(projects, eq(projects.id, projectComponents.projectId))
        .where(inWorkspace)
        .orderBy(asc(projects.key), asc(projectComponents.name)),
      db
        .select({ id: ticketTemplates.id, name: ticketTemplates.name, project: projects.key })
        .from(ticketTemplates)
        .innerJoin(projects, eq(projects.id, ticketTemplates.projectId))
        .where(inWorkspace)
        .orderBy(asc(projects.key), asc(ticketTemplates.name)),
      db
        .select({ key: projectFields.key, label: projectFields.label, kind: projectFields.kind, options: projectFields.options })
        .from(projectFields)
        .innerJoin(projects, eq(projects.id, projectFields.projectId))
        .where(inWorkspace)
        .orderBy(asc(projects.key), asc(projectFields.createdAt)),
      db
        .selectDistinct({ name: labels.name })
        .from(labels)
        .innerJoin(projects, eq(projects.id, labels.projectId))
        .where(inWorkspace)
        .orderBy(asc(labels.name)),
      db
        .select({ id: webhookSubscriptions.id, url: webhookSubscriptions.url })
        .from(webhookSubscriptions)
        .where(eq(webhookSubscriptions.workspaceId, workspaceId))
        .orderBy(asc(webhookSubscriptions.createdAt)),
    ],
  );

  // A rule names a custom field by key only, so same-key fields merge into one.
  const customFields = new Map<string, CustomFieldOption>();
  for (const row of fieldRows) {
    const known = customFields.get(row.key);
    const options = [...new Set([...(known?.options ?? []), ...(row.options ?? [])])];
    customFields.set(row.key, { key: row.key, label: known?.label ?? row.label, kind: known?.kind ?? row.kind, options });
  }

  if (emptyManaged) {
    return {
      projects: [],
      members: [],
      sprints: [],
      releases: [],
      components: [],
      templates: [],
      labels: [],
      chatChannels: [],
      customFields: [],
    };
  }
  return {
    projects: projectRows.map((row) => ({ value: row.id, label: `${row.key} · ${row.name}` })),
    members: members.map(({ deactivatedAt, ...member }) => (deactivatedAt ? { ...member, deactivated: true } : member)),
    sprints: scoped(sprintRows),
    releases: scoped(releaseRows),
    components: scoped(componentRows),
    templates: scoped(templateRows),
    labels: labelRows.map((row) => ({ value: row.name, label: row.name })),
    chatChannels: webhookRows.flatMap((row) => {
      const target = chatTargetFor(row.url);
      // The URL is a credential: its last characters are enough to tell channels apart.
      return target ? [{ value: row.id, label: `${CHAT_NAMES[target]} · …${row.url.slice(-4)}` }] : [];
    }),
    customFields: [...customFields.values()],
  };
}
