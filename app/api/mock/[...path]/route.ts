import { env } from "@/lib/env";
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
 * Paths mirror the documented list in docs/mock-api.md:
 *   /workspaces, /workspaces/:slug[/projects[/:key[/fields|/releases|/components|/labels|/sprints|/members|/roadmap|/ticket-templates|/baselines|/meetings|/access-requests]]|
 *     /meetings[?project=KEY]|/tickets|/ticket/:key[/worklogs|/attachments|/watchers|/checklists|/devlinks|/comments[/closed|/:rootId/replies]]|/spaces[/:key]|/pages[/:space[/:page[/versions]]]|
 *     /templates|/project-templates|/integrations|/automation-runs|/notifications|/members|/invites|/sessions|/storage|/people|/statuses|/types|
 *     /saved-filters|/dashboard|/search|/tokens|/webhooks|/deliveries|/automations]
 *   /invites/:token, /admin[/users|/workspaces|/audit|/health|/activity], /announcements, /me
 */
export async function GET(request: Request, { params }: RouteContext) {
  // Fixtures are for demos/screenshots only — never serve them in production
  // unless the operator explicitly opts in (CI e2e runs a production build).
  if (env.NODE_ENV === "production" && !env.ALLOW_MOCK_API) return notFound();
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
        case "projects": {
          if (!tail[0]) return ok(await mockApi.projects(workspace.id));
          const project = await mockApi.project(workspace.id, tail[0]);
          if (!project) return notFound();
          switch (tail[1]) {
            case undefined:
              return ok(project);
            case "fields":
              return ok(await mockApi.fields(workspace.id, tail[0]));
            case "releases":
              return ok(await mockApi.releases(workspace.id, tail[0]));
            case "components":
              return ok(await mockApi.components(workspace.id, tail[0]));
            case "labels":
              return ok(await mockApi.labels(workspace.id, tail[0]));
            case "sprints":
              return ok(await mockApi.sprints(workspace.id, tail[0]));
            case "members":
              return ok(await mockApi.projectMembers(workspace.id, tail[0]));
            case "roadmap":
              return ok(await mockApi.roadmap(workspace.id, tail[0]));
            case "ticket-templates":
              return ok(await mockApi.ticketTemplates(workspace.id, tail[0]));
            case "baselines":
              return ok(await mockApi.baselines(workspace.id, tail[0]));
            case "meetings":
              return ok(await mockApi.meetings(workspace.id, tail[0]));
            case "access-requests":
              return ok(await mockApi.accessRequests(workspace.id, tail[0]));
            default:
              return notFound();
          }
        }
        case "meetings":
          return ok(await mockApi.workspaceMeetings(workspace.id, url.searchParams.get("project") ?? undefined));
        case "tickets":
          return ok(await mockApi.tickets(workspace.id, url.searchParams.get("project") ?? undefined));
        case "ticket": {
          if (!tail[0]) return notFound();
          if (tail[1] === "worklogs") return ok(await mockApi.worklogs(workspace.id, tail[0]));
          if (tail[1] === "checklists") return ok(await mockApi.ticketChecklists(workspace.id, tail[0]));
          if (tail[1] === "devlinks") return ok(await mockApi.ticketDevLinks(workspace.id, tail[0]));
          if (tail[1] === "attachments") return ok(await mockApi.ticketAttachments(workspace.id, tail[0]));
          if (tail[1] === "watchers") return ok(await mockApi.ticketWatchers(workspace.id, tail[0]));
          if (tail[1] === "comments") {
            if (tail[2] === undefined) {
              return maybe(
                await mockApi.comments(workspace.id, tail[0], {
                  cursor: url.searchParams.get("cursor"),
                  commentId: url.searchParams.get("comment"),
                }),
              );
            }
            if (tail[2] === "closed" && tail[3] === undefined) {
              return maybe(
                await mockApi.closedComments(workspace.id, tail[0], {
                  cursor: url.searchParams.get("cursor"),
                  commentId: url.searchParams.get("comment"),
                }),
              );
            }
            if (tail[3] === "replies") {
              return maybe(await mockApi.commentReplies(workspace.id, tail[0], tail[2], { cursor: url.searchParams.get("cursor") }));
            }
            return notFound();
          }
          return tail[1] ? notFound() : maybe(await mockApi.ticket(workspace.id, tail[0]));
        }
        case "templates":
          return ok(await mockApi.templates(workspace.id));
        case "automation-runs":
          return ok(await mockApi.automationRuns(workspace.id));
        case "project-templates":
          return ok(await mockApi.projectTemplates(workspace.id));
        case "integrations":
          return ok(await mockApi.integrations(workspace.id));
        case "statuses":
          return ok(await mockApi.statuses(workspace.id));
        case "types":
          return ok(await mockApi.ticketTypes(workspace.id));
        case "saved-filters":
          return ok(await mockApi.savedFilters(workspace.id));
        case "dashboard":
          return ok(await mockApi.dashboard(workspace.id));
        case "search":
          return ok(await mockApi.search(workspace.id, url.searchParams.get("q") ?? ""));
        case "tokens":
          return ok(await mockApi.tokens(workspace.id));
        case "webhooks":
          return ok(await mockApi.webhooks(workspace.id));
        case "deliveries":
          return ok(await mockApi.deliveries(workspace.id));
        case "automations":
          return ok(await mockApi.automations(workspace.id));
        case "spaces":
          return tail[0] ? maybe(await mockApi.space(workspace.id, tail[0])) : ok(await mockApi.spaces(workspace.id));
        case "pages":
          if (!tail[0]) return ok(await mockApi.pages(workspace.id));
          if (!tail[1]) return ok(await mockApi.pages(workspace.id, tail[0]));
          if (tail[2] === "versions") {
            const versions = await mockApi.pageVersions(tail[1]);
            return versions ? ok(versions) : notFound();
          }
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
        case "activity":
          return ok(await mockApi.adminActivity());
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
