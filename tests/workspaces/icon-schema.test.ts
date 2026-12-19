import { describe, expect, it } from "vitest";
import { updateWorkspaceSchema } from "@/lib/workspaces/schemas";

const base = { slug: "acme", name: "Acme" };

describe("updateWorkspaceSchema iconKey", () => {
  it("accepts a preset glyph, null (initials) and an omitted key", () => {
    expect(updateWorkspaceSchema.safeParse({ ...base, iconKey: "preset:rocket" }).success).toBe(true);
    expect(updateWorkspaceSchema.safeParse({ ...base, iconKey: null }).success).toBe(true);
    expect(updateWorkspaceSchema.safeParse(base).success).toBe(true);
  });

  it("rejects anything that is not a known preset (no uploaded keys, no free text)", () => {
    for (const iconKey of ["rocket", "preset:nope", "icons/abc/file.png", "preset:", "<script>"]) {
      expect(updateWorkspaceSchema.safeParse({ ...base, iconKey }).success, iconKey).toBe(false);
    }
  });
});
