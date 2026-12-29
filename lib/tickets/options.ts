import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { labels as L, projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { memberships as M } from "@/db/schema/workspaces";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes, typesByKey } from "@/lib/workspaces/ticket-types";
import { listTickets } from "./read-model";
import { listTicketTemplates } from "./templates";
import type { CreateTicketOptions } from "./types";

export async function createTicketOptions(ctx: Ctx, workspaceId: string, projectKey?: string | null): Promise<CreateTicketOptions> {
  assertCan(ctx, "ticket:create", { workspaceId });
  const scoped = projectKey ? and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)) : null;
  const [projects, people, sprints, labels, epics, types, fields, releases, components, statuses] = await Promise.all([
    db.select({ id: P.id, key: P.key, name: P.name }).from(P).where(eq(P.workspaceId, workspaceId)).orderBy(P.key),
    db
      .select({ id: U.id, name: U.name, avatarKey: U.avatarKey })
      .from(U)
      .innerJoin(M, eq(M.userId, U.id))
      .where(and(eq(M.workspaceId, workspaceId), isNull(U.deactivatedAt)))
      .orderBy(U.name),
    scoped
      ? db
          .select({ id: S.id, name: S.name, state: S.state })
          .from(S)
          .innerJoin(P, eq(P.id, S.projectId))
          .where(scoped)
          .orderBy(asc(S.startDate))
      : Promise.resolve([]),
    scoped
      ? db.select({ id: L.id, name: L.name, color: L.color }).from(L).innerJoin(P, eq(P.id, L.projectId)).where(scoped).orderBy(L.name)
      : Promise.resolve([]),
    scoped && projectKey ? listTickets(ctx, workspaceId, projectKey, { limit: 200 }) : Promise.resolve([]),
    listTypes(ctx, workspaceId),
    scoped && projectKey ? listFields(ctx, workspaceId, projectKey) : Promise.resolve([]),
    scoped && projectKey ? listReleases(ctx, workspaceId, projectKey) : Promise.resolve([]),
    scoped && projectKey ? listComponents(ctx, workspaceId, projectKey) : Promise.resolve([]),
    listStatuses(ctx, workspaceId),
  ]);
  const typeByKey = await typesByKey(workspaceId);
  const templates = scoped && projectKey ? await listTicketTemplates(ctx, workspaceId, projectKey).catch(() => []) : [];
  return {
    currentUserId: ctx.userId,
    // Restricted projects (Phase 11) are not offered to unlisted members.
    projects: projects
      .filter((project) => can(ctx, "project:view", { workspaceId, projectId: project.id }))
      .map(({ key, name }) => ({ key, name })),
    statuses: statuses.map((row) => ({ key: row.key, name: row.name })),
    people: people.map((row) => ({ id: row.id, name: row.name, avatarUrl: avatarUrlFor(row) })),
    sprints,
    labels,
    types: types.map((row) => ({ id: row.id, key: row.key, name: row.name, color: row.color, parentRule: row.parentRule })),
    fields,
    releases: releases.filter((row) => row.state !== "archived").map((row) => ({ id: row.id, name: row.name })),
    components: components.map((row) => ({ id: row.id, name: row.name })),
    parents: epics
      .filter((row) => typeByKey.get(row.type)?.parentRule === "none")
      .map((row) => ({ id: row.id, projectKey: row.projectKey, number: row.number, title: row.title })),
    templates: templates.map((row) => ({ id: row.id, name: row.name, typeKey: row.typeKey, title: row.title, isDefault: row.isDefault })),
  };
}
