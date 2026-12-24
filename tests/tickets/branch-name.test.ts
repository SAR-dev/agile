import { describe, expect, it } from "vitest";
import { branchUserSegment, createBranchCommand, slugifyBranchPart } from "@/lib/tickets/branch-name";

describe("slugifyBranchPart", () => {
  it("lowercases, folds accents and collapses punctuation", () => {
    expect(slugifyBranchPart("Fix Café déjà vu!!  Now")).toBe("fix-cafe-deja-vu-now");
    expect(slugifyBranchPart("  --Already--slugged--  ")).toBe("already-slugged");
  });

  it("returns empty for titles with no ASCII letters or digits", () => {
    expect(slugifyBranchPart("日本語のタイトル")).toBe("");
    expect(slugifyBranchPart("!!!")).toBe("");
  });
});

describe("branchUserSegment", () => {
  it("slugifies the full name", () => {
    expect(branchUserSegment({ name: "Ana Novak" })).toBe("ana-novak");
    expect(branchUserSegment({ name: "José García" })).toBe("jose-garcia");
  });

  it("falls back to the email local part, then to empty", () => {
    expect(branchUserSegment({ name: "  ", email: "kenji.t@example.com" })).toBe("kenji-t");
    expect(branchUserSegment({})).toBe("");
    expect(branchUserSegment(undefined)).toBe("");
  });
});

describe("createBranchCommand", () => {
  it("builds <user>/<KEY>-<slug>", () => {
    expect(createBranchCommand({ name: "Ana Novak" }, "ENG-42", "Six-box code input with paste support")).toBe(
      "git checkout -b ana-novak/ENG-42-six-box-code-input-with-paste-support",
    );
  });

  it("omits the user segment when unknown and the slug when the title has none", () => {
    expect(createBranchCommand(undefined, "ENG-7", "Fix the thing")).toBe("git checkout -b ENG-7-fix-the-thing");
    expect(createBranchCommand({ name: "Ana Novak" }, "ENG-7", "日本語")).toBe("git checkout -b ana-novak/ENG-7");
  });

  it("truncates long titles at a hyphen boundary within 48 chars", () => {
    const command = createBranchCommand({ name: "Ana Novak" }, "ENG-42", `${"a".repeat(30)} ${"b".repeat(30)}`);
    const branch = command.replace("git checkout -b ana-novak/ENG-42-", "");
    expect(branch.length).toBeLessThanOrEqual(48);
    expect(branch.endsWith("-")).toBe(false);
  });
});
