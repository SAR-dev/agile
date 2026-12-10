import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import * as projectService from "@/lib/projects/service";

/** GET /api/v1/workspaces/{ws}/projects/{key} — one project (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; key: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, key } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const project = await projectService.getScoped(auth.ctx, workspace.id, key);
    return apiOk(project);
  });
}
