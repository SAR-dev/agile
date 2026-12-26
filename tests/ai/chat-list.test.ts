import { describe, expect, it } from "vitest";
import { chatTitle, chatToMarkdown, exportFileName } from "@/lib/ai/chat-export";
import { filterChatsByTitle, groupChatsByDate } from "@/lib/ai/group-chats";

const at = (iso: string) => ({ title: iso, updatedAt: new Date(iso) });

describe("groupChatsByDate", () => {
  // 00:30 on 26 December in Tokyo, still the 25th in UTC.
  const now = new Date("2026-12-25T15:30:00Z");
  const keys = (iso: string, zone: string) => groupChatsByDate([at(iso)], now, zone)[0]?.key;

  it("uses the calendar day of the reader's time zone", () => {
    expect(keys("2026-12-25T14:59:00Z", "Asia/Tokyo")).toBe("yesterday");
    expect(keys("2026-12-25T14:59:00Z", "UTC")).toBe("today");
  });

  it("counts seven days including today, then older", () => {
    expect(keys("2026-12-20T00:00:00Z", "Asia/Tokyo")).toBe("lastWeek");
    expect(keys("2026-12-19T00:00:00Z", "Asia/Tokyo")).toBe("older");
  });

  it("keeps the order, hides empty groups and treats a clock ahead as today", () => {
    const groups = groupChatsByDate([at("2026-12-26T01:00:00Z"), at("2026-12-25T15:10:00Z"), at("2026-11-01T00:00:00Z")], now, "UTC");
    expect(groups.map((group) => [group.key, group.chats.length])).toEqual([
      ["today", 2],
      ["older", 1],
    ]);
  });
});

describe("filterChatsByTitle", () => {
  const chats = [{ title: "ＡＰＩ のﾊﾞｸﾞ" }, { title: "Release notes" }];

  it("ignores case and full or half width", () => {
    expect(filterChatsByTitle(chats, "api")).toEqual([chats[0]]);
    expect(filterChatsByTitle(chats, "バグ")).toEqual([chats[0]]);
    expect(filterChatsByTitle(chats, " RELEASE ")).toEqual([chats[1]]);
    expect(filterChatsByTitle(chats, "  ")).toEqual(chats);
  });
});

describe("chat export", () => {
  const labels = { you: "You", assistant: "Assistant", references: "References" };

  it("writes each turn and its references, skipping empty replies", () => {
    const markdown = chatToMarkdown(
      "What is blocking ENG-2?",
      [
        { role: "user", text: "What is  blocking\nENG-2?" },
        { role: "assistant", text: "**The API.**", references: ["ENG-2"] },
        { role: "user", text: "Since when?" },
        { role: "assistant", text: "" },
      ],
      labels,
    );
    expect(markdown).toBe(
      "# What is blocking ENG-2?\n\n## You\n\nWhat is  blocking\nENG-2?\n\n## Assistant\n\n**The API.**\n\n_References: ENG-2_\n\n## You\n\nSince when?\n",
    );
  });

  it("cuts the title by character and makes a safe file name", () => {
    expect(Array.from(chatTitle([{ role: "user", text: "🚀".repeat(100) }]))).toHaveLength(80);
    expect(exportFileName('a/b: "c"?')).toBe("a b c.md");
    expect(exportFileName("../..")).toBe("chat.md");
    expect(exportFileName("")).toBe("chat.md");
  });
});
