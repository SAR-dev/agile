import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildModel, readTree, renderFixtures, writeFixtures } from "../../scripts/import-fixtures/generate";

const GOLDEN = path.resolve("tests/import/fixtures/demo/small");

describe("demo fixtures", () => {
  it("regenerates the committed golden files byte for byte", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "import-fixtures-"));
    try {
      await writeFixtures(dir, "small", 42);
      expect(await readTree(dir)).toEqual(await readTree(GOLDEN));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("differs when the seed or size changes", () => {
    expect(JSON.stringify(buildModel("small", 42))).not.toBe(JSON.stringify(buildModel("small", 43)));
    expect(String(renderFixtures(buildModel("small", 42))["manifest.json"])).toContain('"tickets": 25');
  });

  it("keeps the manifest counts consistent with the generated sources", () => {
    const model = buildModel("small", 42);
    const manifest = JSON.parse(String(renderFixtures(model)["manifest.json"] ?? "{}"));
    expect(manifest.jira.tickets).toBe(model.jira.tickets.length);
    expect(manifest.confluence.pages).toBe(model.confluence.pages.length);
    expect(manifest.confluence.comments).toBe(model.confluence.pages.reduce((sum, page) => sum + page.comments.length, 0));
  });
});
