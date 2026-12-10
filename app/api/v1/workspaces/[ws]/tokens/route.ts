import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { createTokenBodySchema } from "@/lib/api/schemas";
import { createToken, listTokens } from "@/lib/api/tokens";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";

/** GET /api/v1/workspaces/{ws}/tokens — list tokens (workspace owners; write scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await listTokens(auth.ctx, workspace.id));
  });
}

/** POST /api/v1/workspaces/{ws}/tokens — mint a token; plaintext returned once (write scope). */
export async function POST(request: Request, { params }: { params: Promise<{ ws: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, createTokenBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    const created = await createToken(auth.ctx, workspace.id, body.data);
    return apiOk({ ...created.token, plainToken: created.plainToken }, 201);
  });
}
