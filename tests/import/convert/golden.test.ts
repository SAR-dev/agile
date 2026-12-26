import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { descriptionJsonSchema } from "@/lib/tickets/description";
import { convertMicroFixture, MICRO_DIR } from "../../../scripts/import-fixtures/micro";

/**
 * T0 micro fixtures: one construct per directory with its checked-in expected
 * TipTap document. Regenerate only after reviewing the diff:
 *   pnpm import:golden
 */
describe("micro golden fixtures", () => {
  const dirs = readdirSync(MICRO_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  it("has fixtures", () => {
    expect(dirs.length).toBeGreaterThan(0);
  });

  for (const name of dirs) {
    it(`converts ${name} exactly`, () => {
      const dir = path.join(MICRO_DIR, name);
      const { json, warnings } = convertMicroFixture(dir);
      const expected = JSON.parse(readFileSync(path.join(dir, "expected.json"), "utf8")) as { json: unknown; warnings: string[] };
      expect(json).toEqual(expected.json);
      expect(warnings).toEqual(expected.warnings);
      expect(descriptionJsonSchema.safeParse(json).success, "fixture output must be valid").toBe(true);
    });
  }
});
