import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { labels as L, projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { memberships as M } from "@/db/schema/workspaces";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { listIssues } from "./read-model";
import type { CreateIssueOptions } from "./types";

export async function createIssueOptions(ctx: Ctx, workspaceId: string, projectKey?: string | null): Promise<CreateIssueOptions> {
  assertCan(ctx, "issue:create", { workspaceId });
  const scoped = projectKey ? and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)) : null;
  const [projects, people, sprints, labels, epics] = await Promise.all([
    db.select({ key: P.key, name: P.name }).from(P).where(eq(P.workspaceId, workspaceId)).orderBy(P.key),
    db.select({ id: U.id, name: U.name }).from(U).innerJoin(M, eq(M.userId, U.id)).where(eq(M.workspaceId, workspaceId)).orderBy(U.name),
    scoped
      ? db
          .select({ id: S.id, name: S.name, state: S.state })
          .from(S)
          .innerJoin(P, eq(P.id, S.projectId))
          .where(scoped)
          .orderBy(asc(S.startDate))
      : Promise.resolve([]),
    scoped
      ? db.select({ id: L.id, name: L.name }).from(L).innerJoin(P, eq(P.id, L.projectId)).where(scoped).orderBy(L.name)
      : Promise.resolve([]),
    scoped && projectKey ? listIssues(ctx, workspaceId, projectKey, { limit: 200 }) : Promise.resolve([]),
  ]);
  return {
    projects,
    people,
    sprints,
    labels,
    parents: epics
      .filter((row) => row.type === "epic")
      .map((row) => ({ id: row.id, projectKey: row.projectKey, number: row.number, title: row.title })),
  };
}
