// @vitest-environment node
import { describe, expect, it } from "vitest";
import { welcomeKey } from "@/lib/ai/welcome";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const seeds = Array.from({ length: 200 }, (_, i) => `chat-${i}`);
/** Local time, as the browser reads it. */
const seen = (now: Date, attached = 0) => new Set(seeds.map((seed) => welcomeKey({ now, seed, attached })));
const groups = (keys: Set<string>) => [...new Set([...keys].map((key) => key.replace(/\d+$/, "")))].sort();

describe("welcome message", () => {
  // 2026-12-23 is a Wednesday, the 25th a Friday, the 26th a Saturday, the 28th a Monday.
  it.each([
    [new Date(2026, 11, 23, 4, 59), ["anytime", "night"]],
    [new Date(2026, 11, 23, 5, 0), ["anytime", "morning"]],
    [new Date(2026, 11, 23, 12, 0), ["afternoon", "anytime"]],
    [new Date(2026, 11, 23, 17, 0), ["anytime", "evening"]],
    [new Date(2026, 11, 23, 22, 0), ["anytime", "night"]],
    [new Date(2026, 11, 25, 9, 0), ["anytime", "friday", "morning"]],
    [new Date(2026, 11, 26, 9, 0), ["anytime", "morning", "weekend"]],
    [new Date(2026, 11, 28, 9, 0), ["anytime", "monday", "morning"]],
  ])("follows the time and day at %s", (now, expected) => {
    expect(groups(seen(now))).toEqual(expected);
  });

  it("talks about what is attached", () => {
    const now = new Date(2026, 11, 23, 9);
    expect(groups(seen(now, 1))).toEqual(["attached"]);
    expect(groups(seen(now, 2))).toEqual(["attachedMany"]);
  });

  it("stays the same for one chat", () => {
    const input = { now: new Date(2026, 11, 23, 9), seed: "one", attached: 0 };
    expect(welcomeKey(input)).toBe(welcomeKey(input));
  });

  it("has a translation for every line it can pick", () => {
    const days = [20, 21, 22, 23, 24, 25, 26];
    const keys = days.flatMap((day) =>
      [2, 9, 14, 19].flatMap((hour) => [0, 1, 2].flatMap((n) => [...seen(new Date(2026, 11, day, hour), n)])),
    );
    for (const catalog of [en, ja]) expect(Object.keys(catalog.projectChat.welcome)).toEqual(expect.arrayContaining(keys));
    expect(new Set(keys).size).toBe(Object.keys(en.projectChat.welcome).length);
  });
});
