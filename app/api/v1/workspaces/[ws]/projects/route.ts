import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { createProjectBodySchema } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import * as projectService from "@/lib/projects/service";

/** GET /api/v1/workspaces/{ws}/projects — list projects (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const projects = await projectService.listForWorkspace(auth.ctx, workspace.id);
    return apiOk(projects.filter((project) => project.archivedAt === null));
  });
}

/** POST /api/v1/workspaces/{ws}/projects — create a project (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, createProjectBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    const created = await projectService.create(auth.ctx, workspace.id, body.data);
    return apiOk(created, 201);
  });
}
