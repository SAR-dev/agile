import { apiOk, apiRoute, apiWorkspace, isApiAuth, requireApi } from "@/lib/api/auth";
import { globalSearch } from "@/lib/search/service";

/**
 * GET /api/v1/workspaces/{ws}/search?q=… — full-text + JQL-lite search (read scope).
 * Query params: q (JQL-lite text), project, space, type, status, assignee (user id).
 */
export async function GET(request: Request, { params }: { params: Promise<{ ws: string }> }) {
  return apiRoute(async () => {
    const auth = await requireApi(request);
    if (!isApiAuth(auth)) return auth;
    const { ws } = await params;
    const workspace = await apiWorkspace(auth.ctx, ws);
    const search = new URL(request.url).searchParams;
    const hits = await globalSearch(auth.ctx, workspace.id, {
      q: search.get("q") ?? "",
      filters: {
        project: search.get("project") ?? undefined,
        space: search.get("space") ?? undefined,
        type: search.get("type") ?? undefined,
        status: search.get("status") ?? undefined,
        assignee: search.get("assignee") ?? undefined,
      },
      ticketLimit: search.get("ticketLimit") ? Number(search.get("ticketLimit")) : undefined,
      pageLimit: search.get("pageLimit") ? Number(search.get("pageLimit")) : undefined,
    });
    return apiOk(hits);
  });
}
