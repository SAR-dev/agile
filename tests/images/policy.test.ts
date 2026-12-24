import { describe, expect, it } from "vitest";
import { maxBytesForMimeType, resolveUploadLimits } from "@/lib/images/context";
import { contextImagePolicySchema, DEFAULT_IMAGE_POLICY, imageProcessingSettingsSchema, resolveContextPolicy } from "@/lib/images/policy";

describe("image policy schema", () => {
  it("defaults every context to off with today's thumbnail settings", () => {
    const settings = imageProcessingSettingsSchema.parse({});
    for (const context of ["ticket", "comment", "wiki", "project_icon"] as const) {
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

const ALL_25MB = {
  maxFileSizeBytes: 25 * 1024 * 1024,
  maxImageBytes: 25 * 1024 * 1024,
  maxVideoBytes: 25 * 1024 * 1024,
  maxAudioBytes: 25 * 1024 * 1024,
};

describe("upload limits", () => {
  it("defaults per context preserve today's behavior", () => {
    expect(resolveUploadLimits("ticket")).toEqual({ ...ALL_25MB, maxFiles: 25 });
    expect(resolveUploadLimits("comment")).toEqual({ ...ALL_25MB, maxFiles: 10 });
    expect(resolveUploadLimits("wiki")).toEqual({ ...ALL_25MB, maxFiles: 25 });
    expect(resolveUploadLimits("project_icon")).toEqual({
      maxFileSizeBytes: 256 * 1024,
      maxFiles: 1,
      maxImageBytes: 256 * 1024,
      maxVideoBytes: 256 * 1024,
      maxAudioBytes: 256 * 1024,
    });
  });

  it("stored values win, and maxFiles 0 means unlimited", () => {
    expect(resolveUploadLimits("ticket", { maxFileSizeBytes: 2048, maxFiles: 3 })).toEqual({
      maxFileSizeBytes: 2048,
      maxFiles: 3,
      maxImageBytes: 2048,
      maxVideoBytes: 2048,
      maxAudioBytes: 2048,
    });
    expect(resolveUploadLimits("ticket", { maxFiles: 0 })).toEqual({ ...ALL_25MB, maxFiles: 0 });
    expect(resolveUploadLimits("ticket", { maxFileSizeBytes: 0 })).toEqual({ ...ALL_25MB, maxFiles: 25 });
    expect(resolveUploadLimits("ticket", null)).toEqual({ ...ALL_25MB, maxFiles: 25 });
  });

  it("per-kind limits override the general limit only where stored", () => {
    const limits = resolveUploadLimits("ticket", { maxFileSizeBytes: 10 * 1024 * 1024, maxVideoBytes: 500 * 1024 * 1024 });
    expect(limits.maxFileSizeBytes).toBe(10 * 1024 * 1024);
    expect(limits.maxVideoBytes).toBe(500 * 1024 * 1024);
    expect(limits.maxImageBytes).toBe(10 * 1024 * 1024);
    expect(limits.maxAudioBytes).toBe(10 * 1024 * 1024);
  });

  it("picks the limit by the file's kind", () => {
    const limits = resolveUploadLimits("ticket", {
      maxImageBytes: 1024 * 1024,
      maxVideoBytes: 2048 * 1024,
      maxAudioBytes: 3 * 1024 * 1024,
    });
    expect(maxBytesForMimeType(limits, "image/png")).toBe(1024 * 1024);
    expect(maxBytesForMimeType(limits, "video/mp4")).toBe(2048 * 1024);
    expect(maxBytesForMimeType(limits, "audio/webm")).toBe(3 * 1024 * 1024);
    expect(maxBytesForMimeType(limits, "application/pdf")).toBe(25 * 1024 * 1024);
  });

  it("schema bounds the new fields", () => {
    expect(contextImagePolicySchema.safeParse({ maxFileSizeBytes: 2048, maxFiles: 5 }).success).toBe(true);
    expect(contextImagePolicySchema.safeParse({ maxFileSizeBytes: 512 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxFileSizeBytes: 2 * 1024 * 1024 * 1024 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxFiles: -1 }).success).toBe(false);
    expect(contextImagePolicySchema.safeParse({ maxFiles: 1000 }).success).toBe(false);
  });
});
