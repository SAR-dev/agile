import { describe, expect, it } from "vitest";
import { isIncompleteAction, toActionRows } from "@/lib/automations/form";
import {
  PLACEHOLDERS,
  type PlaceholderValues,
  placeholderToken,
  renderPlaceholders,
  unknownInAction,
  unknownPlaceholders,
} from "@/lib/automations/placeholders";

const values: PlaceholderValues = {
  "issue.key": "ENG-1",
  "issue.title": "ask @sam about [docs](https://x.test) {{today}}",
  "issue.status": "To Do",
  "issue.priority": "High",
  "reporter.name": "Rin",
  "assignee.name": "",
  "actor.name": "Ada\nLovelace",
  today: "2026-12-23",
};

describe("placeholders", () => {
  it("fills every listed name, spaces allowed", () => {
    const template = PLACEHOLDERS.map(placeholderToken).join(" ");
    expect(unknownPlaceholders(template)).toEqual([]);
    expect(renderPlaceholders("{{ issue.key }} by {{actor.name}}", values, "text", 100)).toBe("ENG-1 by Ada Lovelace");
  });

  it("never evaluates, re-expands or looks up unlisted names", () => {
    expect(unknownPlaceholders("{{issue.id}} {{1+1}} {{constructor}} {{}}")).toEqual([
      "{{issue.id}}",
      "{{1+1}}",
      "{{constructor}}",
      "{{}}",
    ]);
    expect(renderPlaceholders("{{constructor}} {{issue.title}}", values, "text", 200)).toBe(`{{constructor}} ${values["issue.title"]}`);
  });

  it("escapes values, not the template, for each destination", () => {
    expect(renderPlaceholders("@rin {{issue.title}}", values, "comment", 200)).toContain("@rin ask @\u200bsam");
    expect(renderPlaceholders("*a* {{issue.title}}", values, "discord", 200)).toContain("*a* ask @sam about \\[docs\\](");
    expect(renderPlaceholders("{{issue.title}}", values, "slack", 200)).toBe(values["issue.title"]);
  });

  it("cuts filled text to the limit and leaves plain text alone", () => {
    expect(renderPlaceholders("ab{{issue.key}}", values, "text", 4)).toBe("abEN");
    expect(renderPlaceholders("abc😀{{today}}", values, "text", 4)).toBe("abc");
    expect(renderPlaceholders("plain text", values, "text", 4)).toBe("plain text");
  });

  it("checks only the settings that are filled in", () => {
    expect(unknownInAction("create_issue", { title: "{{a}}", description: "{{b}}" })).toEqual(["{{a}}", "{{b}}"]);
    expect(unknownInAction("call_webhook", { event: "{{a}}" })).toEqual([]);
  });

  it("blocks saving an edited row, but not an untouched stored one", () => {
    const [row] = toActionRows([{ type: "add_comment", body: "{{legacy}}" }]);
    if (!row) throw new Error("no row");
    expect(isIncompleteAction(row)).toBe(false);
    expect(isIncompleteAction({ ...row, value: "{{legacy}}!" })).toBe(true);
  });
});
