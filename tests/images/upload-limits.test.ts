import { describe, expect, it } from "vitest";
import { resolveUploadLimits } from "@/lib/images/context";
import { imageSettingsWriteSchema } from "@/lib/images/policy";
import { MAX_PROJECT_ICON_UPLOAD_BYTES } from "@/lib/projects/icons";

describe("project icon size ceiling", () => {
  const MB = 1024 * 1024;

  it("clamps a stored icon limit to what the upload request schema accepts", () => {
    expect(resolveUploadLimits("project_icon", { maxFileSizeBytes: 100 * MB }).maxFileSizeBytes).toBe(MAX_PROJECT_ICON_UPLOAD_BYTES);
    expect(resolveUploadLimits("project_icon", { maxFileSizeBytes: 512 * 1024 }).maxFileSizeBytes).toBe(512 * 1024);
  });

  it("does not clamp other contexts below their own ceiling", () => {
    expect(resolveUploadLimits("ticket", { maxFileSizeBytes: 100 * MB }).maxFileSizeBytes).toBe(100 * MB);
  });

  it("rejects an oversized icon limit at save time with a field-level path", () => {
    const result = imageSettingsWriteSchema.safeParse({ contexts: { project_icon: { maxFileSizeBytes: 6 * MB } } });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["contexts", "project_icon", "maxFileSizeBytes"]);
  });

  it("accepts icon limits up to the ceiling", () => {
    expect(imageSettingsWriteSchema.safeParse({ contexts: { project_icon: { maxFileSizeBytes: 5 * MB } } }).success).toBe(true);
  });
});
