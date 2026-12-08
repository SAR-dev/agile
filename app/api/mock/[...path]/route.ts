import { type MockApiResponse, mockApi } from "@/lib/mock/api";

type RouteContext = { params: Promise<{ path: string[] }> };

function notFound(): Response {
  return Response.json({ ok: false, error: { code: "not_found", message: "Unknown mock endpoint" } } satisfies MockApiResponse<never>, {
    status: 404,
  });
}

export async function GET(request: Request, { params }: RouteContext) {
  const { path } = await params;
  const [resource, slug, detail] = path;
  const url = new URL(request.url);
  const workspace = slug ? await mockApi.workspace(slug) : undefined;
  let data: unknown;

  switch (resource) {
    case "workspaces":
      data = slug ? (workspace ?? null) : await mockApi.workspaces();
      break;
    case "me":
      data = await mockApi.currentUser();
      break;
    case "projects":
      data = workspace ? await mockApi.projects(workspace.id) : null;
      break;
    case "issues": {
      const project = url.searchParams.get("project") ?? undefined;
      data = workspace ? await mockApi.issues(workspace.id, project) : null;
      break;
    }
    case "issue":
      data = workspace && slug ? await mockApi.issue(workspace.id, slug) : null;
      break;
    case "spaces":
      data = workspace ? await mockApi.spaces(workspace.id) : null;
      break;
    case "pages":
      data = workspace ? await mockApi.pages(workspace.id, detail) : null;
      break;
    case "notifications":
      data = workspace ? await mockApi.notifications(workspace.id) : null;
      break;
    case "admin":
      switch (slug) {
        case "audit":
          data = await mockApi.adminAudit();
          break;
        case "health":
          data = await mockApi.adminHealth();
          break;
        case "users":
          data = await mockApi.adminUsers();
          break;
        case "workspaces":
          data = await mockApi.adminWorkspaces();
          break;
        default:
          return notFound();
      }
      break;
    case "announcements":
      data = await mockApi.announcements();
      break;
    default:
      return notFound();
  }

  if (data === null) return notFound();
  return Response.json({ ok: true, data } satisfies MockApiResponse<unknown>);
}
