import { describe, expect, it } from "vitest";
import { resolveUploadLimits } from "@/lib/images/context";
import { contextImagePolicySchema, DEFAULT_IMAGE_POLICY, imageProcessingSettingsSchema, resolveContextPolicy } from "@/lib/images/policy";

describe("image policy schema", () => {
  it("defaults every context to off with today's thumbnail settings", () => {
    const settings = imageProcessingSettingsSchema.parse({});
    for (const context of ["issue", "comment", "wiki", "project_icon"] as const) {
      expect(settings.contexts[context].runAt).toBe("off");
      expect(settings.contexts[context].preset).toBe("off");
      expect(settings.contexts[context].thumbnailWidth).toBe(640);
      expect(settings.contexts[context].thumbnailQuality).toBe(75);
    }
    expect(DEFAULT_IMAGE_POLICY.quality).toBe(80);
  });

  it("rejects out-of-bounds quality and unknown fields' enum values", () => {
    expect(contextImagePolicySchema.safeParse({ quality: 0 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ quality: 101 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ thumbnailQuality: 0 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ runAt: "whenever" }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ format: "tiff" }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxLongEdge: -1 }).success).toBe(false);
  });

  it("resolves named presets over the stored custom fields", () => {
    const raw = contextImagePolicySchema.parse({ runAt: "server", preset: "balanced", quality: 10, format: "jpeg" });
    const resolved = resolveContextPolicy(raw);
    expect(resolved.format).toBe("webp");
    expect(resolved.quality).toBe(75);
    expect(resolved.maxLongEdge).toBe(1920);
    expect(resolved.stripMetadata).toBe(true);
    // Thumbnail settings are not part of presets.
    expect(resolved.thumbnailWidth).toBe(640);
  });

  it("uses stored fields verbatim for custom and normalizes a 0 edge cap to null", () => {
    const raw = contextImagePolicySchema.parse({ runAt: "server", preset: "custom", quality: 42, maxLongEdge: 0 });
    const resolved = resolveContextPolicy(raw);
    expect(resolved.quality).toBe(42);
    expect(resolved.maxLongEdge).toBeNull();
  });
});

describe("upload limits", () => {
  it("defaults per context preserve today's behavior", () => {
    expect(resolveUploadLimits("issue")).toEqual({ maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 });
    expect(resolveUploadLimits("comment")).toEqual({ maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 10 });
    expect(resolveUploadLimits("wiki")).toEqual({ maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 });
    expect(resolveUploadLimits("project_icon")).toEqual({ maxFileSizeBytes: 256 * 1024, maxFiles: 1 });
  });

  it("stored values win, and maxFiles 0 means unlimited", () => {
    expect(resolveUploadLimits("issue", { maxFileSizeBytes: 2048, maxFiles: 3 })).toEqual({ maxFileSizeBytes: 2048, maxFiles: 3 });
    expect(resolveUploadLimits("issue", { maxFiles: 0 })).toEqual({ maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 0 });
    expect(resolveUploadLimits("issue", { maxFileSizeBytes: 0 })).toEqual({ maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 });
    expect(resolveUploadLimits("issue", null)).toEqual({ maxFileSizeBytes: 25 * 1024 * 1024, maxFiles: 25 });
  });

  it("schema bounds the new fields", () => {
    expect(contextImagePolicySchema.safeParse({ maxFileSizeBytes: 2048, maxFiles: 5 }).success).toBe(true);
    expect(contextImagePolicySchema.safeParse({ maxFileSizeBytes: 512 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxFileSizeBytes: 2 * 1024 * 1024 * 1024 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxFiles: -1 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxFiles: 1000 }).success).toBe(false);
  });
});
