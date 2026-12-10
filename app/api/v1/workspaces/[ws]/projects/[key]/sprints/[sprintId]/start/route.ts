import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { startSprint } from "@/lib/sprints/lifecycle";

/** POST /api/v1/workspaces/{ws}/projects/{key}/sprints/{id}/start — start a sprint (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string; key: string; sprintId: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key, sprintId } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await startSprint(auth.ctx, workspace.id, key, sprintId));
  });
}
