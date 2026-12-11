import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { listTree } from "@/lib/wiki/pages";

/** GET /api/v1/workspaces/{ws}/wiki/spaces/{space}/pages — page tree (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; space: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, space } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await listTree(auth.ctx, workspace.id, space));
  });
}
