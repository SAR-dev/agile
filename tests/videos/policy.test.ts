import { describe, expect, it } from "vitest";
import { DEFAULT_VIDEO_POLICY, DEFAULT_VIDEO_SETTINGS, isVideoContext, videoProcessingSettingsSchema } from "@/lib/videos/policy";

describe("video processing policy", () => {
  it("defaults every context to off, so uploads are unchanged", () => {
    expect(DEFAULT_VIDEO_POLICY.runAt).toBe("off");
    for (const context of ["ticket", "comment", "wiki"] as const) {
      expect(DEFAULT_VIDEO_SETTINGS.contexts[context].runAt).toBe("off");
    }
  });

  it("fills missing fields from the defaults", () => {
    const parsed = videoProcessingSettingsSchema.parse({ contexts: { ticket: { runAt: "server", maxWidth: 1280 } } });
    expect(parsed.contexts.ticket.runAt).toBe("server");
    expect(parsed.contexts.ticket.maxWidth).toBe(1280);
    expect(parsed.contexts.ticket.maxHeight).toBeNull();
    expect(parsed.contexts.ticket.crf).toBe(28);
    expect(parsed.contexts.comment.runAt).toBe("off");
  });

  it("rejects out-of-range values at save time", () => {
    expect(videoProcessingSettingsSchema.safeParse({ contexts: { ticket: { crf: 5 } } }).success).toBe(false);
    expect(videoProcessingSettingsSchema.safeParse({ contexts: { ticket: { audioBitrateKbps: 999 } } }).success).toBe(false);
    expect(videoProcessingSettingsSchema.safeParse({ contexts: { ticket: { preset: "instant" } } }).success).toBe(false);
  });

  it("recognises only the video upload contexts", () => {
    expect(isVideoContext("ticket")).toBe(true);
    expect(isVideoContext("wiki")).toBe(true);
    expect(isVideoContext("project_icon")).toBe(false);
    expect(isVideoContext(null)).toBe(false);
  });
});
