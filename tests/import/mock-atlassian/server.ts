/**
 * Mock Atlassian server for importer tests (T2 in docs/jira-confluence-migration.md).
 *
 * Serves the committed demo fixtures over the real REST paths, so the importer
 * can be pointed at it with --base-url. Paging is deliberately small, and fault
 * injection is declared per test.
 *
 *   pnpm import:mock --fixtures tests/import/fixtures/demo/small --port 4010
 */

import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";

type FixtureUser = { accountId: string; displayName: string; emailAddress?: string };
type FixtureVersion = { number: number; message: string | null; by: FixtureUser; when: string; body: string };
type FixtureComment = { id: string; author: FixtureUser; body: string; created: string; parentId: string | null };
type FixtureAttachment = { id: string; filename: string; mediaType: string; size: number; version: number };
type FixturePage = {
  id: string;
  title: string;
  spaceKey: string;
  parentId: string | null;
  bodyStorage: string;
  versions: FixtureVersion[];
  comments: FixtureComment[];
  attachments: FixtureAttachment[];
};
type Fixtures = {
  project: { key: string };
  tickets: Array<{ key: string; id: string; fields: Record<string, unknown> }>;
  sprints: Array<{ id: number; name: string; state: string; startDate?: string; endDate?: string; goal?: string }>;
  space: { key: string; name: string };
  pages: FixturePage[];
};

export type Fault = { method: string; path: RegExp; status: number; retryAfter?: number; times?: number };
export type MockOptions = {
  fixturesDir: string;
  /** Every request the server received, for assertions like SSRF checks. */
  onRequest?: (method: string, url: string) => void;
  /** Deterministic faults (429 with Retry-After, 5xx, 401...). */
  faults?: Fault[];
  /** Page size for Confluence content paging; small to exercise `_links.next`. */
  pageSize?: number;
};

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  status,
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});
const errorBody = (message: string) => ({ errorMessages: [message], errors: {} });

const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function loadFixtures(fixturesDir: string): Promise<Fixtures> {
  const read = async (file: string) => JSON.parse(await readFile(path.join(fixturesDir, file), "utf8"));
  return {
    project: await read("jira/project.json"),
    tickets: await read("jira/tickets.json"),
    sprints: await read("jira/sprints.json"),
    space: await read("confluence/space.json"),
    pages: await read("confluence/pages.json"),
  };
}

