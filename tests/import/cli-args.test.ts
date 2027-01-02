import { describe, expect, it } from "vitest";
import { parseImportArgs } from "@/lib/import/cli";

describe("parseImportArgs", () => {
  it("parses every flag and valued option", () => {
    const parsed = parseImportArgs([
      "--source",
      "jira",
      "--input",
      "/tmp/fixture",
      "--workspace",
      "demo",
      "--dry-run",
      "--create-users",
      "--update",
      "--verify",
      "--fallback-user",
      "owner@example.test",
      "--report-dir",
      "/tmp/reports",
      "--space-key",
      "DOCS",
      "--user",
      "admin@example.test",
      "--base-url",
      "https://jira.test",
      "--project",
      "ENG",
    ]);
    expect(parsed).toEqual({
      source: "jira",
      inputDir: "/tmp/fixture",
      workspace: "demo",
      dryRun: true,
      createUsers: true,
      update: true,
      verify: true,
      fallbackUser: "owner@example.test",
      reportDir: "/tmp/reports",
      spaceKey: "DOCS",
      user: "admin@example.test",
      baseUrl: "https://jira.test",
      project: "ENG",
    });
  });

  it("returns help for -h and --help, taking precedence", () => {
    expect(parseImportArgs(["--help"])).toEqual({ help: true });
    expect(parseImportArgs(["--source", "jira", "-h"])).toEqual({ help: true });
  });

  it("rejects unknown flags and sources", () => {
    expect(() => parseImportArgs(["--nope"])).toThrow("Unknown argument: --nope");
    expect(() => parseImportArgs(["--source", "github"])).toThrow("Unknown source: github");
  });

  it("rejects missing values and flag-like values", () => {
    expect(() => parseImportArgs(["--source"])).toThrow("--source needs a value");
    expect(() => parseImportArgs(["--workspace", "--dry-run"])).toThrow("--workspace needs a value");
  });

  it("returns an empty object for no arguments", () => {
    expect(parseImportArgs([])).toEqual({});
  });
});
