import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { revokeToken } from "@/lib/api/tokens";

/** DELETE /api/v1/workspaces/{ws}/tokens/{id} — revoke a token immediately (write scope). */
export async function DELETE(request: Request, { params }: { params: Promise<{ ws: string; id: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, id } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await revokeToken(auth.ctx, workspace.id, id));
  });
}
