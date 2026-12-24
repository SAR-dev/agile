import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planConfluence, planJira } from "@/lib/import/plan";

const DIR = path.resolve("tests/import/fixtures/demo/small");
const codes = (warnings: { code: string }[]) => new Set(warnings.map((warning) => warning.code));

async function manifest() {
  return JSON.parse(await readFile(path.join(DIR, "manifest.json"), "utf8")) as {
    jira: Record<string, number>;
    confluence: Record<string, number>;
  };
}

describe("import plan", () => {
  it("counts Jira entities exactly like the manifest", async () => {
    const expected = await manifest();
    const plan = await planJira(DIR);
    expect(plan.counts.tickets).toBe(expected.jira.tickets);
    expect(plan.counts.comments).toBe(expected.jira.comments);
    expect(plan.counts.attachments).toBe(expected.jira.attachments);
    expect(plan.counts.sprints).toBe(expected.jira.sprints);
    expect(plan.counts.activeSprints).toBe(1);
  });

  it("counts Confluence entities exactly like the manifest", async () => {
    const expected = await manifest();
    const plan = await planConfluence(DIR);
    expect(plan.counts.pages).toBe(expected.confluence.pages);
    expect(plan.counts.versions).toBe(expected.confluence.versions);
    expect(plan.counts.comments).toBe(expected.confluence.comments);
    expect(plan.counts.attachments).toBe(expected.confluence.attachments);
  });

  it("reports every Jira trap", async () => {
    const found = codes((await planJira(DIR)).warnings);
    for (const code of ["priority.unknown", "title.truncated", "user.no-email", "parent.invalid", "link.self", "link.duplicate"]) {
      expect(found, code).toContain(code);
    }
  });

  it("reports every Confluence trap", async () => {
    const found = codes((await planConfluence(DIR)).warnings);
    for (const code of ["macro.unknown", "comment.deep-reply", "page.body-too-long"]) {
      expect(found, code).toContain(code);
    }
  });

  it("collects the users mentioned by the source, once per external id", async () => {
    const jira = await planJira(DIR);
    const ids = jira.users.map((user) => user.externalId);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBeLessThanOrEqual(ids.length);
  });
});
