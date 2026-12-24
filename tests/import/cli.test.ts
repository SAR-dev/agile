import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseImportArgs, runImport } from "@/lib/import/cli";
import { resetTestDb } from "../factories/test-db";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));

const FIXTURES = path.resolve("tests/import/fixtures/demo/small");

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("import CLI", () => {
  it("plans a dry run against the demo fixtures and writes nothing", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const code = await runImport(["--source", "jira", "--input", FIXTURES, "--workspace", "demo", "--dry-run"]);
    expect(code).toBe(0);
    const output = log.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(output).toContain("tickets: 25");
    expect(output).toContain("users:");
    expect(output).toContain("Dry run: nothing was written.");
    const { importRefs } = await import("@/db/schema/import");
    const { db } = await import("@/db/index");
    expect(await db.select().from(importRefs)).toHaveLength(0);
  });

  it("refuses to write until the write stage exists", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await runImport(["--source", "confluence", "--input", FIXTURES, "--workspace", "demo"])).toBe(2);
  });

  it("requires source, input and workspace", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await runImport(["--source", "jira", "--dry-run"])).toBe(2);
  });

  it("parses flags and rejects unknown ones", () => {
    expect(parseImportArgs(["--source", "jira", "--workspace", "demo", "--dry-run", "--create-users"])).toMatchObject({
      source: "jira",
      workspace: "demo",
      dryRun: true,
      createUsers: true,
    });
    expect(() => parseImportArgs(["--nope"])).toThrow("Unknown argument");
    expect(() => parseImportArgs(["--source"])).toThrow("needs a value");
    expect(() => parseImportArgs(["--source", "bitbucket"])).toThrow("Unknown source");
  });
});
