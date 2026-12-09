import { type MockApiResponse, mockApi } from "@/lib/mock/api";

type RouteContext = { params: Promise<{ path: string[] }> };

function notFound(): Response {
  return Response.json({ ok: false, error: { code: "not_found", message: "Unknown mock endpoint" } } satisfies MockApiResponse<never>, {
    status: 404,
  });
}

function ok(data: unknown): Response {
  return Response.json({ ok: true, data } satisfies MockApiResponse<unknown>);
}

function maybe(data: unknown): Response {
  return data === undefined || data === null ? notFound() : ok(data);
}

/**
 * Read-only fixture API used by demos and the screenshot smoke job.
 * Paths mirror the documented list in README.md:
 *   /workspaces, /workspaces/:slug[/projects|/issues|/issue/:key|/spaces|/pages/:space|/notifications]
 *   /admin[/users|/workspaces|/audit|/health], /announcements, /me
 */
export async function GET(request: Request, { params }: RouteContext) {
  const { path } = await params;
  const [resource, second, third, fourth] = path;
  const url = new URL(request.url);

  switch (resource) {
    case "me":
      return ok(await mockApi.currentUser());

    case "workspaces": {
      if (!second) return ok(await mockApi.workspaces());
      const workspace = await mockApi.workspace(second);
      if (!workspace) return notFound();
      if (!third) return ok(workspace);
      switch (third) {
        case "projects":
          return ok(await mockApi.projects(workspace.id));
        case "issues":
          return ok(await mockApi.issues(workspace.id, url.searchParams.get("project") ?? undefined));
        case "issue":
          return fourth ? maybe(await mockApi.issue(workspace.id, fourth)) : notFound();
        case "spaces":
          return ok(await mockApi.spaces(workspace.id));
        case "pages":
          return ok(await mockApi.pages(workspace.id, fourth));
        case "notifications":
          return ok(await mockApi.notifications(workspace.id));
        default:
          return notFound();
      }
    }

    case "admin": {
      if (!second) return ok(await mockApi.adminOverview());
      switch (second) {
        case "users":
          return ok(await mockApi.adminUsers());
        case "workspaces":
          return ok(await mockApi.adminWorkspaces());
        case "audit":
          return ok(await mockApi.adminAudit());
        case "health":
          return ok(await mockApi.adminHealth());
        default:
          return notFound();
      }
    }

    case "announcements":
      return ok(await mockApi.announcements());

    default:
      return notFound();
  }
}
