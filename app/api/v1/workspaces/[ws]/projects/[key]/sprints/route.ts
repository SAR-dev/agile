import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { createSprintBodySchema } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import { createSprint } from "@/lib/sprints/lifecycle";
import { listForProject } from "@/lib/sprints/queries";

/** GET /api/v1/workspaces/{ws}/projects/{key}/sprints — list sprints (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; key: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await listForProject(auth.ctx, workspace.id, key));
  });
}

/** POST /api/v1/workspaces/{ws}/projects/{key}/sprints — create a sprint (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string; key: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, createSprintBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    return apiOk(await createSprint(auth.ctx, workspace.id, key, body.data), 201);
  });
}
