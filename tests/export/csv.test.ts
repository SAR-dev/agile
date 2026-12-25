import { describe, expect, it } from "vitest";
import { buildSprintCsv, buildTicketsCsv, csvFilename, type ExportTicketRow, escapeCsvCell, toCsv } from "@/lib/export/csv";
import { parseCsv } from "@/lib/import/csv";

describe("escapeCsvCell", () => {
  it("quotes cells containing commas, quotes or newlines", () => {
    expect(escapeCsvCell("plain")).toBe("plain");
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralises spreadsheet formula injection", () => {
    expect(escapeCsvCell("=2+5")).toBe("'=2+5");
    expect(escapeCsvCell("+cmd")).toBe("'+cmd");
    expect(escapeCsvCell("-cmd")).toBe("'-cmd");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("  =2+5")).toBe("'  =2+5");
    expect(escapeCsvCell("\u0000@cmd")).toBe("'\u0000@cmd");
  });
});

describe("toCsv round-trip", () => {
  it("parses back to the original cells", () => {
    const csv = toCsv(
      ["A", "B"],
      [
        ["x,y", 'he said "hi"'],
        ["multi\nline", "=formula"],
      ],
    );
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(parseCsv(csv)).toEqual([
      ["A", "B"],
      ["x,y", 'he said "hi"'],
      ["multi\nline", "'=formula"],
    ]);
  });
});

const ticketRow: ExportTicketRow = {
  key: "ENG-42",
  title: 'Fix "login", please',
  typeName: "Bug",
  statusName: "In progress",
  category: "doing",
  priority: "high",
  assigneeName: "Ada Owner",
  reporterName: "Mo Member",
  points: 5,
  labels: ["auth", "urgent"],
  epicTitle: "Launch",
  sprintName: "Sprint 4",
  dueDate: "2026-12-14",
  updatedAt: "Dec 11, 2026",
  blocked: true,
};

describe("buildTicketsCsv", () => {
  it("renders the header and one escaped row per ticket", () => {
    const parsed = parseCsv(
      buildTicketsCsv([ticketRow, { ...ticketRow, key: "ENG-43", assigneeName: null, points: null, labels: [], blocked: false }]),
    );
    expect(parsed[0]).toEqual([
      "Ticket key",
      "Summary",
      "Ticket Type",
      "Status",
      "Category",
      "Priority",
      "Assignee",
      "Reporter",
      "Points",
      "Labels",
      "Epic",
      "Sprint",
      "Due date",
      "Updated",
      "Blocked",
    ]);
    expect(parsed[1]).toEqual([
      "ENG-42",
      'Fix "login", please',
      "Bug",
      "In progress",
      "doing",
      "high",
      "Ada Owner",
      "Mo Member",
      "5",
      "auth; urgent",
      "Launch",
      "Sprint 4",
      "2026-12-14",
      "Dec 11, 2026",
      "yes",
    ]);
    expect(parsed[2]?.[6]).toBe("");
    expect(parsed[2]?.[8]).toBe("");
    expect(parsed[2]?.[14]).toBe("no");
  });

  it("renders a header-only file for an empty export", () => {
    expect(parseCsv(buildTicketsCsv([]))).toHaveLength(1);
  });
});

describe("buildSprintCsv", () => {
  it("renders outcome rows", () => {
    const parsed = parseCsv(buildSprintCsv([{ key: "ENG-1", title: "One", statusName: "Done", points: 3, outcome: "completed" }]));
    expect(parsed).toEqual([
      ["Ticket key", "Summary", "Status", "Points", "Outcome"],
      ["ENG-1", "One", "Done", "3", "completed"],
    ]);
  });
});

describe("csvFilename", () => {
  it("slugifies parts and falls back to export", () => {
    expect(csvFilename(["ENG", "Sprint 12: Launch!"])).toBe("eng-sprint-12-launch.csv");
    expect(csvFilename(["!!!"])).toBe("export.csv");
    expect(csvFilename(["使い方"])).toBe("使い方.csv");
  });
});
