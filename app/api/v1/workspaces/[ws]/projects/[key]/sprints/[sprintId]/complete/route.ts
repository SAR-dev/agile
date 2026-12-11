import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { completeSprintBodySchema } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import { completeSprint } from "@/lib/sprints/lifecycle";

/** POST /api/v1/workspaces/{ws}/projects/{key}/sprints/{id}/complete — complete a sprint (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string; key: string; sprintId: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key, sprintId } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, completeSprintBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    return apiOk(await completeSprint(auth.ctx, workspace.id, key, sprintId, body.data));
  });
}
