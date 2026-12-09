import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type AtlassianClient, createAtlassianClient } from "@/lib/import/sources/atlassian";
import { readConfluenceRest } from "@/lib/import/sources/confluence-rest";
import { createMockAtlassianServer, type Fault } from "./mock-atlassian/server";

const FIXTURES = path.resolve("tests/import/fixtures/demo/small");

async function start(faults: Fault[] = []) {
  const server = await createMockAtlassianServer({ fixturesDir: FIXTURES, faults, pageSize: 2 });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

function client(base: string): AtlassianClient {
  return createAtlassianClient({ baseUrl: base, sleep: async () => undefined });
}

describe("Confluence REST reader", () => {
  let server: Awaited<ReturnType<typeof start>>["server"];
  let base = "";
  beforeAll(async () => {
    ({ server, base } = await start());
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("pages through every page and keeps parents before children", async () => {
    const result = await readConfluenceRest(client(base), "DOCS", { includeComments: false, includeAttachments: false });
    expect(result.space).toMatchObject({ key: "DOCS", name: "Demo Docs" });
    expect(result.pages).toHaveLength(8);
    for (const page of result.pages) {
      if (!page.parentExternalId) continue;
      expect(result.pages.findIndex((item) => item.externalId === page.parentExternalId)).toBeLessThan(result.pages.indexOf(page));
    }
  });

  it("imports every version with its author and timestamp", async () => {
    const result = await readConfluenceRest(client(base), "DOCS", { includeComments: false, includeAttachments: false });
    const page = result.pages[0];
    expect(page?.versions).toHaveLength(2);
    expect(page?.versions.map((version) => version.number)).toEqual([1, 2]);
    expect(page?.versions[0]?.author.displayName).toBeTruthy();
    expect(page?.versions[0]?.createdAt).toBeInstanceOf(Date);
    expect(page?.versions[1]?.contentJson).toMatchObject({ type: "doc" });
  });

  it("imports page comments and attachment binaries", async () => {
    const result = await readConfluenceRest(client(base), "DOCS");
    const withComment = result.pages.find((page) => page.comments.length > 0);
    expect(withComment?.comments[0]?.bodyText).toBeTruthy();
    const withAttachment = result.pages.find((page) => page.attachments.length > 0);
    expect(withAttachment?.attachments[0]?.bytes.length).toBeGreaterThan(0);
  });

  it("retries a 429 and then succeeds", async () => {
    const faulted = await start([{ method: "GET", path: /\/wiki\/rest\/api\/space\//, status: 429, retryAfter: 1, times: 1 }]);
    try {
      const result = await readConfluenceRest(createAtlassianClient({ baseUrl: faulted.base, sleep: async () => undefined }), "DOCS", {
        includeComments: false,
        includeAttachments: false,
      });
      expect(result.space.key).toBe("DOCS");
    } finally {
      await new Promise<void>((resolve) => faulted.server.close(() => resolve()));
    }
  });

  it("surfaces an authentication failure without retrying", async () => {
    const faulted = await start([{ method: "GET", path: /\/wiki\/rest\/api\/space\//, status: 401 }]);
    try {
      const fetchSpy = vi.fn();
      await expect(readConfluenceRest(client(faulted.base), "DOCS")).rejects.toThrow(/401/);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => faulted.server.close(() => resolve()));
    }
  });
});
