import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseImportArgs, runImport } from "@/lib/import/cli";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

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

  it("plans a dry run from a CSV file", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const csv = path.join(FIXTURES, "jira/csv/export.csv");
    expect(await runImport(["--source", "jira", "--input", csv, "--workspace", "demo", "--dry-run"])).toBe(0);
    expect(log.mock.calls.map((call) => call.join(" ")).join("\n")).toContain("tickets: 25");
  });

  it("needs --input for a dry run, but not for a REST import", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const rest = ["--source", "jira", "--workspace", "demo", "--base-url", "http://127.0.0.1:1"];
    expect(await runImport([...rest, "--dry-run"])).toBe(2);
    expect(error).toHaveBeenLastCalledWith("--dry-run reads an export, so it needs --input.");
    const owner = await createUser({ email: "cli-owner@example.test" });
    await createWorkspace({ ownerId: owner.id, slug: "demo" });
    // Gets past the input check and stops at the next requirement.
    expect(await runImport([...rest, "--user", owner.email])).toBe(2);
    expect(error).toHaveBeenLastCalledWith("--project <KEY> is required when importing Jira over REST.");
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
