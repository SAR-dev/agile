import { describe, expect, it } from "vitest";
import { CHAT_PRESETS } from "@/lib/webhooks/chat-presets";

describe("chat webhook presets (G11)", () => {
  it("covers Slack, Discord and Teams with https service hosts", () => {
    expect(CHAT_PRESETS.map((preset) => preset.id)).toEqual(["slack", "discord", "teams"]);
    const hosts = CHAT_PRESETS.map((preset) => new URL(preset.urlPrefix).hostname);
    expect(hosts).toEqual(["hooks.slack.com", "discord.com", "outlook.office.com"]);
    for (const preset of CHAT_PRESETS) {
      expect(preset.urlPrefix.startsWith("https://")).toBe(true);
      // A completed preset URL is a single paste away from a valid subscription URL.
      expect(new URL(`${preset.urlPrefix}rest/of/the/webhook`).protocol).toBe("https:");
    }
  });
});
