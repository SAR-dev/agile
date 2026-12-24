import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createMockAtlassianServer, type Fault } from "./mock-atlassian/server";

const FIXTURES = path.resolve("tests/import/fixtures/demo/small");
const running: Array<{ close: (callback?: (error?: Error) => void) => void }> = [];

async function start(faults: Fault[] = []) {
  const requests: string[] = [];
  const server = await createMockAtlassianServer({ fixturesDir: FIXTURES, faults, onRequest: (_method, url) => requests.push(url) });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  running.push(server);
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, requests };
}

afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("mock Atlassian server", () => {
  it("serves the Jira project and paged ticket search", async () => {
    const { base } = await start();
    const project = await (await fetch(`${base}/rest/api/3/project/ENG`)).json();
    expect(project.key).toBe("ENG");

    const page = await (await fetch(`${base}/rest/api/3/search/jql?startAt=0&maxResults=10`)).json();
    expect(page.tickets).toHaveLength(10);
    expect(page.total).toBe(25);
    expect(page.isLast).toBeUndefined();
    const last = await (await fetch(`${base}/rest/api/3/search/jql?startAt=20&maxResults=10`)).json();
    expect(last.tickets).toHaveLength(5);
    expect(last.isLast).toBe(true);
  });

  it("serves a single ticket and 404s unknown ids", async () => {
    const { base } = await start();
    const ticket = await (await fetch(`${base}/rest/api/3/ticket/ENG-1`)).json();
    expect(ticket.key).toBe("ENG-1");
    expect((await fetch(`${base}/rest/api/3/ticket/ENG-9999`)).status).toBe(404);
  });

  it("serves Confluence spaces and content", async () => {
    const { base } = await start();
    expect((await (await fetch(`${base}/wiki/rest/api/space/DOCS`)).json()).key).toBe("DOCS");
    const list = await (await fetch(`${base}/wiki/rest/api/content`)).json();
    expect(list.results.length).toBeGreaterThan(0);
    const page = await (await fetch(`${base}/wiki/rest/api/content/${list.results[0].id}`)).json();
    expect(page.id).toBe(list.results[0].id);
  });

  it("injects declarative faults with Retry-After", async () => {
    const { base } = await start([{ method: "GET", path: /search\/jql/, status: 429, retryAfter: 1, times: 1 }]);
    const limited = await fetch(`${base}/rest/api/3/search/jql`);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("1");
    expect((await fetch(`${base}/rest/api/3/search/jql`)).status).toBe(200);
  });

  it("records every request so tests can prove what was contacted", async () => {
    const { base, requests } = await start();
    await fetch(`${base}/rest/api/3/project/ENG`);
    await fetch(`${base}/unknown/path`);
    expect(requests).toEqual(["/rest/api/3/project/ENG", "/unknown/path"]);
  });
});
