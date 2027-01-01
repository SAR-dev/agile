import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { gitConnections as GC, projectRepositories as PR } from "@/db/schema/api";
import { projects as P } from "@/db/schema/projects";
import { workspaces as W } from "@/db/schema/workspaces";
import { decryptSecret, encryptSecret } from "@/lib/auth/crypto";
import { one } from "@/lib/db/one";
import { githubApiUrl, githubInstallations, gitlabPrivateHosts } from "@/lib/env";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { validateGitBaseUrl } from "./http";

/**
 * Two-way sync connections and repository mappings (Phase 5). GitHub rows
 * carry only an installation id (the App's own credentials live in the
 * server env); GitLab rows carry an encrypted project/group token plus the
 * instance base URL. Management is workspace owners only, like inbound
 * endpoints. Tokens are never returned in views.
 */
export type GitProviderName = "github" | "gitlab";

export type GitConnectionView = {
  id: string;
  provider: GitProviderName;
  name: string;
  baseUrl: string;
  installationId: string | null;
  enabled: boolean;
  lastBackfilledAt: string | null;
  createdAt: string;
};

export type CreateGitConnectionInput =
  | { provider: "github"; name: string; installationId: string }
  | { provider: "gitlab"; name: string; baseUrl: string; token: string };

export type RepositoryMappingView = {
  id: string;
  projectId: string;
  projectKey: string;
  connectionId: string;
  provider: GitProviderName;
  connectionName: string;
  repoFullName: string;
  defaultBranch: string | null;
  enabled: boolean;
  createdAt: string;
};

type ConnectionRow = typeof GC.$inferSelect;

function toView(row: ConnectionRow): GitConnectionView {
  return {
    id: row.id,
    provider: row.provider as GitProviderName,
    name: row.name,
    baseUrl: row.baseUrl,
    installationId: row.installationId,
    enabled: row.enabled,
    lastBackfilledAt: row.lastBackfilledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) throw new ValidationError({ key: "git.connectionName" }, { name: "invalid" });
  return trimmed;
}

/**
 * Every workspace shares one GitHub App, so an installation id alone proves
 * nothing. Checked on save and again on every use, so revoking a grant works.
 */
export async function assertInstallationGranted(
  workspaceId: string,
  installationId: string,
  grants: readonly string[] = githubInstallations,
): Promise<void> {
  const workspace = await one(db.select({ slug: W.slug }).from(W).where(eq(W.id, workspaceId)).limit(1));
  if (!workspace || !grants.includes(`${workspace.slug}:${installationId}`)) {
    throw new ValidationError({ key: "git.installationNotGranted" }, { installationId: "notGranted" });
  }
}

export async function createGitConnection(
  ctx: Ctx,
  workspaceId: string,
  input: CreateGitConnectionInput,
  options: { gitlabPrivateHosts?: readonly string[]; githubInstallations?: readonly string[] } = {},
): Promise<GitConnectionView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const common = { workspaceId, provider: input.provider, name: cleanName(input.name), createdBy: ctx.userId };
  let values: typeof GC.$inferInsert;
  if (input.provider === "github") {
    const installationId = input.installationId.trim();
    if (!installationId) throw new ValidationError({ key: "git.installationRequired" }, { installationId: "invalid" });
    await assertInstallationGranted(workspaceId, installationId, options.githubInstallations);
    values = { ...common, baseUrl: githubApiUrl, installationId, encryptedToken: null };
  } else {
    const token = input.token.trim();
    if (!token) throw new ValidationError({ key: "git.tokenRequired" }, { token: "invalid" });
    const baseUrl = await validateGitBaseUrl(input.baseUrl, {
      provider: "gitlab",
      gitlabPrivateHosts: options.gitlabPrivateHosts ?? gitlabPrivateHosts,
    });
    values = { ...common, baseUrl: baseUrl.replace(/\/api\/v4$/, ""), installationId: null, encryptedToken: encryptSecret(token) };
  }
  const [row] = await db.insert(GC).values(values).returning();
  if (!row) throw new ValidationError({ key: "git.saveFailed" });
  return toView(row);
}

export async function listGitConnections(ctx: Ctx, workspaceId: string): Promise<GitConnectionView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db.select().from(GC).where(eq(GC.workspaceId, workspaceId)).orderBy(asc(GC.createdAt));
  return rows.map(toView);
}

export async function setGitConnectionEnabled(
  ctx: Ctx,
  workspaceId: string,
  connectionId: string,
  enabled: boolean,
): Promise<GitConnectionView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await scopedConnection(workspaceId, connectionId);
  const [updated] = await db.update(GC).set({ enabled, updatedAt: now() }).where(eq(GC.id, connectionId)).returning();
  if (!updated) throw new NotFoundError({ key: "git.connectionNotFound" });
  return toView(updated);
}

export async function deleteGitConnection(ctx: Ctx, workspaceId: string, connectionId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await scopedConnection(workspaceId, connectionId);
  await db.delete(GC).where(eq(GC.id, connectionId));
  return { id: connectionId };
}

