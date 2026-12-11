import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { updateIssueBodySchema } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import { getByKey } from "@/lib/issues/read-model";
import { archive, update } from "@/lib/issues/update";

/** GET /api/v1/workspaces/{ws}/issues/{key} — one issue with full detail (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; issueKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, issueKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await getByKey(auth.ctx, workspace.id, issueKey));
  });
}

/** PATCH /api/v1/workspaces/{ws}/issues/{key} — partial update (write scope). */
export async function PATCH(request: Request, { params }: { params: Promise<{ ws: string; issueKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, issueKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, updateIssueBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    return apiOk(await update(auth.ctx, workspace.id, issueKey, body.data));
  });
}

/** DELETE /api/v1/workspaces/{ws}/issues/{key} — archive the issue (write scope). */
export async function DELETE(request: Request, { params }: { params: Promise<{ ws: string; issueKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, issueKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await archive(auth.ctx, workspace.id, issueKey));
  });
}
