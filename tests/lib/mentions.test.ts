import { afterEach, describe, expect, it, vi } from "vitest";
import { mentionedUserIds, newlyMentionedUserIds } from "@/lib/mentions";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

describe("mentions", () => {
  it("collects mention ids recursively, dedupes", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { userId: "u1" } },
            { type: "mention", attrs: { userId: "u1" } },
          ],
        },
        { type: "mention", attrs: { userId: "u2" } },
      ],
    };
    expect(mentionedUserIds(content).sort()).toEqual(["u1", "u2"]);
  });
  it("handles null/primitives/missing", () => {
    expect(mentionedUserIds(null)).toEqual([]);
    expect(mentionedUserIds("text")).toEqual([]);
    expect(mentionedUserIds({ type: "mention", attrs: {} })).toEqual([]);
  });
  it("newly mentioned excludes previous", () => {
    const oldC = { type: "doc", content: [{ type: "mention", attrs: { userId: "u1" } }] };
    const newC = {
      type: "doc",
      content: [
        { type: "mention", attrs: { userId: "u1" } },
        { type: "mention", attrs: { userId: "u2" } },
      ],
    };
    expect(newlyMentionedUserIds(oldC, newC)).toEqual(["u2"]);
    expect(newlyMentionedUserIds(null, null)).toEqual([]);
  });
  it("japanese/long text ignored in attrs", () => {
    const long = "a".repeat(1000);
    const c = { type: "mention", attrs: { userId: "ユーザー" } };
    expect(mentionedUserIds(c)).toEqual(["ユーザー"]);
    // non-string userId ignored
    expect(mentionedUserIds({ type: "mention", attrs: { userId: 123 } })).toEqual([]);
    void long;
  });
});
