import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { createIssueBodySchema, issueFiltersFromParams } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import { create } from "@/lib/issues/create";
import { listIssues } from "@/lib/issues/read-model";

/** GET /api/v1/workspaces/{ws}/projects/{key}/issues — filtered list (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; key: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const filters = issueFiltersFromParams(new URL(request.url).searchParams, auth.ctx.userId);
    const issues = await listIssues(auth.ctx, workspace.id, key, filters);
    return apiOk(issues);
  });
}

/** POST /api/v1/workspaces/{ws}/projects/{key}/issues — create an issue (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string; key: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, createIssueBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    const limit = body.data;
    const created = await create(auth.ctx, workspace.id, {
      projectKey: key,
      title: limit.title,
      ...(limit.type !== undefined ? { type: limit.type } : {}),
      ...(limit.priority !== undefined ? { priority: limit.priority } : {}),
      ...(limit.status !== undefined ? { status: limit.status } : {}),
      ...(limit.assigneeId !== undefined ? { assigneeId: limit.assigneeId } : {}),
      ...(limit.parentId !== undefined ? { parentId: limit.parentId } : {}),
      ...(limit.sprintId !== undefined ? { sprintId: limit.sprintId } : {}),
      ...(limit.releaseId !== undefined ? { releaseId: limit.releaseId } : {}),
      ...(limit.componentId !== undefined ? { componentId: limit.componentId } : {}),
      ...(limit.labelIds !== undefined ? { labelIds: limit.labelIds } : {}),
      ...(limit.estimate !== undefined ? { estimate: limit.estimate } : {}),
      ...(limit.rank !== undefined ? { rank: limit.rank } : {}),
      ...(limit.dueDate !== undefined ? { dueDate: limit.dueDate } : {}),
      ...(limit.customFields !== undefined ? { customFields: limit.customFields } : {}),
      ...(limit.description !== undefined ? { description: limit.description } : {}),
      ...(limit.descriptionJson !== undefined ? { descriptionJson: limit.descriptionJson } : {}),
    });
    return apiOk(created, 201);
  });
}
