import { describe, expect, it } from "vitest";
import { parseImportArgs } from "@/lib/import/cli";
import { encodeRefPath } from "@/lib/integrations/git-api";
import { mentionedUserIds, newlyMentionedUserIds } from "@/lib/mentions";

describe("pure helper coverage", () => {
  it("parses import CLI flags with defaults and validation", () => {
    const parsed = parseImportArgs([
      "--source",
      "jira",
      "--input",
      "tickets.csv",
      "--workspace",
      "demo",
      "--dry-run",
      "--create-users",
      "--fallback-user",
      "owner@example.test",
      "--report-dir",
      "/tmp/opencode",
      "--space-key",
      "ENG",
      "--verify",
      "--update",
    ]);
    expect(parsed.source).toBe("jira");
    expect(parsed.inputDir).toBe("tickets.csv");
    expect(parsed.workspace).toBe("demo");
    expect(parsed.dryRun).toBe(true);
    expect(parsed.createUsers).toBe(true);
    expect(parsed.fallbackUser).toBe("owner@example.test");
    expect(parsed.reportDir).toBe("/tmp/opencode");
    expect(parsed.spaceKey).toBe("ENG");
    expect(parsed.verify).toBe(true);
    expect(parsed.update).toBe(true);
    expect(parseImportArgs(["--help"])).toEqual({ help: true });
    expect(() => parseImportArgs(["--unknown"])).toThrow("Unknown argument");
    expect(() => parseImportArgs(["--source"])).toThrow("needs a value");
    expect(() => parseImportArgs(["--source", "other"])).toThrow("Unknown source");
  });

  it("encodes git refs safely", () => {
    expect(encodeRefPath("feature/ENG-1")).toBe("feature/ENG-1");
    expect(encodeRefPath("feature/a b")).toBe("feature/a%20b");
    expect(encodeRefPath("plain")).toBe("plain");
  });

  it("extracts and diffs mention user ids in nested TipTap documents", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "mention", attrs: { userId: "u1", label: "Ada" } }] },
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { userId: "u2" } },
            { type: "mention", attrs: { userId: "u1" } },
          ],
        },
      ],
    };
    expect(mentionedUserIds(doc)).toEqual(["u1", "u2"]);
    expect(newlyMentionedUserIds(null, doc)).toEqual(["u1", "u2"]);
    expect(newlyMentionedUserIds(doc, doc)).toEqual([]);
    expect(mentionedUserIds({ type: "doc", content: [] })).toEqual([]);
    expect(mentionedUserIds("not a doc")).toEqual([]);
  });
});
