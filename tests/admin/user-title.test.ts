import { describe, expect, it } from "vitest";
import { auditActionLabel } from "@/app/admin/audit-labels";
import { userTitleSchema } from "@/lib/admin/schemas";

const userId = "3f2b8c1e-5d4a-4c9b-8a7e-1b2c3d4e5f60";

describe("userTitleSchema", () => {
  it("trims before checking the length, and accepts null to clear", () => {
    expect(userTitleSchema.parse({ userId, title: `  ${"a".repeat(80)}  ` }).title).toHaveLength(80);
    expect(userTitleSchema.parse({ userId, title: null }).title).toBeNull();
  });

  it("refuses long or multi-line titles", () => {
    expect(userTitleSchema.safeParse({ userId, title: "a".repeat(81) }).success).toBe(false);
    expect(userTitleSchema.safeParse({ userId, title: "Staff\nengineer" }).success).toBe(false);
  });
});

describe("title audit labels", () => {
  it("names both actions in plain language", () => {
    for (const action of ["user:setTitle", "user:clearTitle"]) expect(auditActionLabel(action)).not.toBe(action);
  });
});