export async function createMockAtlassianServer(options: MockOptions): Promise<Server> {
  const fixtures = await loadFixtures(options.fixturesDir);
  const faults = [...(options.faults ?? [])];
  const pageSize = options.pageSize ?? 2;
  const serveTicket = (ticket: Fixtures["tickets"][number]) => ({
    ...ticket,
    fields: {
      ...ticket.fields,
      attachment: ((ticket.fields as { attachment?: { id: string }[] }).attachment ?? []).map((attachment) => ({
        ...attachment,
        content: `/rest/api/3/attachment/content/${attachment.id}`,
      })),
    },
  });
  const ancestorsOf = (page: FixturePage): { id: string; title: string }[] => {
    const chain: { id: string; title: string }[] = [];
    let current = page;
    while (current.parentId) {
      const parent = fixtures.pages.find((item) => item.id === current.parentId);
      if (!parent) break;
      chain.unshift({ id: parent.id, title: parent.title });
      current = parent;
    }
    return chain;
  };

  return createServer((request, response) => {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", "http://localhost");
    options.onRequest?.(method, url.pathname + url.search);

    const send = ({ status, headers, body }: { status: number; headers: Record<string, string>; body: string | Buffer }) => {
      response.writeHead(status, headers);
      response.end(body);
    };

    const fault = faults.find((item) => item.method === method && item.path.test(url.pathname));
    if (fault) {
      if (fault.times !== undefined) {
        fault.times -= 1;
        if (fault.times <= 0) faults.splice(faults.indexOf(fault), 1);
      }
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (fault.retryAfter !== undefined) headers["retry-after"] = String(fault.retryAfter);
      send({ ...json(fault.status, errorBody("Injected fault")), headers });
      return;
    }

    const parts = url.pathname.split("/").filter(Boolean);

    // --- Jira -----------------------------------------------------------------
    if (parts[0] === "rest" && parts[1] === "api" && parts[2] === "3") {
      if (parts[3] === "project" && parts[4] === fixtures.project.key) return send(json(200, fixtures.project));
      if (parts[3] === "search" && parts[4] === "jql") {
        const startAt = Number(url.searchParams.get("startAt") ?? 0);
        const maxResults = Number(url.searchParams.get("maxResults") ?? 50);
        const slice = fixtures.tickets.slice(startAt, startAt + maxResults).map(serveTicket);
        return send(
          json(200, {
            tickets: slice,
            startAt,
            maxResults,
            total: fixtures.tickets.length,
            ...(startAt + maxResults < fixtures.tickets.length ? {} : { isLast: true }),
          }),
        );
      }
      if (parts[3] === "ticket" && parts[4]) {
        const ticket = fixtures.tickets.find((item) => item.key === parts[4] || item.id === parts[4]);
        return ticket ? send(json(200, serveTicket(ticket))) : send(json(404, errorBody("Ticket does not exist")));
      }
      if (parts[3] === "attachment" && parts[4] === "content" && parts[5]) {
        const attachment = fixtures.tickets
          .flatMap((ticket) => (ticket.fields as { attachment?: { id: string; filename: string }[] }).attachment ?? [])
          .find((item) => item.id === parts[5]);
        if (!attachment) return send(json(404, errorBody("Attachment does not exist")));
        const body = attachment.filename.endsWith(".png") ? TINY_PNG : Buffer.from(`attachment ${attachment.filename}\n`);
        response.writeHead(200, {
          "content-type": attachment.filename.endsWith(".png") ? "image/png" : "text/plain",
          "content-length": body.length,
        });
        response.end(body);
        return;
      }
      return send(json(404, errorBody(`Unknown Jira path ${url.pathname}`)));
    }

    // --- Jira Agile (Jira Software) -------------------------------------------
    if (parts[0] === "rest" && parts[1] === "agile" && parts[2] === "1.0") {
      if (parts[3] === "board" && !parts[4]) return send(json(200, { values: [{ id: 1 }] }));
      if (parts[3] === "board" && parts[5] === "sprint") {
        return send(json(200, { values: fixtures.sprints, isLast: true }));
      }
      if (parts[3] === "sprint" && parts[4] && parts[5] === "ticket") {
        const sprintId = Number(parts[4]);
        // Deterministic membership: first sprint gets the first half, the second the rest.
        const half = Math.ceil(fixtures.tickets.length / 2);
        const keys = (sprintId === fixtures.sprints[0]?.id ? fixtures.tickets.slice(0, half) : fixtures.tickets.slice(half)).map(
          (ticket) => ({
            key: ticket.key,
          }),
        );
        return send(json(200, { tickets: keys }));
      }
      return send(json(404, errorBody(`Unknown Agile path ${url.pathname}`)));
    }

    // --- Confluence -----------------------------------------------------------
    if (parts[0] === "wiki" && parts[1] === "rest" && parts[2] === "api") {
      if (parts[3] === "space" && parts[4] === fixtures.space.key) {
        return send(json(200, { ...fixtures.space, description: { plain: { value: "Generated demo space" } } }));
      }
      if (parts[3] === "content" && !parts[4]) {
        const start = Number(url.searchParams.get("start") ?? 0);
        const limit = Number(url.searchParams.get("limit") ?? pageSize);
        const results = fixtures.pages.slice(start, start + limit).map((page) => ({
          id: page.id,
          title: page.title,
          type: "page",
          version: { number: page.versions.at(-1)?.number ?? 1 },
          ancestors: ancestorsOf(page),
        }));
        const nextStart = start + limit;
        return send(
          json(200, {
            results,
            start,
            limit,
            size: results.length,
            ...(nextStart < fixtures.pages.length
              ? {
                  _links: {
                    next: `/wiki/rest/api/content?spaceKey=${fixtures.space.key}&type=page&expand=version&start=${nextStart}&limit=${limit}`,
                  },
                }
              : {}),
          }),
        );
      }
      if (parts[3] === "content" && parts[4]) {
        const page = fixtures.pages.find((item) => item.id === parts[4]);
        if (!page) return send(json(404, errorBody("Content not found")));
        if (parts[5] === "version") {
          return send(json(200, { results: page.versions.map(({ number, message, by, when }) => ({ number, message, by, when })) }));
        }
        if (parts[5] === "child" && parts[6] === "comment") {
          return send(
            json(200, {
              results: page.comments.map((comment) => ({
                id: comment.id,
                body: { storage: { value: comment.body, representation: "storage" } },
                version: { by: comment.author, when: comment.created },
              })),
            }),
          );
        }
        if (parts[5] === "child" && parts[6] === "attachment") {
          return send(
            json(200, {
              results: page.attachments.map((attachment) => ({
                id: attachment.id,
                title: attachment.filename,
                metadata: { mediaType: attachment.mediaType },
                extensions: { fileSize: attachment.size },
                _links: { download: `/wiki/download/attachments/${page.id}/${attachment.filename}` },
              })),
            }),
          );
        }
        const requested = Number(url.searchParams.get("version") ?? "");
        const version = page.versions.find((item) => item.number === requested) ?? page.versions.at(-1);
        return send(
          json(200, {
            id: page.id,
            title: page.title,
            type: "page",
            ancestors: ancestorsOf(page),
            version: version ? { number: version.number, message: version.message, by: version.by, when: version.when } : undefined,
            body: { storage: { value: version?.body ?? page.bodyStorage, representation: "storage" } },
          }),
        );
      }
      return send(json(404, errorBody(`Unknown Confluence path ${url.pathname}`)));
    }
    if (parts[0] === "wiki" && parts[1] === "download" && parts[2] === "attachments" && parts[3] && parts[4]) {
      const filename = parts.slice(4).join("/");
      const body = filename.endsWith(".png") ? TINY_PNG : Buffer.from(`attachment ${filename} for page ${parts[3]}\n`);
      response.writeHead(200, { "content-type": filename.endsWith(".png") ? "image/png" : "text/plain", "content-length": body.length });
      response.end(body);
      return;
    }
    return send(json(404, errorBody(`Unknown path ${url.pathname}`)));
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const value = (flag: string): string | undefined => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const fixturesDir = path.resolve(value("--fixtures") ?? "tests/import/fixtures/demo/small");
  const port = Number(value("--port") ?? 4010);
  const server = await createMockAtlassianServer({ fixturesDir });
  server.listen(port, () => console.log(`Mock Atlassian server on http://localhost:${port} (fixtures: ${fixturesDir})`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
