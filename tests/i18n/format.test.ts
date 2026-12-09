import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime } from "@/lib/format/date";

const AT = "2026-12-07T15:04:00Z";

describe("date formatting", () => {
  it("formats per locale", () => {
    expect(formatDate(AT, "en")).toBe("Dec 7");
    expect(formatDate(AT, "ja")).toBe("12月7日");
  });

  it("formats date and time per locale", () => {
    expect(formatDateTime(AT, "en")).toContain("Dec 7, 2026");
    expect(formatDateTime(AT, "ja")).toContain("2026年12月7日");
  });

  it("keeps the em-dash fallback", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDateTime(undefined, "ja")).toBe("—");
  });
});
