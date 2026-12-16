import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { setStatusBodySchema } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import { setStatus } from "@/lib/issues/update";

/** POST /api/v1/workspaces/{ws}/issues/{key}/status — transition status (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string; issueKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, issueKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, setStatusBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    return apiOk(await setStatus(auth.ctx, workspace.id, issueKey, body.data.status, { confirmBlocked: body.data.confirmBlocked }));
  });
}
