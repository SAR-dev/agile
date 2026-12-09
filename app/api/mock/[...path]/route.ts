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
 *   /workspaces, /workspaces/:slug[/projects[/:key]|/issues|/issue/:key|/spaces[/:key]|
 *     /pages[/:space[/:page[/versions]]]|/notifications|/members|/invites|/sessions|/storage|/people]
 *   /invites/:token, /admin[/users|/workspaces|/audit|/health], /announcements, /me
 */
export async function GET(request: Request, { params }: RouteContext) {
  const { path } = await params;
  const [resource, second, ...rest] = path;
  const url = new URL(request.url);

  switch (resource) {
    case "me":
      return ok(await mockApi.currentUser());

    case "workspaces": {
      if (!second) return ok(await mockApi.workspaces());
      const workspace = await mockApi.workspace(second);
      if (!workspace) return notFound();
      const [section, ...tail] = rest;
      if (!section) return ok(workspace);
      switch (section) {
        case "people":
          return ok(await mockApi.people());
        case "projects":
          return tail[0] ? maybe(await mockApi.project(workspace.id, tail[0])) : ok(await mockApi.projects(workspace.id));
        case "issues":
          return ok(await mockApi.issues(workspace.id, url.searchParams.get("project") ?? undefined));
        case "issue":
          return tail[0] ? maybe(await mockApi.issue(workspace.id, tail[0])) : notFound();
        case "spaces":
          return tail[0] ? maybe(await mockApi.space(workspace.id, tail[0])) : ok(await mockApi.spaces(workspace.id));
        case "pages":
          if (!tail[0]) return ok(await mockApi.pages(workspace.id));
          if (!tail[1]) return ok(await mockApi.pages(workspace.id, tail[0]));
          if (tail[2] === "versions") return ok(await mockApi.pageVersions(tail[1]));
          return maybe(await mockApi.page(workspace.id, tail[0], tail[1]));
        case "notifications":
          return ok(await mockApi.notifications(workspace.id));
        case "members":
          return ok(await mockApi.members(workspace.id));
        case "invites":
          return ok(await mockApi.invites(workspace.id));
        case "sessions":
          return ok(await mockApi.sessions());
        case "storage":
          return ok({ files: await mockApi.storageFiles(workspace.id), usedBytes: await mockApi.storageUsed(workspace.id) });
        default:
          return notFound();
      }
    }

    case "invites":
      return second ? maybe(await mockApi.pendingInvite(second)) : notFound();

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
