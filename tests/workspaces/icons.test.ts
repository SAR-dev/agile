import { describe, expect, it } from "vitest";
import { uploadedWorkspaceIconSrc } from "@/lib/workspaces/icons";

describe("uploadedWorkspaceIconSrc", () => {
  it("builds the icon URL for an uploaded key", () => {
    expect(uploadedWorkspaceIconSrc("w1", "workspace-icons/w1/logo.png")).toBe("/api/workspaces/w1/icon?v=logo.png");
  });

  it("returns null for presets and missing keys", () => {
    expect(uploadedWorkspaceIconSrc("w1", null)).toBeNull();
    expect(uploadedWorkspaceIconSrc("w1", undefined)).toBeNull();
    expect(uploadedWorkspaceIconSrc("w1", "preset:rocket")).toBeNull();
  });

  it("encodes the version", () => {
    expect(uploadedWorkspaceIconSrc("w1", "workspace-icons/w1/a b.png")).toBe("/api/workspaces/w1/icon?v=a%20b.png");
  });
});
