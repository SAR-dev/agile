import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { getPage } from "@/lib/wiki/read-model";

/** GET /api/v1/workspaces/{ws}/wiki/spaces/{space}/pages/{pageId} — one published page (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, space, pageId } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    // API reads are not human views.
    return apiOk(await getPage(auth.ctx, workspace.id, space, pageId, { countView: false }));
  });
}
