import { describe, expect, it } from "vitest";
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
