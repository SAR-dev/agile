import { describe, expect, it } from "vitest";
import { parseReportQuery } from "@/lib/reports/report-query";

const now = new Date("2026-12-28T12:00:00Z");

describe("parseReportQuery", () => {
  it("reads the project from the query on the workspace page", () => {
    const query = parseReportQuery({ project: "ENG", view: "workload" }, undefined, now);
    expect(query).toMatchObject({ projectKey: "ENG", view: "workload" });
    expect(query.initial.project).toBe("ENG");
    expect(parseReportQuery({}, undefined, now).projectKey).toBeNull();
  });

  it("takes the project from the path and ignores ?project=", () => {
    const query = parseReportQuery({ project: "OTHER" }, "ENG", now);
    expect(query.projectKey).toBe("ENG");
    expect(query.initial.project).toBe("");
  });

  it("defaults to the last 90 days and drops a malformed assignee", () => {
    const query = parseReportQuery({ assignee: "nope" }, "ENG", now);
    expect(query.initial).toMatchObject({ from: "2026-09-30", to: "2026-12-28" });
    expect(query.assigneeId).toBeNull();
    expect(query.toExclusive.toISOString()).toBe("2026-12-29T00:00:00.000Z");
  });
});