export async function scopedConnection(workspaceId: string, connectionId: string): Promise<ConnectionRow> {
  const row = await one(
    db
      .select()
      .from(GC)
      .where(and(eq(GC.id, connectionId), eq(GC.workspaceId, workspaceId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError({ key: "git.connectionNotFound" });
  return row;
}

/** Decrypted GitLab token for a connection row (server-side only; never serialised). */
export function decryptedGitlabToken(row: ConnectionRow): string {
  if (!row.encryptedToken) throw new ValidationError({ key: "git.tokenRequired" });
  return decryptSecret(row.encryptedToken);
}

export function cleanRepoFullName(provider: GitProviderName, repo: string): string {
  const trimmed = repo.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed || trimmed.length > 300 || /\s/.test(trimmed)) throw new ValidationError({ key: "git.repoFormat" }, { repo: "invalid" });
  if (provider === "github" && trimmed.split("/").filter(Boolean).length !== 2)
    throw new ValidationError({ key: "git.repoFormatGithub" }, { repo: "invalid" });
  if (provider === "gitlab" && !trimmed.includes("/")) throw new ValidationError({ key: "git.repoFormatGitlab" }, { repo: "invalid" });
  return trimmed;
}

export async function createRepositoryMapping(
  ctx: Ctx,
  workspaceId: string,
  input: { projectKey: string; connectionId: string; repoFullName: string; defaultBranch?: string | null },
): Promise<RepositoryMappingView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const connection = await scopedConnection(workspaceId, input.connectionId);
  const project = await one(
    db
      .select({ id: P.id, key: P.key })
      .from(P)
      .where(and(eq(P.workspaceId, workspaceId), eq(P.key, input.projectKey.trim().toUpperCase())))
      .limit(1),
  );
  if (!project) throw new NotFoundError({ key: "git.projectNotFound" });
  const repoFullName = cleanRepoFullName(connection.provider as GitProviderName, input.repoFullName);
  const [row] = await db
    .insert(PR)
    .values({
      workspaceId,
      projectId: project.id,
      connectionId: connection.id,
      repoFullName,
      defaultBranch: input.defaultBranch?.trim() ? input.defaultBranch.trim() : null,
      createdBy: ctx.userId,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new ValidationError({ key: "git.repoTaken" }, { repo: "taken" });
  return {
    id: row.id,
    projectId: row.projectId,
    projectKey: project.key,
    connectionId: row.connectionId,
    provider: connection.provider as GitProviderName,
    connectionName: connection.name,
    repoFullName: row.repoFullName,
    defaultBranch: row.defaultBranch,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listRepositoryMappings(ctx: Ctx, workspaceId: string): Promise<RepositoryMappingView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select({ mapping: PR, projectKey: P.key, provider: GC.provider, connectionName: GC.name })
    .from(PR)
    .innerJoin(GC, eq(GC.id, PR.connectionId))
    .innerJoin(P, eq(P.id, PR.projectId))
    .where(eq(PR.workspaceId, workspaceId))
    .orderBy(asc(PR.createdAt));
  return rows.map(({ mapping, projectKey, provider, connectionName }) => ({
    id: mapping.id,
    projectId: mapping.projectId,
    projectKey,
    connectionId: mapping.connectionId,
    provider: provider as GitProviderName,
    connectionName,
    repoFullName: mapping.repoFullName,
    defaultBranch: mapping.defaultBranch,
    enabled: mapping.enabled,
    createdAt: mapping.createdAt.toISOString(),
  }));
}

export async function deleteRepositoryMapping(ctx: Ctx, workspaceId: string, mappingId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await db.delete(PR).where(and(eq(PR.id, mappingId), eq(PR.workspaceId, workspaceId)));
  return { id: mappingId };
}

/** Enabled mappings for one project, with their connection rows (branch creation, backfill). */
export async function enabledMappingsForProject(workspaceId: string, projectId: string) {
  return db
    .select({ mapping: PR, connection: GC })
    .from(PR)
    .innerJoin(GC, and(eq(GC.id, PR.connectionId), eq(GC.workspaceId, workspaceId), eq(GC.enabled, true)))
    .where(and(eq(PR.workspaceId, workspaceId), eq(PR.projectId, projectId), eq(PR.enabled, true)))
    .orderBy(asc(PR.createdAt));
}

/** Every enabled mapping of a repository path: two GitLab instances can share one. */
export async function enabledMappingsByRepo(workspaceId: string, provider: string, repoFullName: string) {
  return db
    .select({ mapping: PR, connection: GC })
    .from(PR)
    .innerJoin(GC, and(eq(GC.id, PR.connectionId), eq(GC.workspaceId, workspaceId), eq(GC.enabled, true), eq(GC.provider, provider)))
    .where(and(eq(PR.workspaceId, workspaceId), sql`lower(${PR.repoFullName}) = lower(${repoFullName})`, eq(PR.enabled, true)));
}

/** Branch-creation targets for a ticket's project (viewer must be able to edit tickets there). */
export async function listBranchTargets(ctx: Ctx, workspaceId: string, projectId: string): Promise<{ id: string; label: string }[]> {
  if (!ctx.memberships.has(workspaceId)) return [];
  const allowed = can(ctx, "ticket:edit", { workspaceId, projectId });
  if (!allowed) return [];
  const rows = await enabledMappingsForProject(workspaceId, projectId);
  return rows.map(({ mapping, connection }) => ({
    id: mapping.id,
    label: `${connection.provider === "github" ? "GitHub" : "GitLab"}: ${mapping.repoFullName}`,
  }));
}

/** Whether a GitLab base URL's host may use the private network under the operator allowlist. */
export function gitlabBaseAllowsPrivate(baseUrl: string, hosts: readonly string[] = gitlabPrivateHosts): boolean {
  try {
    return hosts.some((host) => host.toLowerCase() === new URL(baseUrl).hostname.toLowerCase().replace(/\.$/, ""));
  } catch {
    return false;
  }
}
