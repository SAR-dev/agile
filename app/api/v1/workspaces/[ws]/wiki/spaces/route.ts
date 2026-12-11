import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { listSpaces } from "@/lib/wiki/spaces";

/** GET /api/v1/workspaces/{ws}/wiki/spaces — spaces the caller can see (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk((await listSpaces(auth.ctx, workspace.id)).filter((space) => space.access !== "none"));
  });
}
