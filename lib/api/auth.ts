import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { rateLimitGuard } from "@/lib/auth/http";
import { ConflictError, ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { ApiScope, Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { verifyToken } from "./tokens";

/** Resolves the workspace by slug under the token context (other workspaces → 404). */
export async function apiWorkspace(ctx: Ctx, slug: string) {
  return getBySlugScoped(ctx, slug);
}

/**
 * Bearer-token auth for the v1 REST API (roadmap Phase 7). A valid token
 * builds a workspace-confined Ctx: the creator's memberships restricted to
 * the token's workspace, plus the token's scopes (enforced inside `can()`).
 * System admins get an owner membership for the token workspace only.
 */
export async function getApiCtx(request: Request): Promise<Ctx | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match?.[1]) return null;
  const verified = await verifyToken(match[1].trim());
  if (!verified) return null;
  const { row } = verified;
  if (row.revokedAt) return null;

  const [account] = await db.select({ deactivatedAt: users.deactivatedAt }).from(users).where(eq(users.id, row.createdBy)).limit(1);
  if (!account || account.deactivatedAt) return null;

  const base = await loadCtxForUser(row.createdBy);
  const role = base.memberships.get(row.workspaceId);
  if (!role && base.systemRole !== "admin") return null;

  const memberships = new Map<string, Ctx["memberships"] extends Map<string, infer R> ? R : never>();
  memberships.set(row.workspaceId, role ?? "owner");
  return {
    userId: row.createdBy,
    memberships,
    systemRole: base.systemRole,
    // Carry per-project roles so restricted projects keep gating token requests too.
    projectRoles: base.projectRoles,
    restrictedProjects: base.restrictedProjects,
    apiTokenId: row.id,
    apiWorkspaceId: row.workspaceId,
    apiScopes: row.scopes as ApiScope[],
  };
}

export type ApiAuth = { ctx: Ctx; tokenId: string };

/** Auth + per-token rate limit. Returns either the context or a ready error response. */
export async function requireApi(request: Request): Promise<ApiAuth | NextResponse> {
  const ctx = await getApiCtx(request);
  if (!ctx?.apiTokenId) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Invalid or missing API token" } }, { status: 401 });
  }
  const limited = await rateLimitGuard(`api:${ctx.apiTokenId}`, 300, 60_000);
  if (limited) return limited;
  return { ctx, tokenId: ctx.apiTokenId };
}

export function isApiAuth(value: ApiAuth | NextResponse): value is ApiAuth {
  return !(value instanceof NextResponse);
}

export function apiOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

/** Maps typed service errors to the API error envelope; unexpected ones are logged, never echoed. */
export function apiError(error: unknown): NextResponse {
  if (error instanceof ValidationError) {
    return NextResponse.json({ error: { code: "validation", message: error.message, fields: error.fields } }, { status: 400 });
  }
  if (error instanceof NotFoundError) {
    return NextResponse.json({ error: { code: "not_found", message: error.message } }, { status: 404 });
  }
  if (error instanceof ForbiddenError) {
    return NextResponse.json({ error: { code: "forbidden", message: error.message } }, { status: 403 });
  }
  if (error instanceof ConflictError) {
    return NextResponse.json({ error: { code: "conflict", message: error.message } }, { status: 409 });
  }
  if (error instanceof RateLimitError) {
    return NextResponse.json({ error: { code: "rate_limited", message: "Too many requests" } }, { status: 429 });
  }
  if (error instanceof z.ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join(".") || "_"] = issue.message;
    return NextResponse.json({ error: { code: "validation", message: "Invalid request", fields } }, { status: 400 });
  }
  logger.error({ err: error }, "api handler failed");
  return NextResponse.json({ error: { code: "error", message: "Request could not be completed" } }, { status: 500 });
}

/** Runs a handler body, converting thrown typed errors to the envelope above. */
export async function apiRoute(work: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await work();
  } catch (error) {
    return apiError(error);
  }
}
