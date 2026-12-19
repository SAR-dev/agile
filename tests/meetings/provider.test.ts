import { describe, expect, it } from "vitest";
import { meetingProvider, PROVIDER_LABEL_KEYS } from "@/lib/meetings/provider";

describe("meetingProvider", () => {
  it("recognises the providers and their real subdomains", () => {
    expect(meetingProvider("https://zoom.us/j/123")).toBe("zoom");
    expect(meetingProvider("https://us02web.zoom.us/j/123")).toBe("zoom");
    expect(meetingProvider("https://meet.google.com/abc-defg-hij")).toBe("google-meet");
    expect(meetingProvider("https://teams.microsoft.com/l/meetup-join/x")).toBe("teams");
    expect(meetingProvider("https://teams.live.com/meet/123")).toBe("teams");
  });

  it("falls back to other for unknown hosts", () => {
    expect(meetingProvider("https://whereby.com/room")).toBe("other");
    expect(meetingProvider("https://example.test/meeting")).toBe("other");
  });

  it("does not trust lookalike hosts", () => {
    expect(meetingProvider("https://zoom.us.evil.example/j/123")).toBe("other");
    expect(meetingProvider("https://notzoom.us/j/123")).toBe("other");
    expect(meetingProvider("https://meet.google.com.evil.example/x")).toBe("other");
  });

  it("returns null without a link or for a non-URL", () => {
    expect(meetingProvider(null)).toBeNull();
    expect(meetingProvider(undefined)).toBeNull();
    expect(meetingProvider("   ")).toBeNull();
    expect(meetingProvider("not a url")).toBeNull();
    expect(meetingProvider("/relative/path")).toBeNull();
  });

  it("has a label key for every provider", () => {
    for (const key of Object.values(PROVIDER_LABEL_KEYS)) expect(key).toMatch(/^provider/);
  });
});
