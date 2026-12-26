import { apiError, apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { updateTicketBodySchema } from "@/lib/api/schemas";
import { parseBody } from "@/lib/auth/http";
import { ValidationError } from "@/lib/errors";
import { getByKey } from "@/lib/tickets/read-model";
import { archive, update } from "@/lib/tickets/update";

/** GET /api/v1/workspaces/{ws}/tickets/{key} — one ticket with full detail (read scope). */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string; ticketKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, ticketKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await getByKey(auth.ctx, workspace.id, ticketKey));
  });
}

/** PATCH /api/v1/workspaces/{ws}/tickets/{key} — partial update (write scope). */
export async function PATCH(request: Request, { params }: { params: Promise<{ ws: string; ticketKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, ticketKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const body = await parseBody(request, updateTicketBodySchema);
    if (!body.ok) return apiError(new ValidationError("Invalid request body"));
    return apiOk(await update(auth.ctx, workspace.id, ticketKey, body.data));
  });
}

/** DELETE /api/v1/workspaces/{ws}/tickets/{key} — archive the ticket (write scope). */
export async function DELETE(request: Request, { params }: { params: Promise<{ ws: string; ticketKey: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws, ticketKey } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    return apiOk(await archive(auth.ctx, workspace.id, ticketKey));
  });
}
