// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { buildSprintCsv, buildTicketsCsv, csvFilename, downloadCsv, escapeCsvCell, toCsv } from "@/lib/export/csv";

describe("escapeCsvCell", () => {
  it("quotes cells with special characters", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line\nbreak")).toBe('"line\nbreak"');
  });

  it("neutralises formula-like cells", () => {
    expect(escapeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(escapeCsvCell(" +1")).toBe("' +1");
    expect(escapeCsvCell("@mention")).toBe("'@mention");
  });

  it("leaves plain text alone", () => {
    expect(escapeCsvCell("hello")).toBe("hello");
  });
});

describe("toCsv", () => {
  it("renders CRLF-terminated CSV", () => {
    expect(
      toCsv(
        ["a", "b"],
        [
          ["1", "2"],
          ["3", "4"],
        ],
      ),
    ).toBe("a,b\r\n1,2\r\n3,4\r\n");
  });
});

describe("buildTicketsCsv", () => {
  it("renders a ticket row", () => {
    const csv = buildTicketsCsv([
      {
        key: "ENG-1",
        title: "Hello",
        typeName: "Task",
        statusName: "Done",
        category: "Done",
        priority: "High",
        assigneeName: "Alice",
        reporterName: "Bob",
        points: 3,
        labels: ["a", "b"],
        epicTitle: "Epic",
        sprintName: "Sprint 1",
        dueDate: "2026-01-01",
        updatedAt: "2026-01-02",
        blocked: false,
      },
    ]);
    expect(csv).toContain("ENG-1");
    expect(csv).toContain("a; b");
    expect(csv).toContain("3");
    expect(csv).toContain("no");
  });

  it("handles nulls", () => {
    const csv = buildTicketsCsv([
      {
        key: "ENG-2",
        title: "x",
        typeName: "Task",
        statusName: "Todo",
        category: "Todo",
        priority: "Low",
        assigneeName: null,
        reporterName: "Bob",
        points: null,
        labels: [],
        epicTitle: null,
        sprintName: null,
        dueDate: null,
        updatedAt: "2026-01-02",
        blocked: true,
      },
    ]);
    expect(csv).toContain("yes");
  });
});

describe("buildSprintCsv", () => {
  it("renders sprint rows", () => {
    const csv = buildSprintCsv([{ key: "ENG-1", title: "Hello", statusName: "Done", points: 3, outcome: "completed" }]);
    expect(csv).toContain("completed");
  });
});

describe("csvFilename", () => {
  it("slugifies parts", () => {
    expect(csvFilename(["ENG", "Sprint 12", "Report"])).toBe("eng-sprint-12-report.csv");
  });

  it("falls back to export", () => {
    expect(csvFilename(["", "!!!"])).toBe("export.csv");
  });
});

describe("downloadCsv", () => {
  it("triggers a download", () => {
    const createObjectURL = vi.fn(() => "blob:u");
    const revokeObjectURL = vi.fn();
    globalThis.URL.createObjectURL = createObjectURL;
    globalThis.URL.revokeObjectURL = revokeObjectURL;
    const click = vi.fn();
    const anchor = { href: "", download: "", click } as unknown as HTMLAnchorElement;
    const createElement = vi.spyOn(document, "createElement").mockReturnValue(anchor);
    downloadCsv("a.csv", "x,y");
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalled();
    createElement.mockRestore();
  });
});
