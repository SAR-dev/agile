import { describe, expect, it } from "vitest";
import { adminPageFromPath, projectKeyFromPath, sectionFromPath } from "@/components/shell/shell-nav";

describe("projectKeyFromPath", () => {
  it("reads the key from project routes", () => {
    expect(projectKeyFromPath("/w/demo/p/DEMO/board")).toBe("DEMO");
  });

  it("derives the key from an ticket page, which has no /p/ segment", () => {
    expect(projectKeyFromPath("/w/demo/tickets/DEMO-1")).toBe("DEMO");
    expect(projectKeyFromPath("/w/demo/tickets/AB12-340")).toBe("AB12");
  });

  it("returns undefined where there is no project scope", () => {
    expect(projectKeyFromPath("/w/demo/projects")).toBeUndefined();
    expect(projectKeyFromPath("/w/demo/tickets/not-a-key")).toBeUndefined();
    expect(projectKeyFromPath("/account/profile")).toBeUndefined();
  });
});

describe("admin navigation", () => {
  it("maps /admin routes to the admin section", () => {
    expect(sectionFromPath("/admin")).toBe("admin");
    expect(sectionFromPath("/admin/users")).toBe("admin");
  });

  it("picks the active admin page from the path", () => {
    expect(adminPageFromPath("/admin")).toBe("overview");
    expect(adminPageFromPath("/admin/users")).toBe("users");
    expect(adminPageFromPath("/admin/workspaces")).toBe("workspaces");
    expect(adminPageFromPath("/admin/health")).toBe("health");
    expect(adminPageFromPath("/admin/announcements")).toBe("announcements");
    expect(adminPageFromPath("/admin/unknown")).toBe("overview");
    expect(adminPageFromPath("/w/acme")).toBe("overview");
  });
});

describe("sectionFromPath (project pages)", () => {
  it("gives the triage page its own section instead of falling back to board", () => {
    expect(sectionFromPath("/w/acme/p/ENG/triage")).toBe("triage");
    expect(sectionFromPath("/w/acme/p/ENG/tickets")).toBe("tickets");
    expect(sectionFromPath("/w/acme/p/ENG/board")).toBe("board");
    expect(sectionFromPath("/w/acme/p/ENG/calendar")).toBe("calendar");
    // Meetings are workspace-level; the old project path is only a redirect and no longer owns a section.
    expect(sectionFromPath("/w/acme/p/ENG/meetings")).toBe("board");
    expect(sectionFromPath("/w/acme/todos")).toBe("todos");
  });

  it("maps the project root to Overview and releases to their own section", () => {
    expect(sectionFromPath("/w/acme/p/ENG")).toBe("overview");
    expect(sectionFromPath("/w/acme/p/ENG/releases")).toBe("releases");
  });

  it("keeps project Reports apart from workspace Reports", () => {
    expect(sectionFromPath("/w/acme/p/ENG/reports")).toBe("project-reports");
    expect(sectionFromPath("/w/acme/reports")).toBe("reports");
  });

  it("maps the project Docs page to its own section", () => {
    expect(sectionFromPath("/w/acme/p/ENG/docs")).toBe("docs");
  });
});

describe("people profiles", () => {
  it("is its own section, not Home (which would highlight Assigned to me)", () => {
    expect(sectionFromPath("/w/acme/people/0f8fad5b-d9cb-469f-a165-70867728950e")).toBe("people");
  });
});

describe("feedback board", () => {
  it("has its own shell section, outside any workspace", () => {
    expect(sectionFromPath("/feedback")).toBe("feedback");
    expect(sectionFromPath("/feedback/0b7c1f7e-6a52-4a55-9d1e-2f6f3a1c9d10")).toBe("feedback");
  });
});
